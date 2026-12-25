import { DRONES } from '@/data/crew'
import { shipCharge } from '@/field/support'
import { useEffect, useRef, useState } from 'react'
import { playerIntegrity } from '@/field/damage'
import { destruction } from '@/field/destruction'
import { WAVES, missionOf } from '@/field/missions'
import { DEPOT_USES, DROP_SECONDS, ZONE_LABEL, detected, field, fieldLayout, isLoss, useFieldStore, type WeaponState } from '@/field/fieldState'
import { SCHEMATIC, ZONES, bearer, drawMap, partCondition, weaponStatus } from '@/field/instruments'
import { formatClock, formatDecimal, formatNumber } from '@/lib/format'
import { formatLength, worldKmh } from '@/lib/scale'
import { VEHICLES, fleet } from '@/field/fleet'
import { chosenWeapons } from '@/field/visor'
import { matePositions } from '@/net/mates'
import { inSquad } from '@/net/role'
import { watched, watching } from '@/field/spectator'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'
import { PilotBag, PilotPanel, PilotPrompts, PilotWeapon, RivalBar } from './PilotHud'
import { ChutePanel, GunMark, RidePanel } from './RideHud'
import { KeysCard } from './KeysCard'
import { Visor } from './Visor'

/* ============================================================================
 * Plancia di comando
 * Tutto ciò che il pilota legge in missione: bussola con i rilevamenti,
 * vento, mirino con il telemetro, integrità per zona, armi con munizioni e
 * guasti, minimappa e messaggi di bordo. Si aggiorna dieci volte al secondo
 * leggendo lo stato della missione, non a ogni fotogramma.
 * ========================================================================== */

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
const COMPASS_WIDTH = 560
/** Gradi visibili sulla bussola. */
const COMPASS_SPAN = 120
const MINIMAP = 216
/** Secondi a piedi con il mech fuori uso prima che la plancia proponga la ritirata. */
const RETREAT_HINT = 20

/**
 * Rilevamento in gradi, in senso orario come su una bussola, con il nord
 * della mappa lungo +Z. Guardando dall'alto con +Z in su, +X sta a sinistra:
 * per questo l'angolo si prende con −x.
 */
function bearing(dx: number, dz: number): number {
  return ((Math.atan2(-dx, dz) * 180) / Math.PI + 360) % 360
}

function headingDegrees(): number {
  return (((-(bearer().heading + field.look.yaw) * 180) / Math.PI) % 360 + 360) % 360
}

