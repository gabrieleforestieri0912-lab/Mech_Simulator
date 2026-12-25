import { useEffect, useRef } from 'react'
import { gunMark } from '@/components/3d/field/rideCamera'
import { field } from '@/field/fieldState'
import { chuteWind } from '@/field/bailout'
import { EYE_HEIGHT } from '@/field/ejection'
import { VEHICLES, fleet, gunReady, missileTarget, type Vehicle } from '@/field/fleet'
import { formatDecimal } from '@/lib/format'
import { WORLD_SCALE, formatLength } from '@/lib/scale'
import { landingHurt, touchdown, type ChuteState } from '@/sim/parachute'
import { groundSpeed } from '@/sim/vehicles'
import * as THREE from 'three'

/* ============================================================================
 * Gli strumenti di chi guida un mezzo
 * Velocità, corazza, armi con la loro ricarica e, in volo, quota, motori e
 * avvisi. Il segno tondo dice dove punta davvero l'arma: la torre e il muso
 * arrivano dopo lo sguardo.
 * ========================================================================== */

/** Che cosa sta per andare storto, in una riga. */
function warning(v: Vehicle): { text: string; level: 'warn' | 'crit' } | null {
  const { body } = v
  if (v.kind === 'jet' && !body.grounded) {
    const { at, velocity } = body
    if (velocity.y < -8 && at.y / -velocity.y < 4) return { text: 'Terreno: tira su', level: 'crit' }
    if (body.stalled) return { text: 'Stallo: giù il muso e motori al massimo', level: 'crit' }
    if (velocity.length() < 75 && body.gear < 0.5) return { text: 'Velocità bassa', level: 'warn' }
  }
  if (v.hp < VEHICLES[v.kind].hp * 0.3) return { text: v.kind === 'jet' ? 'Avaria grave: atterra o lanciati' : 'Avaria grave: scendi o raggiungi un deposito', level: 'crit' }
  if (v.kind === 'jet' && body.grounded && body.throttle < 0.5) return { text: 'W per aprire i motori; sopra i 250 km/h alza lo sguardo', level: 'warn' }
  return null
}

function Meter({ share, status }: { share: number; status: 'neutral' | 'warn' | 'crit' | 'heat' }) {
  return (
    <span className="meter-track block">
      <span className="meter-fill block" data-status={status} style={{ transform: `scaleX(${Math.max(0, Math.min(1, share))})` }} />
    </span>
  )
}

