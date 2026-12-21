import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BAY_LAYOUTS } from '@/data/bays'
import {
  DEFAULT_AZIMUTH,
  DEFAULT_POLAR,
  EYE_FLOOR,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  STATION_CENTER,
  STATION_CORE_RADIUS,
  STATION_FOV,
  STATION_NEAR,
  STATION_RADIUS,
  TALLEST_STRUCTURE,
  TARGET_BOX,
  eyeAt,
  fitDistance,
  maxPolarAt
} from '@/components/3d/stationView'
import type { Vec3 } from '@/types/mecha'

/* Vista dell'intera stazione: limiti della camera e inquadratura di partenza, `npm test`. */

/** Punti guardati, angoli e distanze di prova: gli estremi e il centro di ogni intervallo. */
function* posizioni(): Generator<{ target: Vec3; azimuth: number; polar: number; distance: number }> {
  const xs = [TARGET_BOX.min[0], STATION_CENTER[0], TARGET_BOX.max[0]]
  const zs = [TARGET_BOX.min[2], STATION_CENTER[2], TARGET_BOX.max[2]]
  const distanze = [MIN_DISTANCE, 200, 360, MAX_DISTANCE]
  for (const x of xs) {
    for (const z of zs) {
      for (let k = 0; k < 12; k += 1) {
        for (const distance of distanze) {
          // Dal limite alto al limite basso consentito a quella distanza, estremi compresi.
          const massimo = maxPolarAt(distance)
          for (const polar of [MIN_POLAR, (MIN_POLAR + massimo) / 2, massimo]) {
            yield { target: [x, 0, z], azimuth: (k / 12) * Math.PI * 2, polar, distance }
          }
        }
      }
    }
  }
}

function occhioSempreInAlto(): void {
  let contate = 0
  for (const { target, azimuth, polar, distance } of posizioni()) {
    const [, y] = eyeAt(target, azimuth, polar, distance)
    assert.ok(y >= EYE_FLOOR - 1e-6, `occhio a ${y.toFixed(1)} m con distanza ${distance} e angolo ${polar.toFixed(2)}: sotto ${EYE_FLOOR} m`)
    contate += 1
  }
  assert.ok(EYE_FLOOR > TALLEST_STRUCTURE, "l'occhio sta più in alto dell'edificio più alto")
  console.log(`ok  occhio sempre sopra ${EYE_FLOOR} m (edificio più alto ${TALLEST_STRUCTURE} m) in ${contate} posizioni`)
}

function limitiCoerenti(): void {
  for (const distance of [MIN_DISTANCE, 150, 250, 400, MAX_DISTANCE]) {
    const massimo = maxPolarAt(distance)
    assert.ok(massimo >= MIN_POLAR && massimo <= MAX_POLAR, `angolo massimo ${massimo} fuori dai limiti a ${distance} m`)
  }
  // Da vicino si guarda più dall'alto che da lontano.
  assert.ok(maxPolarAt(MIN_DISTANCE) < maxPolarAt(MAX_DISTANCE))
  // Sotto la quota minima non c'è angolo che regga: resta il più verticale.
  assert.equal(maxPolarAt(EYE_FLOOR - 1), MIN_POLAR)
  assert.ok(MIN_DISTANCE > EYE_FLOOR, 'alla distanza minima un angolo valido esiste')
  assert.ok(MIN_POLAR < maxPolarAt(MIN_DISTANCE), 'alla distanza minima resta un intervallo di angoli')
  console.log('ok  limiti: angolo massimo crescente con la distanza, intervallo sempre non vuoto')
}

function baieDentroLaBase(): void {
  for (const bay of BAY_LAYOUTS) {
    const [x, , z] = bay.position
    assert.ok(x >= TARGET_BOX.min[0] && x <= TARGET_BOX.max[0] && z >= TARGET_BOX.min[2] && z <= TARGET_BOX.max[2], `${bay.name} fuori dal rettangolo guardabile`)
    assert.ok(Math.hypot(x - STATION_CENTER[0], z - STATION_CENTER[2]) < STATION_RADIUS, `${bay.name} fuori dal muro di cinta`)
  }
  console.log('ok  le sei baie stanno dentro il muro di cinta e nel rettangolo guardabile')
}

/** Quanti punti di un cerchio a terra attorno al centro della base escono dall'inquadratura. */
function puntiFuori(aspect: number, distanza: number, raggio: number): number {
  const camera = new THREE.PerspectiveCamera(STATION_FOV, aspect, STATION_NEAR, 2400)
  camera.position.set(...eyeAt(STATION_CENTER, DEFAULT_AZIMUTH, DEFAULT_POLAR, distanza))
  camera.lookAt(new THREE.Vector3(...STATION_CENTER))
  camera.updateMatrixWorld(true)
  const punto = new THREE.Vector3()
  let fuori = 0
  for (let k = 0; k < 96; k += 1) {
    const a = (k / 96) * Math.PI * 2
    punto.set(STATION_CENTER[0] + Math.cos(a) * raggio, 0, STATION_CENTER[2] + Math.sin(a) * raggio).project(camera)
    if (Math.abs(punto.x) > 1 || Math.abs(punto.y) > 1) fuori += 1
  }
  return fuori
}

function inquadraTuttaLaBase(): void {
  for (const [nome, aspect] of [['16:9', 16 / 9], ['16:10', 16 / 10], ['4:3', 4 / 3], ['21:9', 21 / 9], ['finestra stretta 1,2', 1.2]] as const) {
    const distanza = fitDistance(STATION_FOV, aspect)
    assert.ok(distanza >= MIN_DISTANCE && distanza <= MAX_DISTANCE, `${nome}: distanza ${distanza.toFixed(0)} m fuori dai limiti`)
    // Di partenza sta in inquadratura tutto ciò che è costruito...
    assert.equal(puntiFuori(aspect, distanza, STATION_CORE_RADIUS), 0, `${nome}: parte della base fuori inquadratura alla partenza`)
    // ...e allontanandosi al massimo si vede anche il muro di cinta intero.
    assert.equal(puntiFuori(aspect, MAX_DISTANCE, STATION_RADIUS), 0, `${nome}: il muro di cinta non sta in inquadratura alla distanza massima`)
    const [, y] = eyeAt(STATION_CENTER, DEFAULT_AZIMUTH, DEFAULT_POLAR, distanza)
    assert.ok(y >= EYE_FLOOR, `${nome}: l'inquadratura di partenza è sotto la quota minima`)
    assert.ok(DEFAULT_POLAR <= maxPolarAt(distanza), `${nome}: angolo di partenza oltre il limite alla sua distanza`)
    console.log(`ok  ${nome}: tutta la base in inquadratura da ${distanza.toFixed(0)} m (occhio a ${y.toFixed(0)} m), il muro di cinta da ${MAX_DISTANCE} m`)
  }
}

occhioSempreInAlto()
limitiCoerenti()
baieDentroLaBase()
inquadraTuttaLaBase()
