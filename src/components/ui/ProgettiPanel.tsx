import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BASI_ARMA, BASI_MECH, findOffer, type Progetto, type ProgettoId } from '@/data/progetti'
import { getWeapon } from '@/data/partsCatalog'
import { FORMATI, PESO_MASSIMO, formatoDi, leggiFile3d, preparaArma, preparaMech, rimonta, type MisureMech, type Orientamento, type Taglio } from '@/lib/modello3d'
import { WAIST_HEIGHT } from '@/sim/rig'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useConfirmStore } from '@/store/useConfirmStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useProgettiStore } from '@/store/useProgettiStore'
import { Thumb } from '../thumbs/Thumb'
import { openArsenal } from './MechScreen'
import { SectionLabel } from './primitives'

/* Importazione dei progetti 3D dell'azienda: un file, che cos'è, da che parte guarda, dove si piega. */

interface Aperto {
  nome: string
  dati: ArrayBuffer
  oggetto: THREE.Object3D
}

const TAGLIO: Taglio = { cammina: true, anche: 0.5, gambe: 0.7 }
const DRITTO: Orientamento = { alto: 'y', giro: 0 }
const COLORI: Record<string, string> = { hull: '#8d949b', thigh: '#d08a3c', shin: '#4c8fd0', foot: '#4cc38a', arma: '#8d949b' }
const messaggio = (errore: unknown) => (errore instanceof Error ? errore.message : String(errore))

