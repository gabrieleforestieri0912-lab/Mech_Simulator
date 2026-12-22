import { useMemo } from 'react'
import { BAY_LAYOUTS, getBayLayout } from '@/data/bays'
import {
  DEFAULT_PILOT_ID,
  DRONES,
  DRONE_KINDS,
  MAX_PART_LEVEL,
  MAX_PILOT_LEVEL,
  PILOTS,
  SHIP_LEVELS,
  SHIP_NAME,
  SHIP_STRIKE,
  SIMULATOR,
  SPECIALTIES,
  levelOf,
  pilotSkills,
  upgradeGain,
  upgradeQuote,
  xpForLevel,
  type PilotProfile,
  KITS
} from '@/data/crew'
import { getPart } from '@/data/partsCatalog'
import { missingCredits, spendSummary } from '@/lib/conferma'
import { formatCredits, formatNumber } from '@/lib/format'
import { MATERIALS, MATERIAL_IDS, billValue, formatMaterial } from '@/lib/production'
import { WORLD_SCALE } from '@/lib/scale'
import { confirmSpend } from '@/store/useConfirmStore'
import { formatSimSpan, useCompanyStore } from '@/store/useCompanyStore'
import { useCrewStore } from '@/store/useCrewStore'
import { useHangarStore } from '@/store/useHangarStore'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'
import type { BayId, Part } from '@/types/mecha'
import { Thumb } from '../thumbs/Thumb'
import { Reason, SectionLabel } from './primitives'

/* ============================================================================
 * Equipaggio e appoggi: le quattro schede dell'azienda che non riguardano la
 * cassa ma chi va in missione e con cosa. Piloti, livelli dei pezzi, droni di
 * scorta, nave appoggio.
 * ========================================================================== */

/**
 * La testa di profilo, nel colore del pilota: casco di volo con la visiera, elmo chiuso
 * di una corazza con la fessura colorata, oppure la testa squadrata di un androide.
 */
export function PilotBadge({ pilot, size = 44 }: { pilot: PilotProfile; size?: number }) {
  const kit = pilot.kit ?? 'tuta'
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
      <rect width="44" height="44" rx="8" fill="#232325" />
      {kit === 'tuta' ? (
        <>
          <path d="M9 27c0-10 6-17 14-17s13 6 13 14v6H22l-4 5H9z" fill={pilot.helmet} />
          <path d="M21 19h15v7H24z" fill="#10151a" />
          <path d="M22 20.5h13" stroke="#7fd4f0" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
          <rect x="9" y="30" width="13" height="4" fill="#141415" opacity="0.5" />
        </>
      ) : kit === 'corazza' ? (
        <>
          <path d="M9 26c0-10 6-17 14-17 8 0 13 6 13 13v5l-4 8H14l-5-4z" fill={pilot.helmet} />
          <path d="M19 9h8v4h-8z" fill={pilot.band} />
          <path d="M20 19h16v6l-2 2H22z" fill={pilot.visor} />
          <path d="M22 28h12l-2 7H19z" fill={pilot.suit} />
          <path d="M9 26h8v5h-6z" fill="#141415" opacity="0.35" />
        </>
      ) : (
        <>
          <path d="M26 5v7" stroke={pilot.suit} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="26" cy="5" r="2" fill={pilot.visor} />
          <rect x="10" y="12" width="25" height="21" rx="3" fill={pilot.helmet} />
          <rect x="19" y="17" width="16" height="9" rx="1.5" fill={pilot.suit} />
          <rect x="21" y="20" width="12" height="3" rx="1.5" fill={pilot.visor} />
          <circle cx="12" cy="22" r="4" fill={pilot.band} />
          <rect x="17" y="33" width="10" height="5" fill={pilot.suit} />
        </>
      )}
    </svg>
  )
}

/** Sei tacche: quante sono piene dice il livello. */
export function LevelPips({ level, max = MAX_PART_LEVEL }: { level: number; max?: number }) {
  return (
    <span className="inline-flex gap-[3px]" role="img" aria-label={`Livello ${level} di ${max}`}>
      {Array.from({ length: max }, (_, k) => (
        <span key={k} className={`h-[10px] w-[5px] rounded-[1px] ${k < level ? 'bg-accent' : 'bg-line-strong'}`} />
      ))}
    </span>
  )
}