export function FieldHud() {
  const phase = useFieldStore((state) => state.phase)
  const mode = useFieldStore((state) => state.mode)
  const result = useFieldStore((state) => state.result)
  const wave = useFieldStore((state) => state.wave)
  const repairKey = useSettingsStore((state) => keyName(state.bindings.repair))
  const bindings = useSettingsStore((state) => state.bindings)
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
  // In cabina gli strumenti stanno sui braccioli: sul vetro restano mirino, bussola e avvisi brevi.
  const inside = field.cabin.active
  // Espulso, il pilota non ha più la plancia: restano la bussola, i messaggi e ciò che gli succede.
  const ejected = field.eject.active
  // A piedi: niente strumenti del mech, ma quelli del pilota.
  const onFoot = phase === 'combat' && field.foot.active
  const ride = onFoot ? fleet.ride : null
  // In squadra chi è fuori combattimento aspetta l'esito degli altri.
  const waiting = inSquad() && field.outcome === null && !field.abandoned
  const followed = watching() && waiting ? watched() : null

  return (
    <div className="field-hud pointer-events-none absolute inset-0 z-20 select-none" data-inside={inside}>
      {inside ? null : <VisorFrame />}
      {/* La visiera si accende quando il mech prende vita, a cavi sganciati. */}
      <div key={phase === 'drop' ? 'attesa' : 'acceso'} className={phase === 'drop' ? undefined : 'visor-boot'}>
      {/* Bussola e mappa parlano del proprio mech: guardando un compagno trarrebbero in inganno. */}
      {followed ? null : <Compass heading={heading} />}

      {phase === 'combat' ? <Reticle heading={heading} /> : null}
      {phase === 'combat' ? <MarkedEnemy /> : null}
      {phase === 'combat' ? <Visor /> : null}
      {(phase === 'combat' && !field.foot.bagOpen && !fleet.boarding) || phase === 'drop' ? <KeysCard /> : null}

      {/* Obiettivi e messaggi */}
      <div className="hud-objective absolute left-4 top-[116px] w-[300px] space-y-2">
        <div className={inside ? 'hud-message' : 'hud-panel'}>
          {inside ? null : <p className="hud-label">{missionOf(mode).label}</p>}
          <p className="num text-label text-fg">
            {mode === 'range'
              ? `Bersagli ${field.targets.filter((target) => target.alive).length} / ${field.targets.length}`
              : mode === 'raid'
                ? `Da demolire ${standing().length} / ${field.objectives.length}`
                : `${mode === 'waves' ? `Ondata ${wave + 1} / ${WAVES.length} · ` : ''}Ostili ${field.enemies.filter((enemy) => enemy.alive).length} / ${field.enemies.length}`}
            {inside ? null : <span className="text-fg-3"> · {formatClock(field.time)}</span>}
          </p>
        </div>
        {inside && field.time - player.lastHit.at < 3 ? <p className="hud-message hud-alert text-crit">Colpito: {player.lastHit.label}</p> : null}
        {inside && player.stalled ? <p className="hud-message text-warn">Attuatori delle gambe al limite: il mech non può marciare senza cadere</p> : null}
        {inside && player.leak > 0 ? <p className="hud-message text-crit">Perdita dal serbatoio · {repairKey} per tappare</p> : null}
        {/* In una finestra bassa sotto i messaggi c'è il riquadro dei tasti: restano i due più recenti. */}
        <ul className="space-y-1 [@media(max-height:900px)]:[&>*:nth-child(n+3)]:hidden">
          {field.messages.slice(0, inside ? 3 : 5).map((message) => (
            <li key={message.id} className={`hud-message ${message.level === 'critical' ? 'text-crit' : message.level === 'warning' ? 'text-warn' : 'text-fg'}`}>
              {message.text}
            </li>
          ))}
        </ul>
      </div>

      {/* Colonna destra: la minimappa e, sotto, il vento. Impilate in flusso, non a coordinate fisse. */}
      <div className="hud-side absolute right-4 top-[116px] flex w-[232px] flex-col gap-2">
        {inside || ejected || followed ? null : <Minimap />}
        {ejected || inside ? null : <Wind heading={heading} />}
        {ejected || phase !== 'combat' ? null : <Escort brief={inside} />}
      </div>

      {/* Integrità: schema del mech con le zone colpite, e i valori. */}
      {onFoot ? <PilotPanel /> : null}
      {onFoot && !ride ? <PilotWeapon /> : null}
      {ride ? <RidePanel v={ride} /> : null}
      {ride ? <GunMark /> : null}
      {field.eject.active && field.eject.flight ? <ChutePanel flight={field.eject.flight} /> : null}
      {onFoot ? <PilotPrompts /> : null}
      {onFoot ? <PilotBag /> : null}
      {phase === 'combat' ? <RivalBar /> : null}
      {inside || ejected || onFoot ? null : <div className="hud-panel absolute bottom-4 left-4 w-[330px]">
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
          <Readout label="Velocità" value={`${worldKmh(player.speed)}`} unit="km/h" />
          <Readout label="Massa" value={formatDecimal((player.massKg + player.ammoMass + player.cargoMass) / 1000)} unit="t" />
          <Readout label="Ricambi" value={`${player.plates}·${player.bolts}`} unit="" />
        </div>
      </div>}

      {inside || ejected || onFoot ? null : <Weapons weapons={player.weapons} />}
      {phase === 'combat' && !ejected && !onFoot && !field.autopilot ? <WeaponStrip weapons={player.weapons} /> : null}

      {/* Avvisi a centro schermo */}
      {phase === 'drop' ? (
        <div className="hud-banner absolute left-1/2 top-[38%] -translate-x-1/2">
          Sgancio in corso · {Math.max(0, Math.ceil(DROP_SECONDS - field.time))} s
        </div>
      ) : null}
      {phase === 'ejecting' ? (
        <div className={`hud-banner absolute left-1/2 top-[22%] -translate-x-1/2 ${field.eject.stage === 'rocket' ? 'hud-banner-crit' : ''}`}>
          {field.eject.stage === 'rocket' ? 'Integrità critica · Espulsione' : field.eject.stage === 'chute' ? 'Paracadute aperto · elicottero di recupero in arrivo' : field.eject.stage === 'winch' ? 'Verricello agganciato' : 'A bordo: rientro in hangar'}
        </div>
      ) : null}
      {phase === 'over' && followed ? (
        <div className="hud-panel absolute bottom-6 left-1/2 w-[340px] -translate-x-1/2 text-center">
          <p className="truncate text-label text-fg">Segui {followed.name}</p>
          <span className="meter-track mt-1.5 block">
            <span className="meter-fill block" data-status={followed.integrity < 0.35 ? 'crit' : 'neutral'} style={{ transform: `scaleX(${followed.integrity})` }} />
          </span>
          <p className="mt-1.5 text-meta text-fg-3">Sei fuori combattimento · ← → o clic per cambiare compagno</p>
        </div>
      ) : phase === 'over' ? (
        <div className="hud-panel absolute left-1/2 top-[28%] w-[420px] -translate-x-1/2 text-center">
          <p className={`text-[22px] font-medium ${result === 'won' ? 'text-fg' : 'text-crit'}`}>
            {result === 'won' ? 'Missione compiuta' : result === 'ejected' ? 'Pilota espulso' : result === 'fallen' ? 'Pilota caduto' : result === 'withdrawn' ? 'Ritirata' : waiting || field.outcome === 'lost' ? 'Fuori combattimento' : 'Missione interrotta'}
          </p>
          <p className="mt-1 text-label text-fg-2">
            Integrità {Math.round(integrity * 100)}% · {mode === 'range' ? `${field.targets.filter((t) => !t.alive).length} bersagli abbattuti` : `${field.downed + field.enemies.filter((e) => !e.alive).length} ostili fuori combattimento`}
          </p>
          <p className="mt-2 text-label text-fg-3">{waiting ? 'La squadra continua: si rientra tutti insieme' : result && isLoss(result) ? 'La squadra di recupero riporta il mech in officina' : 'Fra pochi secondi si torna in hangar'}</p>
        </div>
      ) : null}
      {/* Pilota automatico, lancio e pilota a piedi: chi comanda il mech, e come si torna su. */}
      {phase === 'combat' && field.eject.active && field.eject.bailout ? (
        <div className="hud-banner absolute left-1/2 top-[22%] -translate-x-1/2">{field.eject.stage === 'rocket' ? 'Lancio' : 'Paracadute aperto · il mech va da solo'}</div>
      ) : phase === 'combat' && field.foot.active && (field.foot.bagOpen || fleet.boarding) ? null : phase === 'combat' && field.foot.active ? (
        <div className="hud-banner absolute left-1/2 top-[22%] -translate-x-1/2">
          {ride ? `${VEHICLES[ride.kind].label} · ${keyName(bindings.bailout)} ${ride.kind === 'jet' && !ride.body.grounded ? 'per lanciarti' : 'per scendere'}` : `A piedi · ${keyName(bindings.bailout)} accanto a un mech, un'auto, un carro o un caccia per salire`}
          {field.autopilot ? ' · il tuo mech combatte da solo' : ' · il tuo mech è fermo'}
        </div>
      ) : phase === 'combat' && field.autopilot ? (
        <div className="hud-banner absolute left-1/2 top-[22%] -translate-x-1/2">Pilota automatico · {keyName(bindings.autopilot)} per riprendere i comandi</div>
      ) : null}
      {phase === 'combat' && field.strandedSince >= 0 && field.time - field.strandedSince >= RETREAT_HINT ? (
        <div className="hud-banner hud-banner-crit absolute left-1/2 top-[30%] -translate-x-1/2">Mech fuori uso · Esc e scegli Ritirata</div>
      ) : null}
      {phase === 'combat' && !locked && !(onFoot && field.foot.bagOpen) ? (
        <div className="hud-hint absolute bottom-[42%] left-1/2 -translate-x-1/2">Clic sulla scena per prendere i comandi · Esc per la pausa</div>
      ) : null}
      {player.repair > 0 ? <div className="hud-banner absolute left-1/2 top-[60%] -translate-x-1/2">Riparazione {Math.round(player.repair * 100)}%</div> : null}
      {field.resupply.current.held > 0 ? (
        <div className="hud-banner absolute left-1/2 top-[60%] -translate-x-1/2">Rifornimento {Math.round((field.resupply.current.held / 3) * 100)}%</div>
      ) : null}
      </div>
    </div>
  )
}

