import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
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

/**
 * Carabina del soldato: forme semplici, in metri, appesa al petto e puntata avanti.
 * Il modello cammina senza arma; questa la porta a tracolla, pronta al tiro.
 */
function makeCarbine(): THREE.Group {
  const metal = new THREE.MeshLambertMaterial({ color: '#2b2e33' })
  const group = new THREE.Group()
  const part = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal)
    mesh.position.set(x, y, z)
    group.add(mesh)
  }
  part(0.05, 0.09, 0.42, 0, 0, 0.05) // castello
  part(0.025, 0.025, 0.3, 0, 0.015, 0.4) // canna
  part(0.045, 0.12, 0.05, 0, -0.09, 0.08) // caricatore
  part(0.04, 0.08, 0.18, 0, -0.03, -0.24) // calcio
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
  if (phase === 'idle' || field.units.length === 0) return null
  return (
    <Suspense fallback={null}>
      <group key={`${roster}-${field.units[0]?.id}`}>
        {field.units.map((self) => (self.kind === 'soldier' ? <Soldier key={self.id} self={self} /> : <Tank key={self.id} self={self} />))}
      </group>
    </Suspense>
  )
}

function Soldier({ self }: { self: UnitState }) {
  const { scene, animations } = useGLTF(soldierUrl)
  const { body, mixer, flash } = useMemo(() => {
    const copy = cloneSkinned(scene)
    copy.traverse((child) => {
      const mesh = child as THREE.SkinnedMesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.frustumCulled = false
      const material = (mesh.material as THREE.MeshStandardMaterial).clone()
      material.color.multiply(TINT[self.team])
      mesh.material = material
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
    <group ref={root}>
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
