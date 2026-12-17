import { useEffect, useRef, useState } from 'react'
import { playerIntegrity } from '@/field/damage'
import { destruction } from '@/field/destruction'
import { WAVES, missionOf } from '@/field/missions'
import { MAP_HALF } from '@/field/fieldMap'
import { DEPOT_USES, DROP_SECONDS, ZONE_LABEL, detected, field, fieldLayout, useFieldStore, type WeaponState, type Zone } from '@/field/fieldState'
import { formatDecimal } from '@/lib/format'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'

/* ============================================================================
 * Plancia di comando
 * Tutto ciò che il pilota legge in missione: bussola con i rilevamenti,
 * vento, mirino con il telemetro, integrità per zona, armi con munizioni e
 * guasti, minimappa e messaggi di bordo. Si aggiorna dieci volte al secondo
 * leggendo lo stato della missione, non a ogni fotogramma.
 * ========================================================================== */

const ZONES: Zone[] = ['structure', 'core', 'tank', 'legs', 'arms']
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
const COMPASS_WIDTH = 560
/** Gradi visibili sulla bussola. */
const COMPASS_SPAN = 120
const MINIMAP = 216

/**
 * Rilevamento in gradi, in senso orario come su una bussola, con il nord
 * della mappa lungo +Z. Guardando dall'alto con +Z in su, +X sta a sinistra:
 * per questo l'angolo si prende con −x.
 */
function bearing(dx: number, dz: number): number {
  return ((Math.atan2(-dx, dz) * 180) / Math.PI + 360) % 360
}

function headingDegrees(): number {
  return (((-(field.player.heading + field.look.yaw) * 180) / Math.PI) % 360 + 360) % 360
}

