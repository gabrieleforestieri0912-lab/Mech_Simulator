import assert from 'node:assert/strict'
import './localStorage'
import { HALF_WIDTH } from '@/components/3d/hangarShell'
import { HANGAR_ORBIT, START_FRAME, envelopeOf, eyeAt, fits, orbitFor, project, type Envelope, type Orbit } from '@/components/3d/orbit'
import { BAY_LAYOUTS, PLATFORM_TOP, getBayLayout } from '@/data/bays'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { MECH_CATALOG } from '@/data/mechCatalog'
import { ALL_PARTS, resolveLoadout } from '@/data/partsCatalog'
import { computeMechRig } from '@/sim/rig'
import type { Loadout } from '@/types/mecha'

/* Giro attorno al mech nella sua baia (limiti ricavati dall'ingombro): `npm test`. */

function test(name: string, run: () => void): void {
  run()
  console.log(`ok - ${name}`)
}

const STEP = (30 * Math.PI) / 180
/** Quota minima dell'occhio, unità. */
const EYE_MIN = 1.6
const AZIMUTHS = Array.from({ length: 12 }, (_, i) => i * STEP)

interface Subject {
  name: string
  loadout: Loadout
  titan: boolean
}

/** Ogni mech del catalogo, le sei baie come nascono e ogni combinazione di scafo e gambe Titan. */
function subjects(): Subject[] {
  const list: Subject[] = MECH_CATALOG.map((offer) => ({ name: offer.id, loadout: offer.loadout, titan: offer.mechClass === 'titan' }))
  for (const [id, loadout] of Object.entries(DEFAULT_LOADOUTS)) list.push({ name: `baia ${id}`, loadout, titan: getBayLayout(Number(id) as 1).mechClass === 'titan' })
  const base = MECH_CATALOG.find((offer) => offer.mechClass === 'titan')!.loadout
  const titanParts = (category: string) => ALL_PARTS.filter((part) => part.category === category && 'mechClass' in part && part.mechClass === 'titan')
  for (const chassis of titanParts('chassis')) {
    for (const legs of titanParts('legs')) list.push({ name: `Titan ${chassis.id} + ${legs.id}`, loadout: { ...base, chassisId: chassis.id, legsId: legs.id }, titan: true })
  }
  return list
}

function measured(loadout: Loadout): { env: Envelope; orbit: Orbit } {
  const resolved = resolveLoadout(loadout)
  const env = envelopeOf(computeMechRig(loadout, resolved), resolved)
  return { env, orbit: orbitFor(env) }
}

const ALL = subjects().map((subject) => ({ ...subject, ...measured(subject.loadout) }))

test('ci sono tutti: il catalogo, le baie, e il Titan più grande', () => {
  assert.ok(ALL.length >= MECH_CATALOG.length + 6 + 4, `${ALL.length}`)
  assert.ok(ALL.some((s) => s.titan))
})

test('a ogni passo di 30 gradi l\'occhio sta sopra il pavimento, fuori dal mech e dentro la sala', () => {
  for (const { name, orbit, env, titan } of ALL) {
    const room = getBayLayout(titan ? 6 : 3).platformRadius * 9
    for (const azimuth of AZIMUTHS) {
      const [x, y, z] = eyeAt(orbit, azimuth)
      assert.ok(y >= EYE_MIN, `${name}: occhio a ${y.toFixed(2)}, sotto il pavimento`)
      const away = Math.hypot(x, z)
      assert.ok(away > env.radius, `${name}: occhio a ${away.toFixed(1)} dall'asse, dentro il mech (raggio ${env.radius.toFixed(1)})`)
      assert.ok(away + 1 < room, `${name}: occhio fuori dalla sala (${away.toFixed(1)} su ${room})`)
    }
  }
})

test('il mech sta tutto nell\'inquadratura a ogni passo di 30 gradi, nella striscia fra i pannelli', () => {
  for (const { name, orbit, env } of ALL) {
    for (const azimuth of AZIMUTHS) {
      assert.ok(fits(env, orbit, azimuth, START_FRAME), `${name}: tagliato a ${(azimuth * 180) / Math.PI}°`)
    }
  }
})

test('la distanza viene dall\'ingombro: più grande il mech, più lontano l\'occhio, e il Titan più grande sta più lontano di tutti', () => {
  const byRadius = [...ALL].sort((a, b) => a.env.radius - b.env.radius)
  const smallest = byRadius[0]
  const largest = ALL.reduce((best, s) => (s.env.radius * s.env.height > best.env.radius * best.env.height ? s : best))
  assert.ok(largest.titan, `il più grande per ingombro è ${largest.name}`)
  assert.ok(smallest.orbit.distance < largest.orbit.distance / 2, `${smallest.orbit.distance} contro ${largest.orbit.distance}`)
  for (const s of ALL) assert.ok(s.orbit.distance <= largest.orbit.distance + 1e-9, `${s.name} sta più lontano del Titan più grande`)
  // Ingrandire un ingombro di un fattore sposta l'occhio di quasi lo stesso fattore: non ci sono distanze fisse.
  const double = orbitFor({ radius: largest.env.radius * 2, height: largest.env.height * 2, foot: largest.env.foot * 2, waist: largest.env.waist * 2 })
  assert.ok(double.distance > largest.orbit.distance * 1.7 && double.distance < largest.orbit.distance * 2.3, `${double.distance} contro ${largest.orbit.distance}`)
})

test('il giro guarda il mech a metà altezza', () => {
  for (const { name, orbit, env } of ALL) assert.ok(Math.abs(orbit.centerY - (PLATFORM_TOP + env.height / 2)) < 1e-9, name)
})

test('la panoramica gira dentro le pareti laterali, fuori da ogni piattaforma, e dal davanti vede tutte e sei le baie', () => {
  const { center, distance, polar, fov } = HANGAR_ORBIT
  const flat = Math.sin(polar) * distance
  assert.ok(flat + 1.5 < HALF_WIDTH, `${flat}`)
  const eye = [center[0], center[1] + Math.cos(polar) * distance, center[2] + flat] as const
  for (const bay of BAY_LAYOUTS) {
    const [x, , z] = bay.position
    assert.ok(Math.hypot(x - center[0], z - center[2]) + bay.platformRadius < flat, bay.name)
    const at = project(eye, center, [x, 3, z], fov)
    assert.ok(at && Math.abs(at[0]) < 0.95 && Math.abs(at[1]) < 0.95, `${bay.name}: ${at}`)
  }
})

test('la proiezione: il centro dell\'inquadratura è il centro dello schermo, e ciò che sta dietro l\'occhio non si vede', () => {
  const eye: [number, number, number] = [0, 3, 20]
  const target: [number, number, number] = [0, 3, 0]
  const centre = project(eye, target, target)
  assert.ok(centre && Math.abs(centre[0]) < 1e-9 && Math.abs(centre[1]) < 1e-9)
  const right = project(eye, target, [2, 3, 0])
  assert.ok(right && right[0] > 0, 'un punto a +x di un occhio che guarda −z sta a destra dello schermo')
  assert.equal(project(eye, target, [0, 3, 40]), null)
})
