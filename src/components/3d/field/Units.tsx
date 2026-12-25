import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import soldierUrl from '@/assets/models/soldier.glb?inline'
import { field, useFieldStore } from '@/field/fieldState'
import { CREW_ID, emplacements } from '@/field/emplacements'
import { MUZZLE, type UnitState } from '@/field/units'
import { clothMaterial } from '../surfaces'
import { FIGURE_SCALE } from '../figures'

/* ============================================================================
 * Soldati e carri armati, da vedere
 * Modelli del progetto (`tools/modelli/blender/persone.py` e `veicoli.py`).
 * I soldati hanno lo scheletro e la camminata del modello; alleati e nemici si
 * distinguono per una tinta. Chi cade resta a terra, il carro distrutto brucia.
 * ========================================================================== */

useGLTF.preload(soldierUrl)

const TINT = { ally: new THREE.Color('#a9bcd4'), enemy: new THREE.Color('#d0a596') }
/** Bocca del cannone davanti al centro del carro, unità. */
const TANK_MUZZLE = 2.1

/** Quanto resta accesa la vampata di un colpo, secondi. */
const FLASH_TIME = 0.07
const FLASH_MATERIAL = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
const FLASH_GEOMETRY = new THREE.SphereGeometry(1, 8, 6)

/** La bocca della carabina nella posa di riposo del modello, metri: la vampata segue l'osso del petto. */
const MUZZLE_AT = new THREE.Vector3(-0.09, 1.257, 0.92)

export function Units() {
  const phase = useFieldStore((state) => state.phase)
  // Le missioni cambiano i reparti: una chiave per partita basta a rimontarli.
  const roster = useFieldStore((state) => state.roster)
  useFrame(({ camera }) => {
    view.frustum.setFromProjectionMatrix(view.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  })
  const crews = emplacements.list.flatMap((gun) => gun.crew ?? [])
  if (phase === 'idle' || field.units.length + crews.length === 0) return null
  return (
    <Suspense fallback={null}>
      <group key={`${roster}-${field.units[0]?.id}`}>
        {field.units.map((self) => (self.kind === 'soldier' ? <Soldier key={self.id} self={self} /> : <TankFlash key={self.id} self={self} />))}
        {crews.map((self) => <Soldier key={self.id} self={self} />)}
      </group>
    </Suspense>
  )
}

/** Oltre il corpo in posa: braccia e gambe in cammino restano dentro la sfera. */
const REACH = 1.5

const soldierMaterial = (team: UnitState['team']) => clothMaterial(TINT[team])
const SOLDIER_MATERIAL = { ally: soldierMaterial('ally'), enemy: soldierMaterial('enemy') }

/** `visible` ferma il disegno, non le matrici: qui chi è nascosto non le ricalcola. */
function shownMatrixWorld(this: THREE.Object3D, force?: boolean): void {
  if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force)
}

/** Ciò che la camera inquadra, con un margine perché le ombre di chi è appena fuori restino. Calcolato una volta a fotogramma. */
const view = { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), sphere: new THREE.Sphere(new THREE.Vector3(), 8) }

function Soldier({ self }: { self: UnitState }) {
  const { scene, animations } = useGLTF(soldierUrl)
  const { body, mixer, flash } = useMemo(() => {
    const copy = cloneSkinned(scene)
    copy.updateMatrixWorld(true)
    copy.traverse((child) => {
      const mesh = child as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      mesh.material = SOLDIER_MATERIAL[self.team]
      mesh.castShadow = true
      mesh.computeBoundingSphere()
      mesh.boundingSphere.radius *= REACH
    })
    const flash = new THREE.Mesh(FLASH_GEOMETRY, FLASH_MATERIAL)
    flash.scale.setScalar(0.07)
    flash.visible = false
    const chest = copy.getObjectByName('chest')
    if (chest) {
      flash.position.copy(chest.worldToLocal(MUZZLE_AT.clone()))
      chest.add(flash)
    }
    const mixer = new THREE.AnimationMixer(copy)
    if (animations[0]) mixer.clipAction(animations[0]).play()
    // Ognuno con il suo passo: non marciano tutti allo stesso tempo.
    mixer.setTime(Math.random() * 3)
    if (self.id >= CREW_ID) {
      // Il servente sta fermo: il punto del passo in cui i due piedi sono più vicini.
      const [a, b] = ['footL', 'footR'].map((name) => copy.getObjectByName(name))
      const apart = (t: number) => {
        mixer.setTime(t)
        copy.updateMatrixWorld(true)
        return a && b ? a.getWorldPosition(new THREE.Vector3()).distanceTo(b.getWorldPosition(new THREE.Vector3())) : 0
      }
      const times = Array.from({ length: 24 }, (_, k) => (k / 24) * (animations[0]?.duration ?? 1))
      mixer.setTime(times.reduce((best, t) => (apart(t) < apart(best) ? t : best)))
    }
    return { body: copy, mixer, flash }
  }, [scene, animations, self.team])
  const root = useRef<THREE.Group>(null)
  const fallen = useRef(0)

  useFrame((_, rawDelta) => {
    const group = root.current
    if (!group) return
    const delta = Math.min(rawDelta, 0.1)
    group.position.copy(self.position)
    // Fuori campo lo scheletro non si aggiorna nemmeno.
    view.sphere.center.set(self.position.x, self.position.y + 1, self.position.z)
    group.visible = view.frustum.intersectsSphere(view.sphere)
    flash.visible = self.alive && field.time - self.shotAt < FLASH_TIME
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

/** Il carro lo disegna `Fleet.tsx`, con gli altri uguali; qui resta la vampa del suo cannone. */
function TankFlash({ self }: { self: UnitState }) {
  const flash = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const node = flash.current
    if (!node) return
    node.visible = self.alive && field.time - self.shotAt < FLASH_TIME * 2
    if (node.visible) node.position.set(self.position.x + Math.sin(self.heading) * TANK_MUZZLE, MUZZLE.tank, self.position.z + Math.cos(self.heading) * TANK_MUZZLE)
  })
  return <mesh ref={flash} geometry={FLASH_GEOMETRY} material={FLASH_MATERIAL} scale={0.3} visible={false} />
}