export function FieldHud() {
  const phase = useFieldStore((state) => state.phase)
  const mode = useFieldStore((state) => state.mode)
  const result = useFieldStore((state) => state.result)
  const wave = useFieldStore((state) => state.wave)
  const repairKey = useSettingsStore((state) => keyName(state.bindings.repair))
  const [, setTick] = useState(0)
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    const handle = window.setInterval(() => setTick((value) => value + 1), 100)
    const onLock = () => setLocked(Boolean(document.pointerLockElement))
    document.addEventListener('pointerlockchange', onLock)
    return () => {
      window.clearInterval(handle)
      document.removeEventListener('pointerlockchange', onLock)
    }
  }, [])

  if (phase === 'idle') return null
  const integrity = playerIntegrity()
  const heading = headingDegrees()
  const player = field.player

  return (
    <div className="field-hud pointer-events-none absolute inset-0 z-20 select-none">
      <VisorFrame />
      <Compass heading={heading} />

      {phase === 'combat' || phase === 'ejecting' ? <Reticle /> : null}

      {/* Obiettivi e messaggi */}
      <div className="absolute left-4 top-[116px] w-[300px] space-y-2">
        <div className="hud-panel">
          <p className="hud-label">{missionOf(mode).label}</p>
          <p className="num text-label text-fg">
            {mode === 'range'
              ? `Bersagli ${field.targets.filter((target) => target.alive).length} / ${field.targets.length}`
              : mode === 'raid'
                ? `Da demolire ${standing().length} / ${field.objectives.length}`
                : `${mode === 'waves' ? `Ondata ${wave + 1} / ${WAVES.length} · ` : ''}Ostili ${field.enemies.filter((enemy) => enemy.alive).length} / ${field.enemies.length}`}
            <span className="text-fg-3"> · {formatClock(field.time)}</span>
          </p>
        </div>
        <ul className="space-y-1">
          {field.messages.slice(0, 5).map((message) => (
            <li key={message.id} className={`hud-message ${message.level === 'critical' ? 'text-crit' : message.level === 'warning' ? 'text-warn' : 'text-fg'}`}>
              {message.text}
            </li>
          ))}
        </ul>
      </div>

      {/* Colonna destra: la minimappa e, sotto, il vento. Impilate in flusso, non a coordinate fisse. */}
      <div className="absolute right-4 top-[116px] flex w-[232px] flex-col gap-2">
        <Minimap />
        <Wind heading={heading} />
      </div>

      {/* Integrità: schema del mech con le zone colpite, e i valori. */}
      <div className="hud-panel absolute bottom-4 left-4 w-[330px]">
        <div className="flex items-baseline justify-between">
          <span className="hud-label">Integrità</span>
          <span className={`num text-[28px] leading-8 ${integrity < 0.3 ? 'text-crit' : integrity < 0.55 ? 'text-warn' : 'text-fg'}`}>{Math.round(integrity * 100)}%</span>
        </div>
        <div className="mt-2 grid grid-cols-[136px_1fr] gap-3">
          <MechSchematic />
          <ul className="space-y-1.5 self-center">
            {ZONES.map((zone) => (
              <li key={zone} className="grid grid-cols-[66px_1fr_26px] items-center gap-2">
                <span className="text-meta text-fg-3">{ZONE_LABEL[zone]}</span>
                <span className="meter-track">
                  <span className="meter-fill block" data-status={player.zones[zone] < 0.3 ? 'crit' : player.zones[zone] < 0.6 ? 'warn' : 'neutral'} style={{ transform: `scaleX(${player.zones[zone]})` }} />
                </span>
                <span className="num text-right text-meta text-fg-2">{Math.round(player.zones[zone] * 100)}</span>
              </li>
            ))}
          </ul>
        </div>
        {field.time - player.lastHit.at < 3 ? <p className="hud-alert mt-2 text-label text-crit">Colpito: {player.lastHit.label}</p> : null}
        {player.stalled ? <p className="mt-2 text-label text-warn">Attuatori delle gambe al limite: il mech non può marciare senza cadere</p> : null}
        {player.leak > 0 ? <p className="mt-2 text-label text-crit">Perdita dal serbatoio: −{formatDecimal(player.leak * 100, 2)}% al secondo · {repairKey} per tappare</p> : null}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Readout label="Velocità" value={`${Math.round(player.speed * 3.6)}`} unit="km/h" />
          <Readout label="Massa" value={formatDecimal((player.massKg + player.ammoMass + player.cargoMass) / 1000)} unit="t" />
          <Readout label="Ricambi" value={`${player.plates}·${player.bolts}`} unit="" />
        </div>
      </div>

      <Weapons weapons={player.weapons} />

      {/* Avvisi a centro schermo */}
      {phase === 'drop' ? (
        <div className="hud-banner absolute left-1/2 top-[38%] -translate-x-1/2">
          Sgancio in corso · {Math.max(0, Math.ceil(DROP_SECONDS - field.time))} s
        </div>
      ) : null}
      {phase === 'ejecting' ? <div className="hud-banner hud-banner-crit absolute left-1/2 top-[30%] -translate-x-1/2">Integrità critica · Espulsione</div> : null}
      {phase === 'over' ? (
        <div className="hud-panel absolute left-1/2 top-[28%] w-[420px] -translate-x-1/2 text-center">
          <p className={`text-[22px] font-medium ${result === 'won' ? 'text-fg' : 'text-crit'}`}>
            {result === 'won' ? 'Missione compiuta' : result === 'ejected' ? 'Pilota espulso' : 'Missione interrotta'}
          </p>
          <p className="mt-1 text-label text-fg-2">
            Integrità {Math.round(integrity * 100)}% · {mode === 'range' ? `${field.targets.filter((t) => !t.alive).length} bersagli abbattuti` : `${field.downed + field.enemies.filter((e) => !e.alive).length} ostili fuori combattimento`}
          </p>
          <p className="mt-2 text-label text-fg-3">{result === 'ejected' ? 'La squadra di recupero riporta il mech in officina' : "Fra pochi secondi si torna in hangar"}</p>
        </div>
      ) : null}
      {phase === 'combat' && !locked ? (
        <div className="hud-hint absolute bottom-[42%] left-1/2 -translate-x-1/2">Clic sulla scena per prendere i comandi · Esc per rilasciarli</div>
      ) : null}
      {player.repair > 0 ? <div className="hud-banner absolute left-1/2 top-[60%] -translate-x-1/2">Riparazione {Math.round(player.repair * 100)}%</div> : null}
      {field.resupply.current.depot >= 0 && field.resupply.current.held > 0 ? (
        <div className="hud-banner absolute left-1/2 top-[60%] -translate-x-1/2">Rifornimento {Math.round((field.resupply.current.held / 3) * 100)}%</div>
      ) : null}
    </div>
  )
}