/** Una spesa dell'equipaggio: sopra la soglia si conferma. */
function spend(title: string, confirmLabel: string, cost: number, action: () => void, delivery?: string): void {
  confirmSpend(cost, spendSummary({ title, confirmLabel, cost, credits: useCompanyStore.getState().credits, delivery }), action)
}

function bayOfPilot(pilotId: string, assignments: Partial<Record<BayId, string>>): BayId | null {
  const entry = Object.entries(assignments).find(([, id]) => id === pilotId)
  return entry ? (Number(entry[0]) as BayId) : null
}

export function Pilots() {
  const pilots = useCrewStore((state) => state.pilots)
  const assignments = useCrewStore((state) => state.assignments)
  const hirePilot = useCrewStore((state) => state.hirePilot)
  const trainPilot = useCrewStore((state) => state.trainPilot)
  const assignPilot = useCrewStore((state) => state.assignPilot)
  const bays = useHangarStore((state) => state.bays)
  const credits = useCompanyStore((state) => state.credits)
  const hired = PILOTS.filter((pilot) => pilots[pilot.id])
  const market = PILOTS.filter((pilot) => !pilots[pilot.id])

  return (
    <div className="grid grid-cols-12 gap-8">
      <section className="col-span-12 lg:col-span-7">
        <SectionLabel right={String(hired.length)}>Piloti della casa</SectionLabel>
        <ul className="mt-2 divide-y divide-line">
          {hired.map((pilot) => {
            const xp = pilots[pilot.id].xp
            const level = levelOf(xp)
            const floor = xpForLevel(level)
            const next = xpForLevel(level + 1)
            const bayId = bayOfPilot(pilot.id, assignments)
            const first = pilot.id === DEFAULT_PILOT_ID
            return (
              <li key={pilot.id} className="py-4">
                <div className="flex items-start gap-4">
                  <PilotBadge pilot={pilot} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-ui font-medium text-fg">
                        {pilot.name} <span className="font-normal text-fg-2">«{pilot.callsign}»</span>
                      </p>
                      <p className="num text-label text-fg">Livello {level}</p>
                    </div>
                    <p className="mt-1 text-label text-fg-3">
                      {SPECIALTIES[pilot.specialty].name}, {KITS[pilot.kit ?? 'tuta']}: {SPECIALTIES[pilot.specialty].gift}.{' '}
                      {first ? 'Pilota ogni mech che non ha un pilota suo.' : bayId ? `Pilota ${bays[bayId - 1]?.loadout.callsign} in ${getBayLayout(bayId).name}.` : 'Senza mech: assegnagliene uno qui sotto.'}
                    </p>
                    <div className="meter-track mt-3">
                      <div className="meter-fill" data-status="accent" style={{ transform: `scaleX(${level >= MAX_PILOT_LEVEL ? 1 : (xp - floor) / Math.max(1, next - floor)})` }} />
                    </div>
                    <p className="num mt-1 text-meta text-fg-3">{level >= MAX_PILOT_LEVEL ? 'Asso: livello massimo' : `${formatNumber(xp - floor)} / ${formatNumber(next - floor)} punti esperienza per il livello ${level + 1}`}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
                      {pilotSkills(pilot.specialty, level).map((skill) => (
                        <div key={skill.label} className={`flex items-baseline justify-between gap-3 text-label ${skill.unlocked ? 'text-fg-2' : 'text-fg-3'}`}>
                          <dt>{skill.label}</dt>
                          <dd className="num shrink-0">{skill.unlocked ? skill.value || 'attivo' : `dal livello ${skill.from}`}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {first ? null : (
                        <label className="flex items-center gap-2 text-label text-fg-3">
                          Mech
                          <select
                            className="field h-8 py-0 text-label"
                            value={bayId ?? ''}
                            onChange={(event) => (event.target.value ? assignPilot(Number(event.target.value) as BayId, pilot.id) : bayId ? assignPilot(bayId, DEFAULT_PILOT_ID) : undefined)}
                          >
                            <option value="">Nessuno</option>
                            {BAY_LAYOUTS.map((bay) => (
                              <option key={bay.id} value={bay.id}>
                                {bays[bay.id - 1]?.loadout.callsign} ({bay.name})
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <button
                        type="button"
                        className="btn"
                        disabled={level >= SIMULATOR.maxLevel || credits < SIMULATOR.cost}
                        onClick={() => spend(`Un turno al simulatore per ${pilot.callsign}?`, 'Conferma il turno', SIMULATOR.cost, () => trainPilot(pilot.id))}
                      >
                        Un turno al simulatore, {formatCredits(SIMULATOR.cost)}
                      </button>
                    </div>
                    <Reason>{level >= SIMULATOR.maxLevel ? `Il simulatore si ferma al livello ${SIMULATOR.maxLevel}: oltre si cresce in missione` : missingCredits(SIMULATOR.cost, credits)}</Reason>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
        <p className="mt-2 text-label text-fg-3">
          L'esperienza si fa in missione: conta chi vince, chi abbatte e chi rientra. Il simulatore porta fino al livello {SIMULATOR.maxLevel}.
        </p>
      </section>

      <section className="col-span-12 lg:col-span-5">
        <SectionLabel right={market.length > 0 ? String(market.length) : undefined}>Piloti da ingaggiare</SectionLabel>
        {market.length === 0 ? (
          <p className="mt-2 text-label text-fg-3">Tutti i piloti disponibili sono già della casa.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {market.map((pilot) => (
              <li key={pilot.id} className="flex items-start gap-4 py-4">
                <PilotBadge pilot={pilot} />
                <div className="min-w-0 flex-1">
                  <p className="text-ui font-medium text-fg">
                    {pilot.name} <span className="font-normal text-fg-2">«{pilot.callsign}»</span>
                  </p>
                  <p className="mt-1 text-label text-fg-2">
                    {SPECIALTIES[pilot.specialty].name}, livello {pilot.startLevel}, {KITS[pilot.kit ?? 'tuta']}
                  </p>
                  <p className="mt-1 text-label text-fg-3">{pilot.bio}</p>
                  <button
                    type="button"
                    className="btn mt-3"
                    disabled={credits < pilot.cost}
                    onClick={() => spend(`${pilot.kit === 'androide' ? 'Attivare' : 'Ingaggiare'} ${pilot.name}?`, pilot.kit === 'androide' ? 'Attiva' : 'Ingaggia', pilot.cost, () => hirePilot(pilot.id))}
                  >
                    {pilot.kit === 'androide' ? 'Attiva' : 'Ingaggia'} per {formatCredits(pilot.cost)}
                  </button>
                  <Reason>{missingCredits(pilot.cost, credits)}</Reason>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const CATEGORY_ORDER: Part['category'][] = ['weapon', 'chassis', 'legs', 'arms', 'reactor', 'electronics']
const CATEGORY_NAME: Record<Part['category'], string> = { weapon: 'Armi', chassis: 'Telai', legs: 'Gambe', arms: 'Braccia', reactor: 'Reattori', electronics: 'Elettronica' }

/** I modelli che la casa possiede: montati su un mech o fermi in magazzino. */
function useOwnedParts(only?: BayId): Array<{ part: Part; mounted: string[] }> {
  const bays = useHangarStore((state) => state.bays)
  const stock = useCompanyStore((state) => state.stock)
  return useMemo(() => {
    const owned = new Map<string, string[]>()
    for (const bay of bays) {
      if (only && bay.id !== only) continue
      const { loadout } = bay
      for (const id of [loadout.chassisId, loadout.legsId, loadout.armsId, loadout.reactorId, loadout.electronicsId, ...Object.values(loadout.weapons)]) {
        if (!id) continue
        const list = owned.get(id) ?? []
        if (!list.includes(loadout.callsign)) list.push(loadout.callsign)
        owned.set(id, list)
      }
    }
    if (!only) for (const [id, count] of Object.entries(stock)) if (count > 0 && !owned.has(id)) owned.set(id, [])
    return [...owned.entries()]
      .map(([id, mounted]) => ({ part: getPart(id), mounted }))
      .filter((entry): entry is { part: Part; mounted: string[] } => Boolean(entry.part))
      .sort((a, b) => CATEGORY_ORDER.indexOf(a.part.category) - CATEGORY_ORDER.indexOf(b.part.category) || a.part.name.localeCompare(b.part.name))
  }, [bays, stock, only])
}

/** Una riga di potenziamento: livello, cosa rende, cosa costa, il pulsante. */
export function UpgradeRow({ part, mounted, compact = false }: { part: Part; mounted?: string[]; compact?: boolean }) {
  const level = useCrewStore((state) => state.partLevels[part.id] ?? 1)
  const job = useCompanyStore((state) => state.jobs.find((entry) => entry.kind === 'upgrade' && entry.partId === part.id))
  const clock = useCompanyStore((state) => state.clock)
  const credits = useCompanyStore((state) => state.credits)
  const materials = useCompanyStore((state) => state.materials)
  const requestUpgrade = useCompanyStore((state) => state.requestUpgrade)
  const quote = upgradeQuote(part, level)
  const needs = MATERIAL_IDS.filter((id) => quote.materials[id] > 0)
  const lacking = needs.filter((id) => materials[id] + 1e-6 < quote.materials[id])
  const short = credits < quote.credits || lacking.length > 0
  const why = [missingCredits(quote.credits, credits), lacking.length > 0 ? `Mancano in officina: ${lacking.map((id) => `${MATERIALS[id].short} ${formatMaterial(id, quote.materials[id] - materials[id])}`).join(', ')}` : null].filter(Boolean).join(' · ')
  const askUpgrade = () => {
    const summary = spendSummary({ title: `Portare ${part.name} al livello ${level + 1}?`, confirmLabel: 'Potenzia', cost: quote.credits, credits, delivery: `${quote.hours} ore di officina` })
    summary.rows.push(...needs.map((id): [string, string] => [MATERIALS[id].short, formatMaterial(id, quote.materials[id])]))
    // Anche i materiali sono soldi: contano per la soglia.
    confirmSpend(quote.credits + billValue(quote.materials), summary, () => requestUpgrade(part.id))
  }

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Thumb subject={{ kind: 'part', partId: part.id }} alt="" className={compact ? 'h-[30px] w-[40px] shrink-0' : 'h-[42px] w-[56px] shrink-0'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className="line-clamp-2 min-w-0 text-label font-medium text-fg" title={part.name}>
              {part.name}
            </p>
            <LevelPips level={level} />
          </div>
          <p className="mt-1 line-clamp-2 text-label text-fg-3" title={`${upgradeGain(part)}${mounted && mounted.length > 0 ? `, su ${mounted.join(', ')}` : ''}`}>
            {upgradeGain(part)}
            {mounted && mounted.length > 0 ? `, su ${mounted.join(', ')}` : mounted ? ', in magazzino' : ''}
          </p>
        </div>
      </div>
      {level >= MAX_PART_LEVEL ? (
        <p className="mt-2 text-label text-fg-3">Livello massimo.</p>
      ) : job ? (
        <p className="num mt-2 text-label text-fg-2">Sul banco per il livello {level + 1}: pronto fra {formatSimSpan(job.end - clock)}</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="num text-meta text-fg-3">
              {formatCredits(quote.credits)}, {quote.hours} ore
              {needs.map((id) => `, ${MATERIALS[id].short.toLowerCase()} ${formatMaterial(id, quote.materials[id])}`).join('')}
            </p>
            <button type="button" className="btn" disabled={short} onClick={askUpgrade}>
              Porta al livello {level + 1}
            </button>
          </div>
          <Reason className="mt-1 text-right">{why}</Reason>
        </>
      )}
    </li>
  )
}

export function Upgrades() {
  const owned = useOwnedParts()
  const groups = CATEGORY_ORDER.map((category) => ({ category, entries: owned.filter((entry) => entry.part.category === category) })).filter((group) => group.entries.length > 0)

  return (
    <div>
      <p className="max-w-[72ch] text-body text-fg-2">
        L'officina porta un modello di pezzo fino al livello {MAX_PART_LEVEL}. Il livello è del modello, non dell'esemplare: vale per tutti quelli montati e per quelli che produrrai. Costa crediti, materiali e ore di squadra, come una produzione.
      </p>
      <div className="mt-6 grid grid-cols-12 gap-x-8 gap-y-6">
        {groups.map((group) => (
          <section key={group.category} className="col-span-12 lg:col-span-6">
            <SectionLabel right={String(group.entries.length)}>{CATEGORY_NAME[group.category]}</SectionLabel>
            <ul className="mt-1 divide-y divide-line">
              {group.entries.map(({ part, mounted }) => (
                <UpgradeRow key={part.id} part={part} mounted={mounted} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

/** I pezzi di un solo mech, per la sua scheda. */
export function BayUpgrades({ bayId }: { bayId: BayId }) {
  const owned = useOwnedParts(bayId)
  return (
    <ul className="divide-y divide-line">
      {owned.map(({ part }) => (
        <UpgradeRow key={part.id} part={part} compact />
      ))}
    </ul>
  )
}

export function Drones() {
  const stock = useCrewStore((state) => state.droneStock)
  const bayDrones = useCrewStore((state) => state.bayDrones)
  const buyDrone = useCrewStore((state) => state.buyDrone)
  const setBayDrone = useCrewStore((state) => state.setBayDrone)
  const bays = useHangarStore((state) => state.bays)
  const credits = useCompanyStore((state) => state.credits)

  return (
    <div className="grid grid-cols-12 gap-8">
      <section className="col-span-12 lg:col-span-7">
        <SectionLabel>Droni di scorta</SectionLabel>
        <ul className="mt-2 divide-y divide-line">
          {DRONE_KINDS.map((kind) => {
            const drone = DRONES[kind]
            const mounted = Object.values(bayDrones).filter((entry) => entry === kind).length
            return (
              <li key={kind} className="flex items-start gap-4 py-4">
                <DroneGlyph color={drone.color} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-ui font-medium text-fg">
                      {drone.name} <span className="font-normal text-fg-2">{drone.role.toLowerCase()}</span>
                    </p>
                    <p className="num text-label text-fg-2">
                      {stock[kind]} liberi, {mounted} montati
                    </p>
                  </div>
                  <p className="mt-1 max-w-[62ch] text-label text-fg-3">{drone.description}</p>
                  <button type="button" className="btn mt-3" disabled={credits < drone.cost} onClick={() => spend(`Comprare un drone ${drone.name}?`, 'Compra', drone.cost, () => buyDrone(kind))}>
                    Compra per {formatCredits(drone.cost)}
                  </button>
                  <Reason>{missingCredits(drone.cost, credits)}</Reason>
                </div>
              </li>
            )
          })}
        </ul>
      </section>
      <section className="col-span-12 lg:col-span-5">
        <SectionLabel>Un drone per mech</SectionLabel>
        <ul className="mt-2 divide-y divide-line">
          {BAY_LAYOUTS.map((bay) => (
            <li key={bay.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="line-clamp-2 text-label text-fg" title={bays[bay.id - 1]?.loadout.callsign}>
                  {bays[bay.id - 1]?.loadout.callsign}
                </span>
                <span className="block text-label text-fg-3">{bay.name}</span>
              </span>
              <DroneSelect bayId={bay.id} value={bayDrones[bay.id] ?? null} onChange={(kind) => setBayDrone(bay.id, kind)} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-label text-fg-3">Il drone segue il mech in missione e fa il suo lavoro da solo. Se il pilota si espelle, il drone rientra con la squadra di recupero.</p>
      </section>
    </div>
  )
}

export function DroneSelect({ bayId, value, onChange }: { bayId: BayId; value: string | null; onChange: (kind: (typeof DRONE_KINDS)[number] | null) => void }) {
  const stock = useCrewStore((state) => state.droneStock)
  return (
    <select className="field h-8 w-[190px] shrink-0 py-0 text-label" aria-label={`Drone di ${getBayLayout(bayId).name}`} value={value ?? ''} onChange={(event) => onChange((event.target.value || null) as (typeof DRONE_KINDS)[number] | null)}>
      <option value="">Nessun drone</option>
      {DRONE_KINDS.map((kind) => (
        <option key={kind} value={kind} disabled={value !== kind && stock[kind] < 1}>
          {DRONES[kind].name}, {DRONES[kind].role.toLowerCase()}
          {value !== kind && stock[kind] < 1 ? ' (nessuno libero)' : ''}
        </option>
      ))}
    </select>
  )
}

/** Quattro eliche viste dall'alto: basta a dire "drone" senza un'icona di repertorio. */
export function DroneGlyph({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
      <rect width="44" height="44" rx="8" fill="#232325" />
      <path d="M13 13l18 18M31 13L13 31" stroke="#85858b" strokeWidth="2" />
      {[
        [13, 13],
        [31, 13],
        [13, 31],
        [31, 31]
      ].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="5.5" fill="none" stroke="#a1a1a6" strokeWidth="1.2" />
      ))}
      <rect x="17" y="17" width="10" height="10" rx="2" fill={color} />
    </svg>
  )
}

export function SupportShip() {
  const level = useCrewStore((state) => state.shipLevel)
  const upgradeShip = useCrewStore((state) => state.upgradeShip)
  const credits = useCompanyStore((state) => state.credits)
  const key = useSettingsStore((state) => state.bindings.strike)
  const now = SHIP_LEVELS[level - 1]
  const next = SHIP_LEVELS[level]

  return (
    <div className="grid grid-cols-12 gap-8">
      <section className="col-span-12 lg:col-span-7">
        <SectionLabel right={`livello ${level} di ${SHIP_LEVELS.length}`}>Nave appoggio {SHIP_NAME}</SectionLabel>
        <svg viewBox="0 0 640 150" className="mt-3 w-full" role="img" aria-label={`Profilo della nave appoggio ${SHIP_NAME}`}>
          <path d="M20 86h70l26-22h300l40-26h92l56 30v24l-40 26H160l-60-12H20z" fill="#232325" stroke="rgba(237,237,237,0.16)" />
          <path d="M150 64h250v-14H190z" fill="#19191b" stroke="rgba(237,237,237,0.16)" />
          <path d="M470 38h60v-16h-40z" fill="#19191b" stroke="rgba(237,237,237,0.16)" />
          {Array.from({ length: now.shells }, (_, k) => (
            <g key={k}>
              <rect x={190 + k * 44} y="98" width="26" height="12" rx="2" fill="#141415" stroke="#e3a81c" />
              <path d={`M${203 + k * 44} 110v22`} stroke="#e3a81c" strokeWidth="2" strokeDasharray="3 4" />
            </g>
          ))}
          {[60, 100, 560, 590].map((x) => (
            <circle key={x} cx={x} cy="92" r="3" fill="#7fd4f0" opacity="0.7" />
          ))}
        </svg>
        <dl className="mt-4 grid grid-cols-3 gap-6">
          <div>
            <dt className="label">Granate per salva</dt>
            <dd className="num mt-1 text-figure font-medium text-fg">{now.shells}</dd>
          </div>
          <div>
            <dt className="label">Danno a granata</dt>
            <dd className="num mt-1 text-figure font-medium text-fg">{formatNumber(now.damage)}</dd>
          </div>
          <div>
            <dt className="label">Danno per caricare</dt>
            <dd className="num mt-1 text-figure font-medium text-fg">{formatNumber(now.charge)}</dd>
          </div>
        </dl>
        {next ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-label text-fg-2">
              Livello {level + 1}: {next.shells} granate da {formatNumber(next.damage)}, salva pronta dopo {formatNumber(next.charge)} di danno.
            </p>
            <div className="text-right">
              <button type="button" className="btn" disabled={credits < next.cost} onClick={() => spend(`Potenziare la ${SHIP_NAME} al livello ${level + 1}?`, 'Potenzia', next.cost, upgradeShip)}>
                Potenzia per {formatCredits(next.cost)}
              </button>
              <Reason>{missingCredits(next.cost, credits)}</Reason>
            </div>
          </div>
        ) : (
          <p className="mt-6 border-t border-line pt-4 text-label text-fg-3">La {SHIP_NAME} è al livello massimo.</p>
        )}
      </section>
      <section className="col-span-12 lg:col-span-5">
        <SectionLabel>Come si usa</SectionLabel>
        <ol className="mt-2 space-y-2 text-label text-fg-2">
          <li>La {SHIP_NAME} resta in quota sopra il quartiere per tutta la missione. Ogni colpo che metti a segno le dà dati di tiro: la barra «Nave appoggio» in alto si riempie con il danno che fai.</li>
          <li>A barra piena aggancia un ostile e premi {keyName(key)}: dopo {SHIP_STRIKE.delay} secondi arriva la salva, in un raggio di {Math.round(SHIP_STRIKE.radius * WORLD_SCALE)} metri dal bersaglio.</li>
          <li>Le granate non distinguono: se sei addosso al bersaglio, le prendi anche tu.</li>
        </ol>
      </section>
    </div>
  )
}
