import { useMemo } from 'react'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { MAP_HALF, getFacadeTextures, projectFacadeUvs } from '@/field/fieldMap'
import { useFieldStore, type MapId } from '@/field/fieldState'
import type { BayId } from '@/types/mecha'
import { seeded } from '../city/cityGeometry'
import { box, cone, cylinder, mergeSolids, rod, type Solid } from '../staticGeometry'

/* ============================================================================
 * Orizzonte del campo
 * Oltre il quartiere giocabile la città continua: isolati e torri fino a mezzo
 * chilometro, un punto di riferimento per ogni mappa, colline, colonne di fumo.
 * Serve anche a orientarsi: la torre televisiva e la centrale si vedono sempre
 * dalla stessa parte. Non ci si arriva, quindi niente collider né ombre, e
 * tutto sta in quattro mesh fuse. La foschia della scena fa il resto.
 * ========================================================================== */

/** Da qui comincia la città finta: subito dopo l'ultimo isolato vero. */
const INNER = MAP_HALF + 22
const OUTER = 580
const PITCH = 52
const PLASTER = ['#8f8a7d', '#847a68', '#7c8179', '#8a7c74', '#7e7c77', '#77797c']
const ROOF = '#4a4844'
const STEEL = '#565b5e'

/** Dove stanno i quartieri alti, gradi: il profilo ha un centro, non è una siepe. */
const DOWNTOWN: Record<MapId, number> = { district: 35, industrial: 215 }

function skyline(map: MapId): { facades: Solid[]; plain: Solid[] } {
  const random = seeded(map === 'district' ? 61 : 88)
  const facades: Solid[] = []
  const plain: Solid[] = []
  const centre = THREE.MathUtils.degToRad(DOWNTOWN[map])
  for (let gx = -OUTER; gx <= OUTER; gx += PITCH) {
    for (let gz = -OUTER; gz <= OUTER; gz += PITCH) {
      const x = gx + (random() - 0.5) * 20
      const z = gz + (random() - 0.5) * 20
      const radius = Math.hypot(x, z)
      if (Math.max(Math.abs(x), Math.abs(z)) < INNER || radius > OUTER || random() < 0.16) continue
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(x, z) - centre), Math.cos(Math.atan2(x, z) - centre)))
      const tall = Math.max(0, 1 - off / 0.75) * Math.min(1, (radius - INNER) / 90)
      const height = map === 'industrial' && tall < 0.2 ? 7 + random() * 9 : 10 + random() * 16 + tall * tall * (24 + random() * 74)
      const w = 15 + random() * 17
      const d = 15 + random() * 17
      const tone = PLASTER[Math.floor(random() * PLASTER.length)]
      facades.push(box([w, height, d], [x, height / 2, z], tone))
      // Molti sono spezzati: un corpo più basso accanto, o la cima mangiata.
      if (random() < 0.4) facades.push(box([w * 0.55, height * 0.45, d * 0.7], [x + w * 0.6, height * 0.225, z], tone))
      if (random() < 0.5) plain.push(box([w * 0.3, 3 + random() * 3, d * 0.3], [x + (random() - 0.5) * w * 0.4, height + 1.5, z], ROOF))
    }
  }
  return { facades, plain }
}

/** Torre televisiva di cemento, con la sfera e l'antenna. */
function broadcastTower(x: number, z: number): Solid[] {
  return [
    cone(3.2, 8, 118, [x, 59, z], '#8d8a84', 18),
    cylinder(13, 5, [x, 121, z], '#787a7b', 24),
    cone(7, 12.5, 6, [x, 126.5, z], '#85868a', 24),
    cylinder(2, 20, [x, 139, z], '#8d8a84', 10),
    cylinder(0.8, 30, [x, 163, z], '#8c4a40', 8)
  ]
}

/** Gru ferma su un cantiere che nessuno finirà. */
function towerCrane(x: number, z: number, yaw: number): Solid[] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [
    box([2, 62, 2], [x, 31, z], '#96762c'),
    rod([x - c * 14, 60, z + s * 14], [x + c * 46, 60, z - s * 46], 1, '#96762c', 4),
    rod([x, 70, z], [x + c * 34, 60.6, z - s * 34], 0.25, STEEL, 4),
    rod([x, 70, z], [x - c * 13, 60.6, z + s * 13], 0.25, STEEL, 4),
    box([4, 4, 3], [x - c * 13, 58, z + s * 13], '#6f6c66')
  ]
}