/** Edifici dell'incursione ancora in piedi. */
function standing(): number[] {
  return field.objectives.filter((index) => !destruction.structures[index]?.down)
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
  const marks: Array<{ x: number; kind: 'depot' | 'enemy' | 'target' | 'mate' }> = []
  const add = (dx: number, dz: number, kind: 'depot' | 'enemy' | 'target' | 'mate') => {
    let delta = bearing(dx, dz) - heading
    delta = ((delta + 540) % 360) - 180
    if (Math.abs(delta) < COMPASS_SPAN / 2) marks.push({ x: COMPASS_WIDTH / 2 + (delta / COMPASS_SPAN) * COMPASS_WIDTH, kind })
  }
  const p = bearer()
  fieldLayout().depots.forEach((depot) => add(field.centre.x + depot.x - p.x, field.centre.z + depot.z - p.z, 'depot'))
  field.enemies.forEach((enemy) => detected(enemy) && add(enemy.position.x - p.x, enemy.position.z - p.z, 'enemy'))
  for (const mate of matePositions()) add(mate.x - p.x, mate.z - p.z, 'mate')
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
          ) : mark.kind === 'mate' ? (
            <circle key={index} cx={mark.x} cy={6} r={4} className="hud-svg-mate" />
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

/** Nave appoggio e drone: quanto manca alla salva, e chi vola dietro la spalla. */
function Escort({ brief }: { brief: boolean }) {
  const strikeKey = useSettingsStore((state) => keyName(state.bindings.strike))
  const charge = shipCharge()
  const { incoming, drone } = field.escort
  const arriving = incoming.length > 0
  // Dalla cabina si vede solo quando serve: salva pronta o in arrivo.
  if (brief && !arriving && charge < 1) return null
  return (
    <div className="hud-panel">
      <div className="flex items-baseline justify-between gap-2">
        <p className="hud-label">Nave appoggio</p>
        <p className={`num text-label ${arriving ? 'text-warn' : charge >= 1 ? 'text-accent' : 'text-fg-3'}`}>{arriving ? `in arrivo ${Math.max(0, incoming[0].at - field.time).toFixed(1)} s` : charge >= 1 ? `pronta · ${strikeKey}` : `${Math.floor(charge * 100)}%`}</p>
      </div>
      <span className="meter-track mt-1.5 block">
        <span className="meter-fill block" data-status={charge >= 1 ? 'accent' : 'neutral'} style={{ transform: `scaleX(${arriving ? 0 : charge})` }} />
      </span>
      {drone ? (
        <p className="mt-2 text-label text-fg">
          Drone {DRONES[drone].name} <span className="text-fg-3">{DRONES[drone].role.toLowerCase()}</span>
        </p>
      ) : null}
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
function Reticle({ heading }: { heading: number }) {
  const range = field.player.rangeReading
  const { strike, incoming, position } = field.player
  const struck = field.time - strike.at < (strike.kill ? 0.7 : 0.25)
  // Nessuna delle armi scelte ci arriva: lo si legge accanto alla distanza.
  const guns = field.foot.active ? [] : chosenWeapons()
  const reach = range <= 0 || guns.length === 0 ? null : guns.every(({ weapon }) => range > weapon.range) ? 'fuori gittata' : guns.every(({ weapon }) => range < (weapon.minRange ?? 0)) ? 'troppo vicino' : null
  return (
    // La croce sta a 50 px dal bordo alto dell'SVG: è lei, non il riquadro, che va al centro dello schermo.
    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[50px]">
      <svg width={120} height={140} viewBox="-60 -50 120 140" className="hud-reticle">
        <line x1={-26} x2={-8} y1={0} y2={0} />
        <line x1={8} x2={26} y1={0} y2={0} />
        <line x1={0} x2={0} y1={-26} y2={-8} />
        <circle r={1.6} className="hud-reticle-dot" />
        {/* Colpo a segno: quattro tacche in diagonale, rosse se l'ostile è fuori combattimento. */}
        {struck ? <path d="M -16 -16 L -9 -9 M 16 -16 L 9 -9 M -16 16 L -9 9 M 16 16 L 9 9" className={strike.kill ? 'hud-strike hud-strike-kill' : 'hud-strike'} /> : null}
        {[1, 2, 3, 4, 5, 6].map((k) => (
          <line key={k} x1={k % 2 === 0 ? -7 : -4} x2={k % 2 === 0 ? 7 : 4} y1={8 + k * 9} y2={8 + k * 9} />
        ))}
      </svg>
      {/* Da dove sparano: un arco attorno al mirino, dalla parte del colpo. */}
      <svg width={320} height={320} viewBox="-160 -160 320 320" className="pointer-events-none absolute left-1/2 top-[50px] -translate-x-1/2 -translate-y-1/2" aria-hidden>
        {incoming
          .filter((hit) => field.time - hit.at < INCOMING_SECONDS)
          .map((hit, index) => (
            <path key={`${hit.at}-${hit.x}-${index}`} d="M -46 -126 A 134 134 0 0 1 46 -126 L 38 -116 A 122 122 0 0 0 -38 -116 Z" className="hud-incoming" opacity={1 - (field.time - hit.at) / INCOMING_SECONDS} transform={`rotate(${bearing(hit.x - position.x, hit.z - position.z) - heading})`} />
          ))}
      </svg>
      <p className="num absolute left-[126px] top-[42px] whitespace-nowrap text-label text-fg">
        {range > 0 ? formatLength(range) : '—'}
        {reach ? <span className="block text-warn">{reach}</span> : null}
      </p>
    </div>
  )
}

/** Secondi per cui resta a schermo la direzione di un colpo preso. */
const INCOMING_SECONDS = 2.2

/** L'ostile inquadrato o appena colpito: chi è, quanto è lontano e quanto gli resta. */
function MarkedEnemy() {
  const { marked, position } = field.player
  const enemy = field.enemies.find((entry) => entry.id === marked.id)
  // Fuori dal mech, o con l'ostile agganciato, nome e integrità stanno già sul riquadro della visiera.
  if (!enemy || field.foot.active || field.player.lock?.id === marked.id || field.time - marked.at > 3) return null
  const integrity = enemy.hp / enemy.maxHp
  const shield = enemy.shield
  return (
    <div className="hud-panel absolute left-1/2 top-[196px] w-[240px] -translate-x-1/2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-label text-fg">{enemy.loadout.callsign}</span>
        <span className="num text-meta text-fg-2">{enemy.alive ? formatLength(enemy.position.distanceTo(position)) : 'fuori combattimento'}</span>
      </div>
      <span className="meter-track mt-1.5 block">
        <span className="meter-fill block" data-status={integrity < 0.35 ? 'crit' : integrity < 0.6 ? 'warn' : 'neutral'} style={{ transform: `scaleX(${enemy.alive ? integrity : 0})` }} />
      </span>
      {shield > 0 && enemy.alive ? <p className="num mt-1 text-meta text-fg-2">Scudo {formatNumber(shield)}: colpiscilo di fianco o da dietro</p> : null}
    </div>
  )
}

/** Le armi in fila sotto il mirino, anche dalla cabina: quella accesa è quella che spara. */
function WeaponStrip({ weapons }: { weapons: WeaponState[] }) {
  if (weapons.length === 0) return null
  const all = field.selection === 'all'
  return (
    <ul className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5" aria-label="Arma scelta">
      <li className="weapon-chip" data-on={all}>
        <span className="num text-meta">0</span>
        <span className="block text-label">Tutte</span>
      </li>
      {weapons.map((state, index) => {
        const status = weaponStatus(state)
        const lost = state.health <= 0 || state.ejected || state.melted
        return (
          <li key={state.mount} className="weapon-chip w-[104px]" data-on={!lost && (all || field.selection === state.mount)} data-lost={lost}>
            <span className="flex items-baseline justify-between text-meta">
              <span className="num">{index + 1}</span>
              <span className={`num ${status.level === 'crit' ? 'text-crit' : status.level === 'warn' ? 'text-warn' : ''}`}>
                {status.level !== 'ok' ? status.text : state.weapon.weaponClass === 'shield' ? Math.round(state.shield) : Number.isFinite(state.ammo) ? `${state.clip} · ${state.ammo - state.clip}` : 'lama'}
              </span>
            </span>
            <span className="block truncate text-label">{state.weapon.name}</span>
          </li>
        )
      })}
    </ul>
  )
}

function Weapons({ weapons }: { weapons: WeaponState[] }) {
  const { eject, smoke } = useSettingsStore((state) => state.bindings)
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
                <span className="num text-meta text-fg-2">{gone ? '—' : state.weapon.weaponClass === 'shield' ? `${Math.round(state.shield)}` : Number.isFinite(state.ammo) ? `${state.clip} · ${state.ammo - state.clip}` : 'lama'}</span>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-2 text-meta text-fg-3">Salute · calore · caricatore · riserva. {keyName(smoke)} fumogeni ({field.player.smokeCharges}) · {keyName(eject)} sgancia l'arma selezionata</p>
    </div>
  )
}

/** Cornice della visiera: angoli del vetro e linee di riferimento, nel colore dell'ologramma. */
function VisorFrame() {
  return (
    <svg className="hud-visor absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
      <path d="M2 14 V6 H10 M90 6 H98 V14 M98 86 V94 H90 M10 94 H2 V86" vectorEffect="non-scaling-stroke" />
      <path d="M42 50 H44 M58 50 H60" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/**
 * Il mech visto da dietro, come lo vede il pilota. Ogni parte prende il colore
 * della sua salute e lampeggia quando viene colpita.
 */
function MechSchematic() {
  return (
    <svg viewBox="0 0 136 150" className="mech-schematic h-[150px] w-[136px]" role="img" aria-label="Schema dei danni del mech">
      {SCHEMATIC.map(({ part, d }) => (
        <path key={part} d={d} className={`schematic-${partCondition(part)}`} />
      ))}
      <path d="M58 24 H78 L82 32 H54 Z" className="schematic-detail" />
    </svg>
  )
}

/** Minimappa: edifici, depositi, bersagli noti, ostili avvistati e il mech con il suo sguardo. */
function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawMap(ctx, MINIMAP)
  })
  return (
    <div className="hud-panel p-2">
      <canvas ref={canvas} width={MINIMAP} height={MINIMAP} className="block" aria-label="Minimappa" />
      <p className="mt-1 flex justify-between text-meta text-fg-3">
        <span>Depositi: {field.depotUses.map((uses) => `${uses}/${DEPOT_USES}`).join(' · ')}</span>
        <span>Radar {formatLength(field.player.sensors.range)}</span>
      </p>
    </div>
  )
}
