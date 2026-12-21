import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import soldierUrl from '@/assets/models/soldier.glb?inline'
import tanksUrl from '@/assets/models/tanks.glb?inline'
import { field, useFieldStore } from '@/field/fieldState'
import { addFire } from '@/field/effects'
import { MUZZLE, TANK_MODELS, UNIT_SPEC, type UnitState } from '@/field/units'
import { FIGURE_SCALE } from '../figures'

/* ============================================================================
 * Soldati e carri armati, da vedere
 * Soldato: «Stylized Sci-Fi Soldier (animated)» di Jungle Jim; carri: «Cyber Tank»
 * di kraytay, «Panzer IV» di Joanthan To, carro della Prima guerra mondiale di
 * samt2510, «Ra'am Segol» di Jeyhun1985 (tutti CC BY 4.0, vedi `CREDITS.md`).
 * I soldati hanno lo scheletro e la camminata del modello; alleati e nemici si
 * distinguono per una tinta. Chi cade resta a terra, il carro distrutto brucia.
 * ========================================================================== */

useGLTF.preload(soldierUrl)
useGLTF.preload(tanksUrl)

const TINT = { ally: new THREE.Color('#a9bcd4'), enemy: new THREE.Color('#d0a596') }
const TANK_MATERIAL = {
  ally: new THREE.MeshLambertMaterial({ vertexColors: true, color: '#9fb2c8' }),
  enemy: new THREE.MeshLambertMaterial({ vertexColors: true, color: '#c8a090' }),
  wreck: new THREE.MeshLambertMaterial({ vertexColors: true, color: '#2a2725' })
}

/** Quanto resta accesa la vampata di un colpo, secondi. */
const FLASH_TIME = 0.07
const FLASH_MATERIAL = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
const FLASH_GEOMETRY = new THREE.SphereGeometry(1, 8, 6)

const CARBINE_MATERIAL = new THREE.MeshLambertMaterial({ color: '#2b2e33' })
/** Castello, canna, caricatore e calcio. */
const CARBINE_GEOMETRY = mergeGeometries([
  new THREE.BoxGeometry(0.05, 0.09, 0.42).translate(0, 0, 0.05),
  new THREE.BoxGeometry(0.025, 0.025, 0.3).translate(0, 0.015, 0.4),
  new THREE.BoxGeometry(0.045, 0.12, 0.05).translate(0, -0.09, 0.08),
  new THREE.BoxGeometry(0.04, 0.08, 0.18).translate(0, -0.03, -0.24)
])

/**
 * Carabina del soldato: forme semplici, in metri, appesa al petto e puntata avanti.
 * Il modello cammina senza arma; questa la porta a tracolla, pronta al tiro.
 */
function makeCarbine(): THREE.Group {
  const group = new THREE.Group()
  group.add(new THREE.Mesh(CARBINE_GEOMETRY, CARBINE_MATERIAL))
  const flash = new THREE.Mesh(FLASH_GEOMETRY, FLASH_MATERIAL)
  flash.name = 'flash'
  flash.scale.setScalar(0.07)
  flash.position.set(0, 0.015, 0.6)
  flash.visible = false
  group.add(flash)
  return group
}

const chestAt = new THREE.Vector3(0.12, -0.05, 0.22)
const boneTurn = new THREE.Quaternion()

