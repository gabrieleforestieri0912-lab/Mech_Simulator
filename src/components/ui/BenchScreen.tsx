import { useEffect, useMemo } from 'react'
import { getPart } from '@/data/partsCatalog'
import { KIND_NAME, TOOLS, isOpen, type Piece } from '@/lib/bench'
import { formatMaterial, MATERIALS, MATERIAL_IDS } from '@/lib/production'
import { SCRAP_LIMIT, WEAR_LABEL, partAt, planRepair, wearKeys, type WearKey } from '@/lib/repair'
import { benchable, useBenchStore } from '@/store/useBenchStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useActiveBay } from '@/store/useHangarStore'
import { KeyHint, Panel } from './primitives'

/* ============================================================================
 * Schermata del banco di riparazione
 * A sinistra i moduli del mech, a destra i componenti della scheda, in basso
 * gli attrezzi e la corrente. Il lavoro si fa nella scena (`BenchScene`);
 * l'elenco dei componenti permette di farlo anche da tastiera.
 * ========================================================================== */

const NONE = {}

function pieceStatus(piece: Piece): [text: string, tone: string] {
  if (!piece.known) return ['da misurare', 'text-fg-3']
  if (piece.state === 'sound') return ['a posto', 'text-fg-2']
  if (piece.state === 'faulty') return [piece.kind === 'cable' ? 'staccato' : piece.kind === 'trace' ? 'interrotta' : 'guasto', 'text-crit']
  return [piece.state === 'empty' ? 'manca il ricambio' : 'da saldare', 'text-warn']
}

export function BenchScreen() {
  const bay = useActiveBay()
  const { board, key, practice, tool, text, ok, choose, setTool, use, power, close } = useBenchStore()
  const parts = useCompanyStore((state) => state.wear[bay.id]?.parts) ?? NONE
  const materials = useCompanyStore((state) => state.materials)
  const lines = useMemo(() => planRepair(bay.loadout, parts, {}).lines, [bay.loadout, parts])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (event.repeat || (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      const picked = /^(?:Digit|Numpad)([1-4])$/.exec(event.code)
      if (picked) setTool(TOOLS[Number(picked[1]) - 1].id)
      // Su un pulsante Invio preme quello.
      else if (event.code === 'Enter' && target?.tagName !== 'BUTTON') power()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setTool, power])

  if (!board || !key) return null
  const open = isOpen(board)
  const line = lines.find((entry) => entry.key === key)
  const next = lines.find((entry) => entry.action === 'repair')
  const nameOf = (entry: WearKey): string => (entry in WEAR_LABEL ? WEAR_LABEL[entry as keyof typeof WEAR_LABEL] : (getPart(partAt(bay.loadout, entry) ?? '')?.name ?? entry))
  const shown = open ? board.pieces.filter((piece) => piece.kind !== 'screw') : board.pieces.filter((piece) => piece.kind === 'screw')

  return (
    <main className="pointer-events-none absolute inset-x-3 bottom-3 top-[112px] z-20 flex flex-col gap-3">
      <div className="flex min-h-0 flex-1 items-start justify-between gap-3">
        <Panel title="Banco di riparazione" subtitle={bay.loadout.callsign} scroll className="pointer-events-auto flex max-h-full w-[300px] shrink-0 flex-col">
          <ul className="flex flex-col gap-1">
            {wearKeys(bay.loadout).filter((entry) => partAt(bay.loadout, entry)).map((entry) => {
              const health = (parts as Partial<Record<WearKey, number>>)[entry] ?? 1
              return (
                <li key={entry}>
                  <button type="button" className="btn w-full justify-between" aria-pressed={entry === key} data-active={entry === key} disabled={health <= SCRAP_LIMIT} onClick={() => choose(entry)}>
                    <span className="truncate">{nameOf(entry)}</span>
                    <span className={`num ${health <= SCRAP_LIMIT ? 'text-crit' : benchable(health) ? 'text-warn' : 'text-fg-3'}`}>{health <= SCRAP_LIMIT ? 'distrutto' : `${Math.round(health * 100)}%`}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-label text-fg-2">
            {practice
              ? 'Esercitazione su un modulo sano: i guasti sono finti, non consumi nulla.'
              : 'Riparazione vera: consumi solo i materiali, senza ore né manodopera. Un pezzo distrutto lo può cambiare soltanto l’officina.'}
          </p>
          {!practice && line ? (
            <ul className="mt-2 text-label">
              {MATERIAL_IDS.filter((id) => line.materials[id] > 0.005).map((id) => (
                <li key={id} className={`num flex justify-between ${materials[id] + 1e-6 < line.materials[id] ? 'text-crit' : 'text-fg-2'}`}>
                  <span>{MATERIALS[id].short}</span>
                  <span>
                    {formatMaterial(id, line.materials[id])} di {formatMaterial(id, materials[id])}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel title={open ? 'Componenti' : 'Coperchio chiuso'} subtitle={open ? 'Clic qui o sulla scheda' : 'Quattro viti da togliere'} scroll className="pointer-events-auto flex max-h-full w-[250px] shrink-0 flex-col">
          <ul>
            {shown.map((piece) => {
              const [status, tone] = piece.kind === 'screw' ? [piece.state === 'empty' ? 'tolta' : 'stretta', 'text-fg-2'] : pieceStatus(piece)
              return (
                <li key={piece.id}>
                  <button type="button" className="bench-piece" disabled={board.powered} onClick={() => use(piece.id)}>
                    <span className="num w-7 text-fg">{piece.id}</span>
                    <span className="flex-1 truncate text-fg-2">{KIND_NAME[piece.kind]}</span>
                    <span className={tone}>{status}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>

      <p role="status" className={`bench-say ${ok ? '' : 'text-warn'}`}>
        {text}
      </p>

      <div className="mech-bar pointer-events-auto">
        <button type="button" className="btn btn-lg" onClick={close}>
          Lascia il banco
          <KeyHint>Esc</KeyHint>
        </button>
        <div className="flex items-center gap-2" role="group" aria-label="Attrezzi">
          {TOOLS.map((entry, index) => (
            <button key={entry.id} type="button" className="btn btn-lg" title={entry.use} aria-pressed={tool === entry.id} data-active={tool === entry.id} onClick={() => setTool(entry.id)}>
              {entry.name}
              <KeyHint>{index + 1}</KeyHint>
            </button>
          ))}
        </div>
        {board.powered ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => (next ? choose(next.key) : practice ? choose(key) : close())}>
            {next ? 'Prossimo guasto' : practice ? 'Un’altra scheda' : 'Finito'}
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" disabled={!open} onClick={power}>
            Dai corrente
            <KeyHint>Invio</KeyHint>
          </button>
        )}
      </div>
    </main>
  )
}
