import { ZONE_LABEL, type Zone } from '@/field/fieldState'
import { DIFFICULTIES, MAPS, missionOf } from '@/field/missions'
import { useModalFocus } from '@/lib/focus'
import { formatClock, formatCredits, formatNumber } from '@/lib/format'
import { useRef } from 'react'
import { accuracy, careerOf, type MissionLog } from '@/lib/missionLog'
import { formatLength, worldKmh } from '@/lib/scale'
import { formatSimDate, useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { KeyHint, SectionLabel } from './primitives'

/* ============================================================================
 * Rapporto di missione e storico
 * Al rientro dal campo si vede com'è andata; lo stesso rapporto resta nello
 * storico, che fa parte della partita e si salva con lei.
 * ========================================================================== */

const RESULT: Record<MissionLog['result'], string> = { won: 'Missione compiuta', ejected: 'Pilota espulso', aborted: 'Missione interrotta', fallen: 'Pilota caduto', withdrawn: 'Ritirata' }
/** Cosa costa una missione persa, detto nel rapporto. */
const LOSS: Partial<Record<MissionLog['result'], string>> = {
  ejected: 'Collaudo non superato: la squadra di recupero riporta il mech in officina in 8 ore.',
  fallen: 'Pilota caduto a piedi: collaudo non superato. La squadra di recupero riporta il pilota ferito e il mech in officina in 8 ore.',
  withdrawn: 'Ritirata con il mech fuori uso: collaudo non superato. La squadra di recupero lo riporta in officina in 8 ore.'
}

function percent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-1.5">
      <dt className="text-label text-fg-2">{label}</dt>
      <dd className="num text-label text-fg">{value}</dd>
    </div>
  )
}

/** Tutti i numeri di una missione, in due colonne. */
function Figures({ log }: { log: MissionLog }) {
  const { stats } = log
  return (
    <div className="grid gap-x-8 sm:grid-cols-2">
      <dl>
        {log.mode === 'range' ? <Row label="Bersagli abbattuti" value={String(log.targetsDown)} /> : <Row label={log.squad ? 'Ostili abbattuti dalla squadra' : 'Ostili fuori combattimento'} value={String(log.kills)} />}
        <Row label="Colpi sparati" value={formatNumber(stats.shots)} />
        <Row label="Colpi a segno" value={formatNumber(stats.hits)} />
        <Row label="Precisione" value={percent(accuracy(stats))} />
        <Row label="Danni inflitti" value={formatNumber(stats.damageDealt)} />
      </dl>
      <dl>
        <Row label="Danni subiti" value={formatNumber(stats.damageTaken)} />
        <Row label="Distanza percorsa" value={formatLength(stats.distance)} />
        <Row label="Velocità massima" value={`${formatNumber(worldKmh(stats.topSpeed))} km/h`} />
        <Row label="Palazzi crollati" value={String(stats.buildings)} />
        <Row label="Riparazioni e fumogeni" value={`${stats.repairs} e ${stats.smoke}`} />
      </dl>
    </div>
  )
}