export function Units() {
  const phase = useFieldStore((state) => state.phase)
  // Le missioni cambiano i reparti: una chiave per partita basta a rimontarli.
  const roster = useFieldStore((state) => state.roster)
  useFrame(({ camera }) => {
    view.frustum.setFromProjectionMatrix(view.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  })
  if (phase === 'idle' || field.units.length === 0) return null
  return (
    <Suspense fallback={null}>
      <group key={`${roster}-${field.units[0]?.id}`}>
        {field.units.map((self) => (self.kind === 'soldier' ? <Soldier key={self.id} self={self} /> : <Tank key={self.id} self={self} />))}
      </group>
    </Suspense>
  )
}

/** Lato di una cella dell'atlante, e quante per riga: sei texture da 512 e una cella di bianco. */
const ATLAS = { cell: 512, columns: 4, rows: 2 }
/** Oltre il corpo in posa: braccia e gambe in cammino restano dentro la sfera. */
const REACH = 1.5

let template: { scene: THREE.Object3D; materials: Record<UnitState['team'], THREE.Material> } | null = null

/**
 * Il modello arriva in otto mesh con sette materiali: per nove soldati sono
 * settanta disegni, il doppio con le ombre. Qui diventa una mesh sola, con le
 * texture affiancate in un atlante e il colore dei materiali nei vertici.
 */
function soldierTemplate(source: THREE.Object3D): NonNullable<typeof template> {
  if (template) return template
  const scene = cloneSkinned(source)
  const parts: THREE.SkinnedMesh[] = []
  scene.traverse((child) => (child as THREE.SkinnedMesh).isSkinnedMesh && parts.push(child as THREE.SkinnedMesh))
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS.cell * ATLAS.columns
  canvas.height = ATLAS.cell * ATLAS.rows
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D non disponibile')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const cells: THREE.Texture[] = []
  const geometries = parts.map((part) => {
    const { map, color } = part.material as THREE.MeshStandardMaterial
    const geometry = part.geometry.clone()
    const { uv, position } = geometry.attributes
    let cell = ATLAS.columns * ATLAS.rows - 1
    if (map) {
      cell = cells.indexOf(map)
      if (cell < 0) {
        cell = cells.push(map) - 1
        ctx.drawImage(map.image as CanvasImageSource, (cell % ATLAS.columns) * ATLAS.cell, Math.floor(cell / ATLAS.columns) * ATLAS.cell, ATLAS.cell, ATLAS.cell)
      }
    }
    const at = new Float32Array(position.count * 2)
    const tint = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i += 1) {
      // Mezzo pixel di margine: il filtro non deve pescare dalla cella accanto.
      const u = map && uv ? THREE.MathUtils.clamp(THREE.MathUtils.euclideanModulo(uv.getX(i), 1), 0.002, 0.998) : 0.5
      const v = map && uv ? THREE.MathUtils.clamp(THREE.MathUtils.euclideanModulo(uv.getY(i), 1), 0.002, 0.998) : 0.5
      at[i * 2] = ((cell % ATLAS.columns) + u) / ATLAS.columns
      at[i * 2 + 1] = (Math.floor(cell / ATLAS.columns) + v) / ATLAS.rows
      color.toArray(tint, i * 3)
    }
    for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) geometry.deleteAttribute(name)
    geometry.setAttribute('uv', new THREE.BufferAttribute(at, 2))
    geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3))
    return geometry
  })
  const geometry = mergeGeometries(geometries, false)
  if (!geometry) throw new Error('Il modello del soldato non si fonde')
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  // Come le texture del file: l'origine sta in alto.
  map.flipY = false
  map.anisotropy = 4
  const materialOf = (team: UnitState['team']) => new THREE.MeshStandardMaterial({ map, vertexColors: true, color: TINT[team], metalness: 0.1, roughness: 0.7 })
  const [body] = parts
  const merged = new THREE.SkinnedMesh(geometry, materialOf('ally'))
  merged.bind(body.skeleton, body.bindMatrix)
  merged.castShadow = true
  body.parent?.add(merged)
  for (const part of parts) part.removeFromParent()
  scene.updateMatrixWorld(true)
  merged.computeBoundingSphere()
  if (merged.boundingSphere) merged.boundingSphere.radius *= REACH
  template = { scene, materials: { ally: merged.material as THREE.Material, enemy: materialOf('enemy') } }
  return template
}

/** `visible` ferma il disegno, non le matrici: qui chi è nascosto non le ricalcola. */
function shownMatrixWorld(this: THREE.Object3D, force?: boolean): void {
  if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force)
}

/** Ciò che la camera inquadra, con un margine perché le ombre di chi è appena fuori restino. Calcolato una volta a fotogramma. */
const view = { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), sphere: new THREE.Sphere(new THREE.Vector3(), 8) }