export function RidePanel({ v }: { v: Vehicle }) {
  const spec = VEHICLES[v.kind]
  const { body } = v
  const flying = v.kind === 'jet'
  const speed = flying ? body.velocity.length() : Math.abs(groundSpeed(body).ahead)
  const hull = v.hp / spec.hp
  const guns = spec.second ? [spec.main, spec.second] : [spec.main]
  const chosen = fleet.second && spec.second ? 1 : 0
  const alert = warning(v)
  const target = flying && chosen === 1 ? missileTarget(v) : null
  return (
    <>
      {alert ? <div className={`hud-banner absolute left-1/2 top-[30%] -translate-x-1/2 ${alert.level === 'crit' ? 'hud-banner-crit' : ''}`}>{alert.text}</div> : null}
      <div className="hud-panel absolute bottom-4 right-4 w-[340px]">
        <div className="flex items-end justify-between">
          <div>
            <p className="hud-label">{spec.label}</p>
            <p className="num text-[34px] leading-9 text-fg">
              {Math.round(speed * 3.6)} <span className="text-label text-fg-3">km/h</span>
            </p>
          </div>
          {flying ? (
            <div className="text-right">
              <p className="hud-label">Quota</p>
              <p className="num text-[34px] leading-9 text-fg">
                {Math.max(0, Math.round(body.at.y - 2.4))} <span className="text-label text-fg-3">m</span>
              </p>
            </div>
          ) : null}
        </div>
        <div className="mt-2 grid grid-cols-[64px_1fr_44px] items-center gap-x-2 gap-y-1.5 text-meta">
          <span className="text-fg-3">{v.kind === 'tank' ? 'Corazza' : 'Scocca'}</span>
          <Meter share={hull} status={hull < 0.3 ? 'crit' : hull < 0.6 ? 'warn' : 'neutral'} />
          <span className="num text-right text-fg-2">{Math.round(hull * 100)}%</span>
          {flying ? (
            <>
              <span className="text-fg-3">Motori</span>
              <Meter share={body.throttle} status={body.throttle > 0.9 ? 'heat' : 'neutral'} />
              <span className="num text-right text-fg-2">{Math.round(body.throttle * 100)}%</span>
            </>
          ) : null}
        </div>
        {flying ? (
          <p className="num mt-1.5 text-meta text-fg-2">
            {formatDecimal(body.load)} g <span className="text-fg-3">· carrello {body.gear > 0.95 ? 'giù' : body.gear < 0.05 ? 'su' : 'in moto'}</span>
          </p>
        ) : null}
        <ul className="mt-3 space-y-2">
          {guns.map((gun, index) => {
            const ammo = index === 0 ? v.ammo.main : v.ammo.second
            const active = index === chosen
            return (
              <li key={gun.name} className={`hud-weapon ${active ? 'hud-weapon-selected' : ''}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-label text-fg">
                    {guns.length > 1 ? <span className="num text-fg-3">{index + 1} </span> : null}
                    {gun.name}
                  </span>
                  <span className={`num text-label ${ammo === 0 ? 'text-crit' : 'text-fg-2'}`}>
                    {ammo} <span className="text-fg-3">/ {gun.ammo}</span>
                  </span>
                </div>
                {active && gun.rate < 2 ? (
                  <div className="mt-1">
                    <Meter share={gunReady(v)} status={gunReady(v) < 1 ? 'heat' : 'neutral'} />
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
        {flying && chosen === 1 ? <p className={`mt-2 text-label ${target ? 'text-fg' : 'text-fg-3'}`}>{target ? `Bersaglio agganciato · ${formatLength(target.distance)}` : 'Nessun ostile davanti al muso: aggancialo e puntalo'}</p> : null}
      </div>
    </>
  )
}

/** Dove punta la canna, a ogni fotogramma; l'arco si chiude mentre l'arma ricarica. Sul carro, l'ottica scurisce i bordi. */
export function GunMark() {
  const node = useRef<HTMLDivElement>(null)
  const arc = useRef<SVGCircleElement>(null)
  const optic = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      const v = fleet.ride
      if (node.current && arc.current && optic.current && v) {
        node.current.style.display = gunMark.visible ? 'block' : 'none'
        node.current.style.left = `${((gunMark.x + 1) / 2) * 100}%`
        node.current.style.top = `${((1 - gunMark.y) / 2) * 100}%`
        const ready = gunReady(v)
        arc.current.style.strokeDashoffset = String(100 * (1 - (VEHICLES[v.kind].main.rate < 2 || fleet.second ? ready : 1)))
        optic.current.style.display = v.kind === 'tank' && field.view === 'cockpit' && field.foot.aiming ? 'block' : 'none'
      }
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <>
      <div ref={optic} className="hud-optic absolute inset-0 -z-10" style={{ display: 'none' }} aria-hidden />
      <div ref={node} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ display: 'none' }} aria-hidden>
        <svg width={44} height={44} viewBox="-22 -22 44 44">
          <circle r={14} className="hud-bore" opacity={0.3} />
          <circle ref={arc} r={14} className="hud-bore" pathLength={100} strokeDasharray={100} transform="rotate(-90)" />
          <circle r={1.8} className="hud-reticle-dot" />
        </svg>
      </div>
    </>
  )
}

const gust = new THREE.Vector3()

/** Sotto la vela: quota, discesa, velocità sul terreno, vento, freni. */
export function ChutePanel({ flight }: { flight: ChuteState }) {
  const height = Math.max(0, flight.at.y - EYE_HEIGHT * WORLD_SCALE)
  const sink = -flight.velocity.y
  const hurts = landingHurt(touchdown(flight.velocity)) > 0
  const wind = chuteWind(gust)
  // La freccia dice da che parte spinge il vento, vista dalla vela: in su vuol dire alle spalle.
  const push = ((flight.heading - Math.atan2(wind.x, wind.z)) * 180) / Math.PI
  const alert = flight.stalled
    ? { text: 'Stallo: molla i freni', crit: true }
    : flight.open === 1 && height < 9 && flight.brakes[0] + flight.brakes[1] < 1.2
      ? { text: 'Frena: S o spazio', crit: hurts }
      : null
  return (
    <>
      {alert ? <div className={`hud-banner absolute left-1/2 top-[30%] -translate-x-1/2 ${alert.crit ? 'hud-banner-crit' : ''}`}>{alert.text}</div> : null}
      <div className="hud-panel absolute bottom-4 right-4 w-[340px]">
        <div className="flex items-end justify-between">
          <div>
            <p className="hud-label">Quota</p>
            <p className="num text-[34px] leading-9 text-fg">
              {Math.round(height)} <span className="text-label text-fg-3">m</span>
            </p>
          </div>
          <div className="text-right">
            <p className="hud-label">{sink >= 0 ? 'Discesa' : 'Salita'}</p>
            <p className={`num text-[34px] leading-9 ${hurts && flight.open === 1 ? 'text-warn' : 'text-fg'}`}>
              {formatDecimal(Math.abs(sink))} <span className="text-label text-fg-3">m/s</span>
            </p>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-[88px_1fr_64px] items-center gap-x-2 gap-y-1.5 text-meta">
          <span className="text-fg-3">Vela</span>
          <Meter share={flight.open} status={flight.stalled ? 'crit' : 'neutral'} />
          <span className="num text-right text-fg-2">{Math.round(Math.hypot(flight.velocity.x, flight.velocity.z) * 3.6)} km/h</span>
          <span className="text-fg-3">Freno sinistro</span>
          <Meter share={flight.brakes[0]} status="neutral" />
          <span className="num text-right text-fg-2">{Math.round(flight.brakes[0] * 100)}%</span>
          <span className="text-fg-3">Freno destro</span>
          <Meter share={flight.brakes[1]} status="neutral" />
          <span className="num text-right text-fg-2">{Math.round(flight.brakes[1] * 100)}%</span>
          <span className="text-fg-3">Vento</span>
          <span className="inline-block w-4 text-center text-fg" style={{ transform: `rotate(${push}deg)` }} aria-hidden>
            ↑
          </span>
          <span className="num text-right text-fg-2">{formatDecimal(wind.length())} m/s</span>
        </div>
      </div>
    </>
  )
}