/** Rapporto al rientro in hangar: si chiude con un pulsante o con Esc. */
export function MissionDebrief() {
  const log = useCompanyStore((state) => state.missions.find((entry) => entry.id === state.debrief))
  const close = useCompanyStore((state) => state.closeDebrief)
  const setView = useCompanyStore((state) => state.setView)
  const testing = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const root = useRef<HTMLDivElement>(null)
  useModalFocus(root, Boolean(log) && !testing)
  if (!log || testing) return null

  return (
    <div ref={root} className="absolute inset-0 z-[65] flex items-center justify-center bg-black/60 p-6" onClick={close} role="presentation">
      <section className="panel rise-in max-h-full w-[min(680px,100%)]" onClick={(event) => event.stopPropagation()} aria-modal="true" role="dialog" aria-label="Rapporto di missione">
        <header className="panel-head">
          <div>
            <h2 className={`text-[22px] font-medium leading-7 ${LOSS[log.result] ? 'text-crit' : 'text-fg'}`}>{RESULT[log.result]}</h2>
            <p className="panel-sub">
              {log.callsign}, {missionOf(log.mode).label.toLowerCase()} in {MAPS[log.map].place}
              {log.mode === 'range' ? '' : `, difficoltà ${DIFFICULTIES[log.difficulty].label.toLowerCase()}`}
            </p>
          </div>
          <div className="text-right">
            <p className="num text-[22px] leading-7 text-fg">{formatClock(log.duration)}</p>
            <p className="panel-sub">durata</p>
          </div>
        </header>
        <div className="panel-body flex-1 space-y-5 overflow-y-auto">
          {LOSS[log.result] ? <p className="text-label text-crit">{LOSS[log.result]}</p> : null}
          <Figures log={log} />
          <div>
            <SectionLabel right={percent(log.integrity)}>Stato del mech al rientro</SectionLabel>
            <ul className="mt-2 grid grid-cols-5 gap-3">
              {(Object.keys(log.zones) as Zone[]).map((zone) => (
                <li key={zone}>
                  <span className="meter-track block">
                    <span className="meter-fill block" data-status={log.zones[zone] < 0.3 ? 'crit' : log.zones[zone] < 0.6 ? 'warn' : 'neutral'} style={{ transform: `scaleX(${log.zones[zone]})` }} />
                  </span>
                  <span className="mt-1 flex justify-between text-meta text-fg-3">
                    <span>{ZONE_LABEL[zone]}</span>
                    <span className="num">{Math.round(log.zones[zone] * 100)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {log.squad ? (
            <div>
              <SectionLabel>Squadra</SectionLabel>
              <ul className="mt-2 divide-y divide-line">
                {log.squad.map((pilot) => (
                  <li key={pilot.seat} className="flex items-baseline justify-between gap-4 py-1.5 text-label">
                    <span className="min-w-0 truncate text-fg">
                      <span className="num mr-2 text-fg-3">{pilot.seat}</span>
                      {pilot.name}
                      <span className="ml-2 text-fg-3">{pilot.callsign}</span>
                    </span>
                    <span className="shrink-0 text-fg-2">
                      {log.mode === 'range' ? '' : `${pilot.kills} ${pilot.kills === 1 ? 'ostile' : 'ostili'}, `}
                      {pilot.standing ? 'In piedi' : 'Fuori combattimento'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-label text-fg-2">{log.credits > 0 ? `Paga: ${formatCredits(log.credits)}, reputazione +${log.reputation}.` : 'Nessuna paga per questa missione.'}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                close()
                setView('missions')
              }}
            >
              Vedi lo storico
            </button>
            <button type="button" className="btn btn-primary" onClick={close} data-autofocus>
              Torna all'hangar
              <KeyHint>Esc</KeyHint>
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

/** Scheda dell'azienda: i totali del pilota e le missioni, dalla più recente. */
export function MissionHistory() {
  const missions = useCompanyStore((state) => state.missions)
  const total = careerOf(missions)
  if (missions.length === 0) {
    return <p className="text-label text-fg-3">Nessuna missione ancora. Scegli un mech, premi T, e al rientro trovi qui il rapporto.</p>
  }
  return (
    <section>
      <SectionLabel right={missions.length === 1 ? 'una missione' : `${missions.length} missioni`}>Carriera</SectionLabel>
      <div className="mt-1 grid gap-x-8 sm:grid-cols-3">
        <dl>
          <Row label="Missioni compiute" value={`${total.won} su ${missions.length}`} />
          <Row label="Tempo sul campo" value={formatClock(total.duration)} />
        </dl>
        <dl>
          <Row label="Ostili fuori combattimento" value={formatNumber(total.kills)} />
          <Row label="Precisione" value={percent(accuracy(total))} />
        </dl>
        <dl>
          <Row label="Distanza percorsa" value={formatLength(total.distance)} />
          <Row label="Guadagni" value={formatCredits(total.credits)} />
        </dl>
      </div>
      <table className="dossier-table mt-6 w-full">
        <thead>
          <tr>
            <th>Data</th>
            <th>Mech</th>
            <th>Missione</th>
            <th>Esito</th>
            <th className="text-right">Durata</th>
            <th className="text-right">Ostili</th>
            <th className="text-right">Precisione</th>
            <th className="text-right">Danni inflitti</th>
            <th className="text-right">Subiti</th>
            <th className="text-right">Integrità</th>
          </tr>
        </thead>
        <tbody>
          {missions.map((log) => (
            <tr key={log.id}>
              <td className="num">{formatSimDate(log.time)}</td>
              <td className="text-fg">{log.callsign}</td>
              <td>
                {missionOf(log.mode).label}, {MAPS[log.map].label.toLowerCase()}
              </td>
              <td className={log.result === 'won' ? 'text-fg' : undefined}>{RESULT[log.result]}</td>
              <td className="num text-right">{formatClock(log.duration)}</td>
              <td className="num text-right">{log.mode === 'range' ? '—' : log.kills}</td>
              <td className="num text-right">{percent(accuracy(log.stats))}</td>
              <td className="num text-right">{formatNumber(log.stats.damageDealt)}</td>
              <td className="num text-right">{formatNumber(log.stats.damageTaken)}</td>
              <td className="num text-right">{percent(log.integrity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