/** Edifici dell'incursione ancora in piedi. */
function standing(): number[] {
  return field.objectives.filter((index) => !destruction.structures[index]?.down)
}

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function Readout({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div>
      <p className="hud-label">{label}</p>
      <p className="num text-label text-fg">
        {value} <span className="text-fg-3">{unit}</span>
      </p>
    </div>
  )
}

function Compass({ heading }: { heading: number }) {
  const ticks: Array<{ x: number; label?: string; major: boolean }> = []
  for (let deg = Math.floor((heading - COMPASS_SPAN / 2) / 5) * 5; deg <= heading + COMPASS_SPAN / 2; deg += 5) {
    const wrapped = ((deg % 360) + 360) % 360
    const x = COMPASS_WIDTH / 2 + ((deg - heading) / COMPASS_SPAN) * COMPASS_WIDTH
    const major = wrapped % 15 === 0
    const label = wrapped % 45 === 0 ? CARDINALS[wrapped / 45] : major ? String(wrapped) : undefined
    ticks.push({ x, label, major })
  }
  const marks: Array<{ x: number; kind: 'depot' | 'enemy' | 'target' }> = []
  const add = (dx: number, dz: number, kind: 'depot' | 'enemy' | 'target') => {
    let delta = bearing(dx, dz) - heading
    delta = ((delta + 540) % 360) - 180
    if (Math.abs(delta) < COMPASS_SPAN / 2) marks.push({ x: COMPASS_WIDTH / 2 + (delta / COMPASS_SPAN) * COMPASS_WIDTH, kind })
  }
  const p = field.player.position
  fieldLayout().depots.forEach((depot) => add(field.centre.x + depot.x - p.x, field.centre.z + depot.z - p.z, 'depot'))
  field.enemies.forEach((enemy) => detected(enemy) && add(enemy.position.x - p.x, enemy.position.z - p.z, 'enemy'))
  for (const index of standing()) {
    const print = fieldLayout().footprints[index]
    add(field.centre.x + print.x - p.x, field.centre.z + print.z - p.z, 'target')
  }
  return (
    <div className="absolute left-1/2 top-[112px] -translate-x-1/2">
      <svg width={COMPASS_WIDTH} height={44} className="hud-compass">
        <rect x={0} y={0} width={COMPASS_WIDTH} height={44} rx={6} className="hud-svg-bg" />
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={tick.x} x2={tick.x} y1={tick.major ? 26 : 32} y2={40} className="hud-svg-line" />
            {tick.label ? (
              <text x={tick.x} y={20} textAnchor="middle" className={tick.label.length <= 2 ? 'hud-svg-text-strong' : 'hud-svg-text'}>
                {tick.label}
              </text>
            ) : null}
          </g>
        ))}
        {marks.map((mark, index) =>
          mark.kind === 'enemy' ? (
            <path key={index} d={`M ${mark.x - 5} 2 L ${mark.x + 5} 2 L ${mark.x} 9 Z`} className="hud-svg-enemy" />
          ) : mark.kind === 'target' ? (
            <path key={index} d={`M ${mark.x} 1 L ${mark.x + 6} 6 L ${mark.x} 11 L ${mark.x - 6} 6 Z`} className="hud-svg-objective" />
          ) : (
            <rect key={index} x={mark.x - 4} y={2} width={8} height={6} className="hud-svg-depot" />
          )
        )}
        <path d={`M ${COMPASS_WIDTH / 2 - 6} 44 L ${COMPASS_WIDTH / 2 + 6} 44 L ${COMPASS_WIDTH / 2} 36 Z`} className="hud-svg-accent" />
      </svg>
      <p className="num mt-1 text-center text-label text-fg">{String(Math.round(heading) % 360).padStart(3, '0')}°</p>
    </div>
  )
}

