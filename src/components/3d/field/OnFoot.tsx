import { Suspense, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { field, useFieldStore } from '@/field/fieldState'
import { RIFLE } from '@/field/infantry'
import { fireBus } from '@/lib/events'
import { getGlowTexture } from '@/lib/textures'
import { FIGURE_SCALE, PILOT_PALETTE, paintFigure } from '../figures'
import { usePilotPoses } from '../pilotPoses'

/* ============================================================================
 * Il pilota a piedi, da vedere
 * In prima persona la carabina di bordo in basso a destra, con la sua vampa; in
 * terza persona il pilota intero (il modello di `pilotPoses.ts`), che corre e si
 * gira con lo sguardo. Qui parte anche il colpo: dalla volata, lungo lo sguardo.
 * ========================================================================== */

/** Dove sta la carabina rispetto agli occhi, in prima persona: in basso a destra, avanti. */
const HOLD = new THREE.Vector3(0.07, -0.07, 0.22)
/** Dispersione dei colpi, radianti: poca, è un'arma da spalla. */
const SPREAD = 0.006
const RIFLE_MATERIAL = new THREE.MeshLambertMaterial({ color: '#2b2e30' })
const RIFLE_TRIM = new THREE.MeshLambertMaterial({ color: '#4a4f44' })
const PILOT_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true })

export function OnFoot() {
  const phase = useFieldStore((state) => state.phase)
  if (phase !== 'combat') return null
  return (
    <Suspense fallback={null}>
      <FootBody />
      <Rifle />
    </Suspense>
  )
}

/** Il pilota intero, visto in terza persona. */
function FootBody() {
  const poses = usePilotPoses()
  const geometry = useMemo(() => paintFigure(poses.fermo, PILOT_PALETTE), [poses])
  const ref = useRef<THREE.Mesh>(null)
  const stride = useRef(0)
  useFrame((_, delta) => {
    const mesh = ref.current
    if (!mesh) return
    const foot = field.foot
    mesh.visible = foot.active && field.view !== 'cockpit'
    if (!mesh.visible) return
    stride.current += foot.speed > 0 ? delta * 9 : 0
    mesh.position.set(foot.position.x, Math.abs(Math.sin(stride.current)) * 0.012, foot.position.z)
    mesh.rotation.set(foot.speed > 0 ? 0.08 : 0, foot.heading + field.look.yaw, 0)
  })
  return <mesh ref={ref} geometry={geometry} material={PILOT_MATERIAL} scale={FIGURE_SCALE} visible={false} castShadow />
}

/** La carabina in prima persona, e il fuoco. */
function Rifle() {
  const camera = useThree((state) => state.camera)
  const group = useRef<THREE.Group>(null)
  const flash = useRef<THREE.Sprite>(null)
  const kick = useRef(0)
  const scratch = useMemo(() => ({ muzzle: new THREE.Vector3(), forward: new THREE.Vector3(), offset: new THREE.Vector3() }), [])

  useFrame((_, delta) => {
    const foot = field.foot
    const node = group.current
    if (!node) return
    node.visible = foot.active && foot.hp > 0 && field.view === 'cockpit'
    kick.current = Math.max(0, kick.current - delta * 12)
    if (flash.current) {
      flash.current.visible = kick.current > 0.4
      flash.current.scale.setScalar(0.02 + kick.current * 0.03)
    }
    if (!foot.active || foot.hp <= 0) return
    // In prima persona la carabina segue la testa; il colpo parte comunque dagli occhi.
    node.position.copy(camera.position).add(scratch.offset.copy(HOLD).setZ(-HOLD.z + kick.current * 0.02).applyQuaternion(camera.quaternion))
    node.quaternion.copy(camera.quaternion)

    if (!foot.trigger || foot.reloadUntil > 0 || field.time < foot.nextShot) return
    if (foot.ammo <= 0) {
      if (foot.reserve > 0) foot.reloadUntil = field.time + RIFLE.reload
      return
    }
    foot.ammo -= 1
    foot.nextShot = field.time + 1 / RIFLE.rate
    kick.current = 1
    camera.getWorldDirection(scratch.forward)
    scratch.forward.x += (Math.random() - 0.5) * 2 * SPREAD
    scratch.forward.y += (Math.random() - 0.5) * 2 * SPREAD
    scratch.forward.normalize()
    scratch.muzzle.copy(camera.position).addScaledVector(scratch.forward, 0.3)
    fireBus.emit({
      bayId: 1,
      origin: scratch.muzzle.toArray() as [number, number, number],
      velocity: scratch.forward.clone().multiplyScalar(RIFLE.speed).toArray() as [number, number, number],
      gravityScale: 1,
      damage: RIFLE.damage,
      momentum: 12,
      color: RIFLE.color,
      size: 0.12,
      kind: 'ballistic',
      owner: 'player',
      support: true
    })
  })

  // Carabina compatta: castello, canna, caricatore, calcio e mirino. In unità della scena (1 = 3,3 m).
  return (
    <group ref={group} visible={false}>
      <mesh material={RIFLE_MATERIAL} position={[0, 0, -0.04]}>
        <boxGeometry args={[0.012, 0.018, 0.12]} />
      </mesh>
      <mesh material={RIFLE_MATERIAL} position={[0, 0.004, -0.13]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0035, 0.0035, 0.1, 8]} />
      </mesh>
      <mesh material={RIFLE_TRIM} position={[0, -0.018, -0.05]} rotation={[0.25, 0, 0]}>
        <boxGeometry args={[0.009, 0.03, 0.014]} />
      </mesh>
      <mesh material={RIFLE_TRIM} position={[0, -0.004, 0.035]}>
        <boxGeometry args={[0.01, 0.022, 0.05]} />
      </mesh>
      <mesh material={RIFLE_MATERIAL} position={[0, 0.013, -0.03]}>
        <boxGeometry args={[0.006, 0.008, 0.03]} />
      </mesh>
      <sprite ref={flash} position={[0, 0.004, -0.19]} visible={false}>
        <spriteMaterial map={getGlowTexture()} color={RIFLE.color} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  )
}