/** Centrale: tre torri di raffreddamento a iperboloide, ciminiere e caldaia. */
function powerStation(x: number, z: number): Solid[] {
  const solids: Solid[] = []
  const profile = Array.from({ length: 11 }, (_, k) => {
    const t = k / 10
    return new THREE.Vector2(21 * Math.sqrt(1 + ((t - 0.72) / 0.52) ** 2) * 0.86, t * 78)
  })
  for (const [dx, dz] of [[0, 0], [58, 16], [20, 60]]) solids.push({ geometry: new THREE.LatheGeometry(profile, 22), position: [x + dx, 0, z + dz], color: '#99968f' })
  for (const k of [0, 1]) {
    solids.push(cone(2.4, 3.6, 96, [x - 44, 48, z + k * 24], '#8f8b85', 14))
    solids.push(cylinder(2.75, 7, [x - 44, 86, z + k * 24], '#8a4238', 14))
  }
  solids.push(box([38, 30, 26], [x - 40, 15, z - 30], '#6d6f6e'))
  return solids
}

/** Colline in fondo, già del colore della foschia: la nebbia della scena le cancellerebbe. */
function hills(): THREE.BufferGeometry {
  const random = seeded(19)
  const solids: Solid[] = []
  for (let k = 0; k < 46; k += 1) {
    const angle = (k / 46) * Math.PI * 2 + random() * 0.08
    const radius = 720 + random() * 90
    const height = 34 + random() * 52
    const shade = new THREE.Color('#8e999b').lerp(new THREE.Color('#b2babb'), random() * 0.7)
    solids.push({ geometry: new THREE.ConeGeometry(height * (2 + random()), height, 7, 1), position: [Math.sin(angle) * radius, height / 2 - 4, Math.cos(angle) * radius], rotation: [0, random() * 3, 0], color: `#${shade.getHexString()}` })
  }
  return mergeSolids(solids)
}

/** Colonna di fumo lontana: stretta alla base, si allarga e piega col vento in quota. */
function plumeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const random = seeded(5)
  if (ctx) {
    for (let k = 0; k < 150; k += 1) {
      const t = k / 150
      const x = 30 + t * t * 62 + (random() - 0.5) * (8 + t * 34)
      const y = 250 - t * 232
      const r = 5 + t * 24 * (0.6 + random() * 0.6)
      const tone = Math.round(44 + t * 80 + random() * 22)
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
      gradient.addColorStop(0, `rgba(${tone},${tone},${tone + 3},${0.34 * (1 - t * 0.8)})`)
      gradient.addColorStop(1, `rgba(${tone},${tone},${tone + 3},0)`)
      ctx.fillStyle = gradient
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** [direzione in gradi, distanza, larghezza, altezza] di ogni colonna. */
const PLUMES: Array<[number, number, number, number]> = [
  [12, 430, 74, 190],
  [58, 520, 60, 150],
  [118, 400, 66, 170],
  [171, 500, 92, 230],
  [236, 440, 58, 140],
  [301, 540, 84, 210]
]

function plumes(): THREE.BufferGeometry {
  return mergeSolids(
    PLUMES.map(([bearing, distance, width, height]) => {
      const angle = THREE.MathUtils.degToRad(bearing)
      return { geometry: new THREE.PlaneGeometry(width, height), position: [Math.sin(angle) * distance, height / 2 + 4, Math.cos(angle) * distance], rotation: [0, angle + Math.PI, 0], color: '#ffffff' }
    })
  )
}

const cache: Partial<Record<MapId, { facades: THREE.BufferGeometry; plain: THREE.BufferGeometry }>> = {}

function cityOf(map: MapId): { facades: THREE.BufferGeometry; plain: THREE.BufferGeometry } {
  return (cache[map] ??= (() => {
    const { facades, plain } = skyline(map)
    if (map === 'district') plain.push(...broadcastTower(-250, 330), ...towerCrane(330, 250, 0.6), ...towerCrane(-400, -180, 2.1))
    else plain.push(...powerStation(-330, 290), ...towerCrane(360, -220, 2.4))
    return { facades: projectFacadeUvs(mergeSolids(facades)), plain: mergeSolids(plain) }
  })())
}

export function FieldBackdrop({ bayId }: { bayId: BayId }) {
  const map = useFieldStore((state) => state.map)
  const { position } = getBayLayout(bayId)
  const city = cityOf(map)
  const facade = getFacadeTextures()
  const far = useMemo(() => ({ hills: hills(), plumes: plumes(), smoke: plumeTexture() }), [])

  return (
    <group position={[position[0], 0, position[2]]} name="backdrop">
      {/* Terra fino alle colline; sotto il campo vero, che le sta sopra. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} renderOrder={4}>
        <circleGeometry args={[860, 48]} />
        <meshLambertMaterial color="#5b5850" />
      </mesh>
      <mesh geometry={city.facades} renderOrder={3}>
        <meshLambertMaterial vertexColors map={facade.map} />
      </mesh>
      <mesh geometry={city.plain} renderOrder={3}>
        <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={far.hills} renderOrder={4}>
        <meshBasicMaterial vertexColors fog={false} />
      </mesh>
      <mesh geometry={far.plumes} renderOrder={5}>
        <meshBasicMaterial map={far.smoke} transparent depthWrite={false} fog={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}