function Wind({ heading }: { heading: number }) {
  // Direzione verso cui soffia, relativa allo sguardo: una freccia che punta a destra spinge i colpi a destra.
  const towards = bearing(Math.sin(field.wind.direction), Math.cos(field.wind.direction))
  const relative = towards - heading
  const from = (((towards + 180) % 360) + 360) % 360
  return (
    <div className="hud-panel flex items-center gap-3">
      <svg width={40} height={40} viewBox="-20 -20 40 40">
        <circle r={18} className="hud-svg-ring" />
        <g transform={`rotate(${relative})`}>
          <path d="M 0 -14 L 5 -4 L 1.5 -4 L 1.5 12 L -1.5 12 L -1.5 -4 L -5 -4 Z" className="hud-svg-accent" />
        </g>
      </svg>
      <div>
        <p className="hud-label">Vento</p>
        <p className="num text-label text-fg">
          {formatDecimal(field.wind.speed)} m/s <span className="text-fg-3">da {String(Math.round(from)).padStart(3, '0')}°</span>
        </p>
      </div>
    </div>
  )
}

/**
 * Mirino fisso al centro: croce aperta e una scala di tacche sotto, ognuna
 * pari a 5 milliradianti, per correggere a occhio caduta e deriva. Il
 * telemetro dice la distanza del punto inquadrato.
 */
function Reticle() {
  const range = field.player.rangeReading
  return (
    // La croce sta a 50 px dal bordo alto dell'SVG: è lei, non il riquadro, che va al centro dello schermo.
    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[50px]">
      <svg width={120} height={140} viewBox="-60 -50 120 140" className="hud-reticle">
        <line x1={-26} x2={-8} y1={0} y2={0} />
        <line x1={8} x2={26} y1={0} y2={0} />
        <line x1={0} x2={0} y1={-26} y2={-8} />
        <circle r={1.6} className="hud-reticle-dot" />
        {[1, 2, 3, 4, 5, 6].map((k) => (
          <line key={k} x1={k % 2 === 0 ? -7 : -4} x2={k % 2 === 0 ? 7 : 4} y1={8 + k * 9} y2={8 + k * 9} />
        ))}
      </svg>
      <p className="num absolute left-[96px] top-[42px] whitespace-nowrap text-label text-fg">{range > 0 ? `${Math.round(range)} m` : '— m'}</p>
    </div>
  )
}

function weaponStatus(state: WeaponState): { text: string; level: 'ok' | 'warn' | 'crit' } {
  if (state.ejected) return { text: 'sganciata', level: 'crit' }
  if (state.melted) return { text: 'fusa', level: 'crit' }
  if (state.health <= 0) return { text: 'distrutta', level: 'crit' }
  if (state.heat >= 1) return { text: 'surriscaldata', level: 'crit' }
  if (state.jammedUntil > field.time) return { text: 'inceppata', level: 'warn' }
  if (state.ammo <= 0) return { text: 'scarica', level: 'warn' }
  if (state.heat >= 0.75) return { text: 'calda', level: 'warn' }
  return { text: state.health < 0.35 ? 'danneggiata' : 'pronta', level: state.health < 0.35 ? 'warn' : 'ok' }
}