export function ProgettiPanel() {
  const progetti = useProgettiStore((state) => state.progetti)
  const aggiungi = useProgettiStore((state) => state.aggiungi)
  const notify = useHangarStore((state) => state.notify)
  const setView = useCompanyStore((state) => state.setView)
  const [aperto, setAperto] = useState<Aperto | null>(null)
  const [tipo, setTipo] = useState<Progetto['tipo']>('mech')
  const [nome, setNome] = useState('')
  const [azienda, setAzienda] = useState('')
  const [baseMech, setBaseMech] = useState(BASI_MECH[0].id)
  const [baseArma, setBaseArma] = useState(BASI_ARMA[0].id)
  const [orientamento, setOrientamento] = useState(DRITTO)
  const [taglio, setTaglio] = useState(TAGLIO)
  const [occupato, setOccupato] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const scelta = useRef<HTMLInputElement>(null)

  const apri = async (file: File) => {
    setErrore(null)
    setAperto(null)
    if (!formatoDi(file.name)) return setErrore(`Formato non riconosciuto: servono file ${FORMATI.join(', ').toUpperCase()}. Da un CAD (STEP, IGES) esporta in STL o GLB.`)
    if (file.size > PESO_MASSIMO) return setErrore(`Il file pesa troppo: al massimo ${PESO_MASSIMO / 1024 / 1024} MB.`)
    setOccupato(true)
    try {
      const dati = await file.arrayBuffer()
      setAperto({ nome: file.name, dati, oggetto: await leggiFile3d(file.name, dati) })
      setNome(file.name.replace(/\.[^.]+$/, '').slice(0, 40))
      setOrientamento({ alto: formatoDi(file.name) === 'stl' ? 'z' : 'y', giro: 0 })
      setTaglio(TAGLIO)
    } catch (guasto) {
      setErrore(messaggio(guasto))
    } finally {
      setOccupato(false)
    }
  }

  const base = tipo === 'mech' ? baseMech : baseArma
  // Il taglio di un modello pesante dura: i cursori restano pronti e l'anteprima arriva appena può.
  const chiesto = useDeferredValue(useMemo(() => ({ aperto, tipo, orientamento, taglio, base }), [aperto, tipo, orientamento, taglio, base]))
  const anteprima = useMemo((): { gruppo: THREE.Object3D; misure?: MisureMech } | { guasto: string } | null => {
    if (!chiesto.aperto) return null
    try {
      if (chiesto.tipo === 'arma') return { gruppo: preparaArma(chiesto.aperto.oggetto, chiesto.orientamento, getWeapon(chiesto.base)?.barrelLength ?? 2).arma }
      const { pezzi, misure } = preparaMech(chiesto.aperto.oggetto, chiesto.orientamento, chiesto.taglio, WAIST_HEIGHT)
      for (const [pezzo, oggetto] of Object.entries(pezzi)) colora(oggetto, COLORI[pezzo.split('-')[0]])
      return { gruppo: rimonta(pezzi, misure), misure }
    } catch (guasto) {
      return { guasto: messaggio(guasto) }
    }
  }, [chiesto])
  const gruppo = anteprima && 'gruppo' in anteprima ? anteprima.gruppo : null
  useEffect(() => () => gruppo?.traverse((figlio) => (figlio as THREE.Mesh).geometry?.dispose()), [gruppo])

  const importa = async () => {
    if (!aperto || !anteprima || 'guasto' in anteprima || chiesto.aperto !== aperto) return
    const id: ProgettoId = `progetto-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
    const comune = { id, nome: nome.trim(), azienda: azienda.trim(), file: aperto.nome, base: chiesto.base, orientamento: chiesto.orientamento }
    setOccupato(true)
    try {
      await aggiungi(anteprima.misure ? { ...comune, tipo: 'mech', taglio: chiesto.taglio, misure: anteprima.misure } : { ...comune, tipo: 'arma' }, aperto.dati)
      notify('success', `${comune.nome} importato: ${tipo === 'mech' ? 'si ordina dal Catalogo mech' : "si monta dall'arsenale"}`)
      setAperto(null)
    } catch (guasto) {
      setErrore(`Non riesco a salvare il progetto: ${messaggio(guasto)}`)
    } finally {
      setOccupato(false)
    }
  }

  return (
    <section>
      <SectionLabel>Progetti 3D della tua azienda</SectionLabel>
      <p className="mt-1 max-w-[80ch] text-label text-fg-3">
        Importa un'arma o un mech in formato 3D ({FORMATI.join(', ').toUpperCase()}) e usalo come gli altri. La forma è quella del tuo file, le prestazioni sono quelle del modello di serie che scegli. I file restano su questo computer.
      </p>
      <input
        ref={scelta}
        type="file"
        className="hidden"
        accept={FORMATI.map((formato) => `.${formato}`).join(',')}
        aria-label="File 3D da importare"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void apri(file)
        }}
      />
      <button type="button" className={`btn mt-4 ${aperto ? '' : 'btn-primary'}`} disabled={occupato} onClick={() => scelta.current?.click()}>
        {occupato ? 'Attendi…' : aperto ? 'Scegli un altro file' : 'Scegli un file 3D'}
      </button>
      {errore ? (
        <p className="mt-2 text-label text-crit" role="alert">
          {errore}
        </p>
      ) : null}

      {aperto ? (
        <div className="mt-4 grid grid-cols-[360px_minmax(0,1fr)] gap-6">
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void importa()
            }}
          >
            <Scelta label="Che cos'è" value={tipo} onChange={(valore) => setTipo(valore as Progetto['tipo'])} options={[['mech', 'Un mech intero'], ['arma', "Un'arma"]]} />
            <Campo label="Nome">{(id) => <input id={id} className="field w-full" value={nome} maxLength={40} required onChange={(event) => setNome(event.target.value)} />}</Campo>
            <Campo label="Azienda">{(id) => <input id={id} className="field w-full" value={azienda} maxLength={40} required placeholder="Chi lo ha progettato" onChange={(event) => setAzienda(event.target.value)} />}</Campo>
            {tipo === 'mech' ? (
              <Scelta label="Prestazioni di" value={baseMech} onChange={setBaseMech} options={BASI_MECH.map((offer) => [offer.id, `${offer.model}${offer.mechClass === 'titan' ? ' (baia Titan)' : ''}`])} />
            ) : (
              <Scelta label="Prestazioni di" value={baseArma} onChange={setBaseArma} options={BASI_ARMA.map((arma) => [arma.id, arma.name])} />
            )}
            <Scelta label="Asse verticale del file" value={orientamento.alto} onChange={(alto) => setOrientamento({ ...orientamento, alto: alto as 'y' | 'z' })} options={[['y', 'Y (GLB, FBX)'], ['z', 'Z (CAD, STL)']]} />
            <Scelta
              label="Rotazione"
              value={String(orientamento.giro)}
              onChange={(giro) => setOrientamento({ ...orientamento, giro: Number(giro) as Orientamento['giro'] })}
              options={[0, 90, 180, 270].map((giro) => [String(giro), `${giro}°`])}
            />
            {tipo === 'mech' ? (
              <>
                <Scelta label="Gambe" value={taglio.cammina ? 'due' : 'unico'} onChange={(valore) => setTaglio({ ...taglio, cammina: valore === 'due' })} options={[['due', 'Due gambe che camminano'], ['unico', 'Corpo unico, non si piega']]} />
                {taglio.cammina ? (
                  <>
                    <Cursore label="Altezza delle anche" value={taglio.anche} min={0.25} max={0.7} onChange={(anche) => setTaglio({ ...taglio, anche })} />
                    <Cursore label="Larghezza delle gambe" value={taglio.gambe} min={0.2} max={1} onChange={(gambe) => setTaglio({ ...taglio, gambe })} />
                  </>
                ) : null}
              </>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={occupato || !gruppo || chiesto.aperto !== aperto || !nome.trim() || !azienda.trim()}>
              Importa
            </button>
          </form>
          <div>
            <div className="h-[460px] border border-line bg-black/30">
              {gruppo ? (
                <Canvas key={tipo} camera={{ position: tipo === 'mech' ? [5.5, 4.5, 8.5] : [4, 1.5, 3], fov: 40 }} dpr={[1, 1.5]}>
                  <hemisphereLight args={['#e4e9ee', '#3b3732', 1.6]} />
                  <directionalLight position={[5, 8, 7]} intensity={2.6} />
                  <gridHelper args={[8, 8, '#5b6168', '#33373b']} position={[0, tipo === 'mech' ? 0 : -1, 0]} />
                  <arrowHelper args={[new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, tipo === 'mech' ? 0.02 : -0.98, 1.3), 1.4, '#e8e4da', 0.5, 0.3]} />
                  <primitive object={gruppo} />
                  <OrbitControls target={tipo === 'mech' ? [0, 2.4, 0] : [0, 0, 0.8]} enablePan={false} makeDefault />
                </Canvas>
              ) : (
                <p className={`p-6 text-label ${anteprima ? 'text-crit' : 'text-fg-3'}`} role={anteprima ? 'alert' : 'status'}>
                  {anteprima && 'guasto' in anteprima ? anteprima.guasto : "Preparo l'anteprima…"}
                </p>
              )}
            </div>
            <p className="mt-2 text-label text-fg-3">
              La freccia indica il davanti{tipo === 'mech' && taglio.cammina ? ': gira il modello finché guarda da quella parte. Arancio le cosce, azzurro gli stinchi, verde i piedi; il grigio sta fermo con lo scafo.' : ': la bocca da fuoco deve puntare da quella parte.'}
            </p>
          </div>
        </div>
      ) : null}

      {progetti.length > 0 ? (
        <table className="dossier-table mt-6 w-full">
          <thead>
            <tr>
              <th>Progetto</th>
              <th>Azienda</th>
              <th>File</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {progetti.map((progetto) => (
              <Riga key={progetto.id} progetto={progetto} usa={() => (progetto.tipo === 'mech' ? setView('catalog') : openArsenal())} />
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  )
}

/** Vero se il progetto è addosso a un mech, in magazzino o in lavorazione. */
function inUso(id: string): boolean {
  const { wear, stock, jobs } = useCompanyStore.getState()
  const pezzi = Object.entries(stock).filter(([, quanti]) => quanti > 0)
  const montati = useHangarStore.getState().bays.filter((bay) => wear[bay.id]?.status !== 'empty')
  return JSON.stringify([montati.map((bay) => bay.loadout), wear, pezzi, jobs]).includes(id)
}

function Riga({ progetto, usa }: { progetto: Progetto; usa: () => void }) {
  const notify = useHangarStore((state) => state.notify)
  const offerta = findOffer(progetto.id)
  const elimina = () => {
    if (inUso(progetto.id)) return notify('warning', `${progetto.nome} è su un mech, in magazzino o in lavorazione: prima toglilo da lì`)
    useConfirmStore.getState().ask({
      title: `Eliminare ${progetto.nome}?`,
      confirmLabel: 'Elimina',
      rows: [['File', progetto.file]],
      effects: ["Il progetto esce dal catalogo. Per riaverlo va importato di nuovo; il tuo file originale non si tocca"],
      onConfirm: () => {
        useProgettiStore
          .getState()
          .togli(progetto.id)
          .catch((errore: unknown) => notify('critical', `Non riesco a eliminare il progetto: ${messaggio(errore)}`))
      }
    })
  }
  return (
    <tr>
      <td>
        <span className="flex items-center gap-3">
          <Thumb subject={offerta ? { kind: 'mech', loadout: offerta.loadout } : { kind: 'part', partId: progetto.id }} alt={progetto.nome} className="h-[90px] w-[120px] shrink-0" />
          <span className="text-fg">{progetto.nome}</span>
        </span>
      </td>
      <td>{progetto.azienda}</td>
      <td className="text-fg-3">{progetto.file}</td>
      <td className="whitespace-nowrap text-right">
        <button type="button" className="btn h-8" onClick={usa}>
          {progetto.tipo === 'mech' ? 'Ordina dal catalogo' : "Apri l'arsenale"}
        </button>
        <button type="button" className="btn ml-2 h-8" onClick={elimina}>
          Elimina
        </button>
      </td>
    </tr>
  )
}

function colora(oggetto: THREE.Object3D, colore: string | undefined): void {
  oggetto.traverse((figlio) => {
    const mesh = figlio as THREE.Mesh
    if (mesh.isMesh) mesh.material = new THREE.MeshStandardMaterial({ color: colore, metalness: 0.3, roughness: 0.6, side: THREE.DoubleSide })
  })
}

function Campo({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label className="label mb-1 block" htmlFor={id}>
        {label}
      </label>
      {children(id)}
    </div>
  )
}

function Scelta({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void }) {
  return (
    <Campo label={label}>
      {(id) => (
        <select id={id} className="field w-full" value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([valore, testo]) => (
            <option key={valore} value={valore}>
              {testo}
            </option>
          ))}
        </select>
      )}
    </Campo>
  )
}

function Cursore({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return <Campo label={`${label}: ${Math.round(value * 100)}%`}>{(id) => <input id={id} type="range" className="w-full" min={min} max={max} step={0.01} value={value} onChange={(event) => onChange(Number(event.target.value))} />}</Campo>
}
