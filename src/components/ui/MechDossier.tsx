import { useMemo, useRef } from 'react'
import { useModalFocus } from '@/lib/focus'
import { MECH_CLASS_SCALE, getBayLayout } from '@/data/bays'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { FACTORY_PROFILES, type MechProfile } from '@/data/mechProfiles'
import { getMountAvailability, resolveLoadout } from '@/data/partsCatalog'
import { combatRatings, sustainedDps } from '@/lib/combat'
import { formatCredits, formatDecimal, formatNumber, formatTons } from '@/lib/format'
import { formatLength } from '@/lib/scale'
import { PAINT_SCHEMES } from '@/lib/palette'
import { MATERIALS, MATERIAL_IDS, billOf, billValue, buildPlan, formatMaterial } from '@/lib/production'
import { computeBuildLevel, computeBuildStats } from '@/lib/stats'
import { useActiveBay, useHangarStore } from '@/store/useHangarStore'
import type { BayId, BuildStats, Loadout, MountId, ResolvedLoadout } from '@/types/mecha'
import { Thumb } from '../thumbs/Thumb'
import { KeyHint, Meter, SectionLabel } from './primitives'

/* ============================================================================
 * Scheda del mecha
 * Lo spazio dedicato a una macchina, fuori dall'hangar: chi è, come combatte,
 * com'è fatta e cosa serve per costruirla. La scena 3D sotto si ferma finché
 * la scheda è aperta.
 * ========================================================================== */

const MOUNT_LABEL: Record<MountId, string> = {
  leftShoulder: 'Pilone dorsale sinistro',
  rightShoulder: 'Pilone dorsale destro',
  leftHand: 'Braccio sinistro',
  rightHand: 'Braccio destro'
}
const MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder', 'leftHand', 'rightHand']
const WEAPON_CLASS: Record<string, string> = { ballistic: 'balistica', missile: 'missili', energy: 'energia', melee: 'mischia', shield: 'scudo' }
const LEG_TYPE: Record<string, string> = { biped: 'bipede', reverse: 'bipede a zampa inversa', quad: 'quadrupede', tracks: 'cingoli' }
const HEAD: Record<string, string> = { visor: 'visore a fessura', sensor: 'sensore ottico singolo', command: 'plancia di comando' }
/** Una squadra di officina: otto tecnici su due turni da otto ore. */
const CREW_HOURS_PER_DAY = 8 * 16

function isFactory(bayId: BayId, loadout: Loadout): boolean {
  const factory = DEFAULT_LOADOUTS[bayId]
  const strip = (value: Loadout) => JSON.stringify({ ...value, callsign: '', paint: '' })
  return strip(factory) === strip(loadout)
}

/** Profilo ricavato dai moduli, per una build che non è più quella di fabbrica. */
function describeBuild(bayId: BayId, loadout: Loadout, resolved: ResolvedLoadout, stats: BuildStats): MechProfile {
  const chassis = resolved.chassis
  const legs = resolved.legs
  const weapons = Object.values(resolved.weapons).filter(Boolean)
  return {
    serial: `AF-${bayId}${(chassis?.id ?? 'x').slice(8, 10).toUpperCase()}-M${String(Math.round(stats.totalWeight / 100)).padStart(3, '0')}`,
    designation: `${loadout.role || 'Configurazione libera'}, ${LEG_TYPE[legs?.legType ?? 'biped']}`,
    doctrine: `${chassis?.description ?? ''} ${legs?.description ?? ''}`.trim(),
    strengths: [
      stats.powerDeficit ? null : `Riserva di potenza di ${formatDecimal(stats.powerBalance)} MW`,
      stats.stability >= 80 ? `Stabilità ${Math.round(stats.stability)}%` : null,
      weapons.length >= 3 ? `${weapons.length} armi montate` : null
    ].filter((line): line is string => Boolean(line)),
    limits: stats.warnings.map((warning) => warning.message)
  }
}

export function MechDossier() {
  const open = useHangarStore((state) => state.dossierOpen)
  if (!open) return null
  return <DossierPage />
}