function Weapons({ weapons }: { weapons: WeaponState[] }) {
  const { fireAll, eject, repair } = useSettingsStore((state) => state.bindings)
  return (
    <div className="hud-panel absolute bottom-4 right-4 w-[340px]">
      <div className="flex items-baseline justify-between">
        <span className="hud-label">Armi</span>
        <span className="num text-meta text-fg-3">{field.selection === 'all' ? 'tutte · 0' : 'selezione · 1–4'}</span>
      </div>
      {weapons.length === 0 ? <p className="mt-2 text-label text-crit">Nessuna arma montata</p> : null}
      <ul className="mt-2 space-y-2">
        {weapons.map((state, index) => {
          const status = weaponStatus(state)
          const selected = field.selection === 'all' || field.selection === state.mount
          const gone = state.ejected || state.melted
          return (
            <li key={state.mount} className={`hud-weapon ${selected ? 'hud-weapon-selected' : ''} ${gone ? 'opacity-50' : ''}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-label text-fg">
                  <span className="num text-fg-3">{index + 1} </span>
                  {state.weapon.name}
                </span>
                <span className={`text-meta ${status.level === 'crit' ? 'text-crit' : status.level === 'warn' ? 'text-warn' : 'text-fg-3'}`}>{status.text}</span>
              </div>
              <div className="mt-1 grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <span className="meter-track" title="Salute">
                  <span className="meter-fill block" data-status={state.health < 0.35 ? 'crit' : 'neutral'} style={{ transform: `scaleX(${state.health})` }} />
                </span>
                <span className="meter-track" title="Calore">
                  <span className="meter-fill block" data-status={state.heat >= 1 ? 'crit' : state.heat >= 0.75 ? 'warn' : 'heat'} style={{ transform: `scaleX(${Math.min(1, state.heat)})` }} />
                </span>
                <span className="num text-meta text-fg-2">{gone ? '—' : Number.isFinite(state.ammo) ? `${state.ammo} / ${state.capacity}` : 'lama'}</span>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-meta text-fg-3">Salute · calore · colpi. Clic fuoco · {keyName(fireAll)} tutte · {keyName(eject)} sgancia l'arma selezionata · {keyName(repair)} ripara</p>
    </div>
  )
}

/** Cornice della visiera: angoli del vetro e linee di riferimento, nel colore dell'ologramma. */
function VisorFrame() {
  return (
    <svg className="hud-visor absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
      <path d="M2 14 V6 H10 M90 6 H98 V14 M98 86 V94 H90 M10 94 H2 V86" vectorEffect="non-scaling-stroke" />
      <path d="M44 50 H46 M54 50 H56" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Colore della zona sullo schema: integra, danneggiata, grave, persa; bianca appena colpita. */
function zoneClass(health: number, hitAt: number | undefined): string {
  if (hitAt !== undefined && field.time - hitAt < 0.6) return 'schematic-hit'
  if (health <= 0) return 'schematic-lost'
  if (health < 0.3) return 'schematic-crit'
  if (health < 0.6) return 'schematic-warn'
  return 'schematic-ok'
}

/**
 * Il mech visto da dietro, come lo vede il pilota: scafo, reattore, serbatoio,
 * gambe, braccia e le armi sui loro attacchi. Ogni parte prende il colore
 * della sua salute e lampeggia quando viene colpita.
 */
function MechSchematic() {
  const { zones, hitAt, weapons } = field.player
  const weapon = (mount: WeaponState['mount']) => weapons.find((state) => state.mount === mount)
  const weaponClass = (mount: WeaponState['mount']) => {
    const state = weapon(mount)
    if (!state) return 'schematic-empty'
    if (state.ejected) return 'schematic-gone'
    if (state.melted) return 'schematic-lost'
    if (state.heat >= 1) return 'schematic-hot'
    return zoneClass(state.health, hitAt[mount])
  }
  return (
    <svg viewBox="0 0 136 150" className="mech-schematic h-[150px] w-[136px]" role="img" aria-label="Schema dei danni del mech">
      {/* Armi dorsali */}
      <rect x={28} y={6} width={22} height={14} rx={2} className={weaponClass('leftShoulder')} />
      <rect x={86} y={6} width={22} height={14} rx={2} className={weaponClass('rightShoulder')} />
      {/* Scafo e cabina */}
      <path d="M40 22 H96 L104 36 V62 L94 74 H42 L32 62 V36 Z" className={zoneClass(zones.structure, hitAt.structure)} />
      <path d="M58 24 H78 L82 32 H54 Z" className="schematic-detail" />
      {/* Reattore e serbatoio */}
      <circle cx={68} cy={46} r={9} className={zoneClass(zones.core, hitAt.core)} />
      <rect x={56} y={60} width={24} height={9} rx={2} className={zoneClass(zones.tank, hitAt.tank)} />
      {/* Braccia con le armi a mano */}
      <path d="M30 34 L18 40 L14 70 L22 72 L28 46 Z" className={zoneClass(zones.arms, hitAt.arms)} />
      <path d="M106 34 L118 40 L122 70 L114 72 L108 46 Z" className={zoneClass(zones.arms, hitAt.arms)} />
      <rect x={8} y={72} width={16} height={20} rx={2} className={weaponClass('leftHand')} />
      <rect x={112} y={72} width={16} height={20} rx={2} className={weaponClass('rightHand')} />
      {/* Gambe digitigrade */}
      <path d="M48 76 L40 104 L48 120 L40 142 H56 L58 120 L56 100 L60 76 Z" className={zoneClass(zones.legs, hitAt.legs)} />
      <path d="M88 76 L96 104 L88 120 L96 142 H80 L78 120 L80 100 L76 76 Z" className={zoneClass(zones.legs, hitAt.legs)} />
    </svg>
  )
}

/** Minimappa: edifici, depositi, bersagli noti, ostili avvistati e il mech con il suo sguardo. */
function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const scale = MINIMAP / (MAP_HALF * 2)
    // Vista dall'alto con +Z in su: +X cade a sinistra.
    const toX = (x: number) => (MAP_HALF - (x - field.centre.x)) * scale
    const toY = (z: number) => (MAP_HALF - (z - field.centre.z)) * scale
    ctx.clearRect(0, 0, MINIMAP, MINIMAP)
    ctx.fillStyle = 'rgba(25,25,27,0.85)'
    ctx.fillRect(0, 0, MINIMAP, MINIMAP)
    fieldLayout().footprints.forEach((print, index) => {
      if (destruction.structures[index]?.down) return
      ctx.fillStyle = field.objectives.includes(index) ? '#ff8a3d' : 'rgba(160,160,166,0.45)'
      ctx.fillRect(toX(field.centre.x + print.x + print.w / 2), toY(field.centre.z + print.z + print.d / 2), Math.max(1, print.w * scale), Math.max(1, print.d * scale))
    })
    fieldLayout().depots.forEach((depot, index) => {
      ctx.fillStyle = field.depotUses[index] > 0 ? '#e3a81c' : 'rgba(227,168,28,0.3)'
      ctx.fillRect(toX(field.centre.x + depot.x) - 4, toY(field.centre.z + depot.z) - 4, 8, 8)
    })
    ctx.fillStyle = '#ededed'
    for (const target of field.targets) if (target.alive) ctx.fillRect(toX(target.position.x) - 1.5, toY(target.position.z) - 1.5, 3, 3)
    ctx.fillStyle = '#e5484d'
    for (const enemy of field.enemies) {
      if (!detected(enemy)) continue
      ctx.beginPath()
      ctx.arc(toX(enemy.position.x), toY(enemy.position.z), 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
    // Il mech, il raggio del radar e il cono dello sguardo.
    const px = toX(field.player.position.x)
    const py = toY(field.player.position.z)
    ctx.strokeStyle = 'rgba(227,168,28,0.35)'
    ctx.setLineDash([3, 4])
    ctx.beginPath()
    ctx.arc(px, py, field.player.sensors.range * scale, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    const look = field.player.heading + field.look.yaw
    // Lo sguardo (sin, cos) nel mondo diventa (−sin, −cos) sulla tela.
    const angle = Math.atan2(-Math.cos(look), -Math.sin(look))
    ctx.fillStyle = 'rgba(237,237,237,0.12)'
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.arc(px, py, 34, angle - 0.6, angle + 0.6)
    ctx.closePath()
    ctx.fill()
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(-field.player.heading)
    ctx.fillStyle = '#ededed'
    ctx.beginPath()
    ctx.moveTo(0, -6)
    ctx.lineTo(4.5, 5)
    ctx.lineTo(-4.5, 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  })
  return (
    <div className="hud-panel p-2">
      <canvas ref={canvas} width={MINIMAP} height={MINIMAP} className="block" aria-label="Minimappa" />
      <p className="mt-1 flex justify-between text-meta text-fg-3">
        <span>Depositi: {field.depotUses.map((uses) => `${uses}/${DEPOT_USES}`).join(' · ')}</span>
        <span>Radar {Math.round(field.player.sensors.range)} m</span>
      </p>
    </div>
  )
}