function Soldier({ self }: { self: UnitState }) {
  const { scene, animations } = useGLTF(soldierUrl)
  const { body, mixer, flash } = useMemo(() => {
    const source = soldierTemplate(scene)
    const copy = cloneSkinned(source.scene)
    copy.traverse((child) => {
      const mesh = child as THREE.SkinnedMesh
      if (mesh.isMesh) mesh.material = source.materials[self.team]
    })
    const mixer = new THREE.AnimationMixer(copy)
    if (animations[0]) mixer.clipAction(animations[0]).play()
    // Ognuno con il suo passo: non marciano tutti allo stesso tempo.
    mixer.setTime(Math.random() * 3)
    // La carabina segue il petto, ma resta dritta come il corpo: si annulla il giro dell'osso.
    const chest = copy.getObjectByName('CC_Base_Spine02_035')
    let carbine: THREE.Group | null = null
    if (chest) {
      copy.updateMatrixWorld(true)
      carbine = makeCarbine()
      chest.getWorldQuaternion(boneTurn)
      carbine.quaternion.copy(boneTurn.invert())
      const scale = new THREE.Vector3()
      chest.getWorldScale(scale)
      carbine.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z)
      const centre = new THREE.Vector3()
      chest.getWorldPosition(centre)
      carbine.position.copy(chest.worldToLocal(centre.clone().add(chestAt)))
      chest.add(carbine)
    }
    return { body: copy, mixer, flash: carbine?.getObjectByName('flash') ?? null }
  }, [scene, animations, self.team])
  const root = useRef<THREE.Group>(null)
  const fallen = useRef(0)

  useFrame((_, rawDelta) => {
    const group = root.current
    if (!group) return
    const delta = Math.min(rawDelta, 0.1)
    group.position.set(self.position.x, 0, self.position.z)
    // Fuori campo lo scheletro, duecento nodi, non si aggiorna nemmeno.
    view.sphere.center.set(self.position.x, 1, self.position.z)
    group.visible = view.frustum.intersectsSphere(view.sphere)
    if (flash) flash.visible = self.alive && field.time - self.shotAt < FLASH_TIME
    if (self.alive) {
      group.rotation.set(0, self.heading, 0)
      if (self.moving) mixer.update(delta)
      return
    }
    // Colpito: cade all'indietro e resta lì.
    fallen.current = Math.min(1, fallen.current + delta * 2.5)
    group.rotation.set(-fallen.current * Math.PI * 0.5, self.heading, 0, 'YXZ')
  })

  return (
    <group ref={root} updateMatrixWorld={shownMatrixWorld}>
      <primitive object={body} scale={FIGURE_SCALE} />
    </group>
  )
}

function Tank({ self }: { self: UnitState }) {
  const { nodes } = useGLTF(tanksUrl)
  const geometry = (nodes[TANK_MODELS[self.model]] as THREE.Mesh).geometry
  const mesh = useRef<THREE.Mesh>(null)
  const flash = useRef<THREE.Mesh>(null)
  const burning = useRef(false)

  useEffect(() => {
    burning.current = false
  }, [self.id])

  useFrame(() => {
    const node = mesh.current
    if (!node) return
    node.position.set(self.position.x, 0, self.position.z)
    node.rotation.set(0, self.heading, 0)
    if (flash.current) flash.current.visible = self.alive && field.time - self.shotAt < FLASH_TIME * 2
    if (!self.alive && !burning.current) {
      burning.current = true
      node.material = TANK_MATERIAL.wreck
      addFire(new THREE.Vector3(self.position.x, 0.9, self.position.z), 90, 1.2)
    }
  })

  return (
    <mesh ref={mesh} geometry={geometry} material={TANK_MATERIAL[self.team]} castShadow receiveShadow>
      <mesh ref={flash} geometry={FLASH_GEOMETRY} material={FLASH_MATERIAL} position={[0, MUZZLE.tank, UNIT_SPEC.tank.radius + 0.35]} scale={0.3} visible={false} />
    </mesh>
  )
}