function DossierPage() {
  const bay = useActiveBay()
  const toggleDossier = useHangarStore((state) => state.toggleDossier)
  const layout = getBayLayout(bay.id)
  const loadout = bay.loadout
  const resolved = useMemo(() => resolveLoadout(loadout), [loadout])
  const stats = useMemo(() => computeBuildStats(loadout), [loadout])
  const ratings = useMemo(() => combatRatings(loadout, stats), [loadout, stats])
  const plan = useMemo(() => buildPlan(loadout), [loadout])
  const factory = isFactory(bay.id, loadout)
  const profile = factory ? FACTORY_PROFILES[bay.id] : describeBuild(bay.id, loadout, resolved, stats)
  const available = getMountAvailability(loadout)
  const cost = plan.parts.reduce((sum, entry) => sum + entry.part.cost, 0)
  const days = Math.ceil(plan.hours / CREW_HOURS_PER_DAY)
  const root = useRef<HTMLDivElement>(null)
  useModalFocus(root, true, '.topbar, .resource-bar')

  return (
    <div ref={root} className="dossier dossier-enter pointer-events-auto absolute inset-x-0 bottom-0 top-[100px] z-30 overflow-y-auto" role="dialog" aria-label={`Scheda di ${loadout.callsign}`}>
      <div className="mx-auto max-w-[1440px] px-8 pb-12 pt-8">
        <header className="flex items-end justify-between gap-6 border-b border-line pb-6">
          <div className="min-w-0">
            <p className="num text-meta text-fg-3">
              {profile.serial} · {layout.name} · classe {layout.mechClass === 'titan' ? 'Titan' : 'standard'}
            </p>
            <h2 className="dossier-title mt-2 truncate">{loadout.callsign || 'Senza nome'}</h2>
            <p className="mt-1 text-body text-fg-2">
              {profile.designation} · livello {computeBuildLevel(loadout)} · {PAINT_SCHEMES[loadout.paint]?.name}
              {factory ? '' : ' · configurazione modificata'}
            </p>
          </div>
          <button type="button" className="btn shrink-0" onClick={toggleDossier}>
            Torna all'hangar
            <KeyHint>D</KeyHint>
          </button>
        </header>

        <div className="mt-6 grid grid-cols-12 gap-6">
          {/* ------------------------------ Profilo ----------------------------- */}
          <section className="col-span-12 xl:col-span-4">
            <SectionLabel>Dottrina d'impiego</SectionLabel>
            <p className="mt-2 text-body text-fg-2">{profile.doctrine}</p>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <SectionLabel>Punti di forza</SectionLabel>
                <ul className="mt-2 space-y-1 text-label text-fg-2">
                  {profile.strengths.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionLabel>Limiti</SectionLabel>
                <ul className="mt-2 space-y-1 text-label text-fg-2">
                  {profile.limits.length === 0 ? <li>Nessuno rilevato</li> : profile.limits.map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
            </div>

            <Avionics loadout={loadout} resolved={resolved} />

            <div className="mt-6">
              <SectionLabel right={`${formatNumber(Math.round(sustainedDps(loadout)))} danni/s`}>Qualità di combattimento</SectionLabel>
              <div className="mt-3 space-y-3">
                {ratings.map((rating) => (
                  <Meter key={rating.id} label={rating.label} value={rating.value} max={100} display={String(rating.value)} hint={rating.basis} status={rating.value < 35 ? 'warn' : 'neutral'} />
                ))}
              </div>
            </div>
          </section>

          {/* --------------------------- Caratteristiche -------------------------- */}
          <section className="col-span-12 md:col-span-6 xl:col-span-4">
            <SectionLabel>Aspetto e schema</SectionLabel>
            <Thumb subject={{ kind: 'mech', loadout }} alt={`${loadout.callsign} di tre quarti`} className="mt-2 h-[300px] w-full" />
            <Elevation loadout={loadout} resolved={resolved} stats={stats} titan={layout.mechClass === 'titan'} />

            <SectionLabel>Caratteristiche tecniche</SectionLabel>
            <dl className="spec-list mt-2">
              <Spec label="Massa in ordine di marcia" value={formatTons(stats.totalWeight)} />
              <Spec label="Portata delle gambe" value={`${formatTons(stats.maxLoad)} (${Math.round(stats.loadRatio * 100)}% usato)`} />
              <Spec label="Altezza" value={formatLength(stats.height)} />
              <Spec label="Scafo" value={`${resolved.chassis?.name ?? '—'}, ${HEAD[resolved.chassis?.silhouette.head ?? 'visor']}`} />
              <Spec label="Locomozione" value={`${resolved.legs?.name ?? '—'}, ${LEG_TYPE[resolved.legs?.legType ?? 'biped']}`} />
              <Spec label="Braccia" value={resolved.arms?.name ?? 'nessuna'} />
              <Spec label="Reattore" value={`${resolved.reactor?.name ?? '—'}, ${formatDecimal(stats.powerOutput)} MW`} />
              <Spec label="Elettronica" value={resolved.electronics?.name ?? 'nessuna'} />
              <Spec label="Assorbimento" value={`${formatDecimal(stats.powerDraw)} MW (${stats.powerDeficit ? 'deficit' : 'riserva'} ${formatDecimal(Math.abs(stats.powerBalance))})`} />
              <Spec label="Corazza totale" value={`${formatNumber(stats.totalArmor)} punti`} />
              <Spec label="Baricentro" value={`X ${formatLength(stats.com[0])} · Y ${formatLength(stats.com[1])} · Z ${formatLength(stats.com[2])}`} />
              <Spec label="Angolo di ribaltamento" value={`${Math.round(stats.tipAngle)}°`} />
            </dl>

            <div className="mt-6">
              <SectionLabel>Armamento</SectionLabel>
              <ul className="mt-2 divide-y divide-line">
                {MOUNTS.filter((mount) => available[mount]).map((mount) => {
                  const weapon = resolved.weapons[mount]
                  return (
                    <li key={mount} className="flex items-center justify-between gap-3 py-2">
                      <Thumb subject={weapon ? { kind: 'part', partId: weapon.id } : null} alt={weapon?.name ?? MOUNT_LABEL[mount]} className="h-[48px] w-[64px] shrink-0" />
                      <span className="flex-1 text-label text-fg-3">{MOUNT_LABEL[mount]}</span>
                      {weapon ? (
                        <span className="min-w-0 text-right">
                          <span className="block truncate text-label text-fg">{weapon.name}</span>
                          <span className="num block text-meta text-fg-3">
                            {WEAPON_CLASS[weapon.weaponClass]} · {formatNumber(weapon.damage)} × {formatDecimal(weapon.rateOfFire, 2)}/s · {formatLength(weapon.range)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-label text-crit">vuoto</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          {/* ------------------------------ Costruzione ---------------------------- */}
          <section className="col-span-12 md:col-span-6 xl:col-span-4">
            <SectionLabel right={`${formatCredits(billValue(plan.bill))} di materiali`}>Distinta materiali</SectionLabel>
            <ul className="mt-2 divide-y divide-line">
              {MATERIAL_IDS.map((id) => (
                <li key={id} className="flex items-center gap-3 py-2">
                  <Thumb subject={{ kind: 'material', material: id }} alt={MATERIALS[id].name} className="h-[42px] w-[56px] shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-label text-fg">{MATERIALS[id].name}</span>
                    <span className="block truncate text-meta text-fg-3">{MATERIALS[id].description}</span>
                  </span>
                  <span className="num shrink-0 text-label text-fg">{formatMaterial(id, plan.bill[id])}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <SectionLabel right={`${formatCredits(cost)} di moduli`}>Moduli</SectionLabel>
              <table className="dossier-table mt-2 w-full">
                <thead>
                  <tr>
                    <th>Modulo</th>
                    <th className="text-right">Acciaio</th>
                    <th className="text-right">Ore</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.parts.map(({ part, bill, hours }) => (
                    <tr key={`${part.category}-${part.id}-${hours}`}>
                      <td>
                        <span className="flex items-center gap-2">
                          <Thumb subject={{ kind: 'part', partId: part.id }} alt={part.name} className="h-[30px] w-[40px] shrink-0" />
                          <span className="min-w-0">
                            <span className="block truncate text-fg">{part.name}</span>
                            <span className="block text-fg-3">
                              {part.manufacturer} · T{part.tier}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="num text-right">{formatMaterial('steel', bill.steel)}</td>
                      <td className="num text-right">{hours}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6">
              <SectionLabel right={`${formatNumber(plan.hours)} h · ${days} ${days === 1 ? 'giorno' : 'giorni'}`}>Fasi di costruzione</SectionLabel>
              <ol className="mt-2 space-y-3">
                {plan.stages.map((stage, index) => (
                  <li key={stage.id} className="grid grid-cols-[24px_1fr_auto] gap-x-2">
                    <span className="num text-label text-fg-3">{index + 1}</span>
                    <span>
                      <span className="block text-label text-fg">{stage.title}</span>
                      <span className="block text-label text-fg-3">{stage.description}</span>
                    </span>
                    <span className="num text-label text-fg-2">{stage.hours} h</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-label text-fg-3">Giorni calcolati per una squadra di otto tecnici su due turni.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

/**
 * Elettronica di bordo: il modulo dei sensori con i suoi sottosistemi, e dove
 * stanno le schede nel resto del mech (ogni modulo ha la sua elettronica di
 * controllo: azionamenti delle gambe, regolazione del reattore, punteria).
 */
function Avionics({ loadout, resolved }: { loadout: Loadout; resolved: ResolvedLoadout }) {
  const unit = resolved.electronics
  const spread = useMemo(() => {
    const parts = [resolved.chassis, resolved.legs, resolved.arms, resolved.reactor, resolved.electronics, ...Object.values(resolved.weapons)].filter(
      (part): part is NonNullable<typeof part> => Boolean(part)
    )
    return parts.map((part) => ({ part, boards: billOf(part).electronics }))
  }, [resolved])
  const total = spread.reduce((sum, entry) => sum + entry.boards, 0)
  return (
    <div className="mt-6">
      <SectionLabel right={unit ? `${formatNumber(Math.round(Math.abs(unit.power) * 1000))} MW` : undefined}>Elettronica di bordo</SectionLabel>
      {unit ? (
        <>
          <div className="mt-2 flex items-center gap-3">
            <Thumb subject={{ kind: 'part', partId: unit.id }} alt={unit.name} className="h-[66px] w-[88px] shrink-0" />
            <div className="min-w-0">
              <p className="text-label text-fg">{unit.name}</p>
              <p className="text-meta text-fg-3">
                {unit.manufacturer} · T{unit.tier} · {formatTons(unit.weight)}
              </p>
              <p className="mt-1 text-meta text-fg-2">{unit.description}</p>
            </div>
          </div>
          <dl className="spec-list mt-2">
            <Spec label="Radar" value={`${formatNumber(unit.sensorRange)} m, anche dietro i palazzi`} />
            <Spec label="Telemetro laser" value={`errore ±${formatDecimal(unit.rangingError * 100, 1)}%`} />
            <Spec label="Stabilizzazione delle armi" value={`${Math.round(unit.stabilization * 100)}% della dispersione in marcia`} />
            <Spec label="Guerra elettronica" value={unit.ecm > 0 ? `mira ostile ${Math.round(unit.ecm * 90)}% più imprecisa` : 'assente'} />
            <Spec label="Collegamento dati" value={`${unit.datalink} ${unit.datalink === 1 ? 'canale' : 'canali'}`} />
            <Spec label="Cablaggio" value={`${formatDecimal(unit.wiring, 1)} km`} />
          </dl>
        </>
      ) : (
        <p className="mt-2 text-label text-crit">Nessun modulo: radar a 90 m, telemetro a vista (±15%), nessuna stabilizzazione</p>
      )}
      <p className="label mt-4">Schede elettroniche nel mech: {formatNumber(total)}</p>
      <ul className="mt-2 space-y-1">
        {spread.map(({ part, boards }) => (
          <li key={`${part.category}-${part.id}`} className="grid grid-cols-[1fr_96px_32px] items-center gap-2 text-meta">
            <span className="truncate text-fg-2">{part.name}</span>
            <span className="meter-track">
              <span className="meter-fill block" data-status={part.category === 'electronics' ? 'accent' : 'neutral'} style={{ transform: `scaleX(${boards / Math.max(1, ...spread.map((entry) => entry.boards))})` }} />
            </span>
            <span className="num text-right text-fg-3">{formatNumber(boards)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-meta text-fg-3">
        Oltre ai sensori, ogni modulo ha la sua elettronica di controllo: azionamenti delle gambe, regolazione del reattore, punteria delle armi a energia.
      </p>
    </div>
  )
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2">
      <dt className="text-label text-fg-3">{label}</dt>
      <dd className="num text-right text-label text-fg">{value}</dd>
    </div>
  )
}

/**
 * Prospetto frontale quotato: sagoma dello scafo, gambe fino all'appoggio,
 * altezza totale, quota dell'anca e larghezza d'appoggio.
 */
function Elevation({ loadout, resolved, stats, titan }: { loadout: Loadout; resolved: ResolvedLoadout; stats: BuildStats; titan: boolean }) {
  const scale = MECH_CLASS_SCALE[titan ? 'titan' : 'standard']
  const [hullW, hullH] = resolved.chassis?.silhouette.torso ?? [1.8, 1.6, 1.1]
  const hip = (resolved.legs?.hipHeight ?? 2.2) * scale
  const support = (resolved.legs?.supportWidth ?? 2) * scale
  const width = hullW * scale
  const height = stats.height
  const view = { w: 320, h: 280 }
  const k = (view.h - 50) / Math.max(height, 1)
  const cx = view.w / 2
  const ground = view.h - 36
  const y = (metres: number) => ground - metres * k
  const x = (metres: number) => cx + metres * k
  const hullBottom = hip + 0.2 * scale
  const hullTop = hullBottom + hullH * scale

  return (
    <svg viewBox={`0 0 ${view.w} ${view.h}`} className="mb-6 mt-2 w-full" role="img" aria-label={`Prospetto quotato di ${loadout.callsign}`}>
      <g className="elev-grid">
        {Array.from({ length: Math.ceil(height) + 1 }, (_, m) => (
          <line key={m} x1={24} x2={view.w - 8} y1={y(m)} y2={y(m)} />
        ))}
      </g>
      <line className="elev-ground" x1={8} x2={view.w - 8} y1={ground} y2={ground} />
      {/* Gambe */}
      {[-1, 1].map((side) => (
        <polyline key={side} className="elev-shape" points={`${x((side * width) / 3)},${y(hip)} ${x((side * support) / 2.4)},${y(hip * 0.45)} ${x((side * support) / 2)},${y(0)}`} />
      ))}
      {/* Scafo e armi dorsali */}
      <rect className="elev-shape" x={x(-width / 2)} y={y(hullTop)} width={width * k} height={(hullTop - hullBottom) * k} rx={4} />
      <rect className="elev-shape" x={x(-width * 0.38)} y={y(height)} width={width * 0.76 * k} height={(height - hullTop) * k} rx={2} />
      {/* Quote */}
      <g className="elev-dim">
        <line x1={x(width / 2) + 26} x2={x(width / 2) + 26} y1={y(0)} y2={y(height)} />
        <text x={x(width / 2) + 30} y={y(height / 2)}>{formatLength(height)}</text>
        <line x1={x(-width / 2) - 22} x2={x(-width / 2) - 22} y1={y(0)} y2={y(hip)} />
        <text x={x(-width / 2) - 26} y={y(hip / 2)} textAnchor="end">anca {formatLength(hip)}</text>
        <line x1={x(-support / 2)} x2={x(support / 2)} y1={ground + 12} y2={ground + 12} />
        <text x={cx} y={ground + 22} textAnchor="middle">appoggio {formatLength(support)}</text>
      </g>
    </svg>
  )
}
