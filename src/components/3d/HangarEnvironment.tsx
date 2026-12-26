import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getStencilTexture } from '@/lib/textures'
import { useHangarStore } from '@/store/useHangarStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { useHangarModel } from './hangarModel'
import { BACK, behindBackWall } from './hangarShell'
import { StationExterior } from './StationExterior'

/* ============================================================================
 * Hangar di manutenzione
 * Un capannone di 64 × 80 unità, alto 17: lamiera grecata su zoccolo di
 * cemento, capriate, carroponte, piazzali di container, cabina di controllo e
 * torri di servizio accanto alle baie. Un'unità vale 3,3 metri: è lungo
 * duecentosessanta metri e alto cinquantasei, quanto serve a un Titan di trenta.
 * Tutto è modellato, dipinto e illuminato in Blender (`tools/modelli/blender/
 * hangar.py`): qui si decide solo che cosa si vede e in che ordine.
 * ========================================================================== */

/** Scritta con il nome dell'hangar, larga quattro volte l'altezza come la sua texture, sulla lastra `insegna`. */
const SIGN_WIDTH = 7.2
const SIGN_Y = 11.35
const WHITE = '#dcd8cc'
/** Più vicine di così all'occhio, unità, le torri coprirebbero la scena: girando attorno all'hangar si tolgono. */
const TOWER_CLEAR = 15
const TOWERS = ['torre-1', 'torre-2', 'torre-4', 'torre-5', 'torre-t1', 'torre-t2']

/*
 * Ordine di disegno. Le geometrie fuse hanno tutte l'origine nello stesso
 * punto, quindi three.js non sa quale sta davanti: senza un ordine esplicito
 * il pavimento e le pareti venivano disegnati prima di ciò che li copre, e la
 * scheda video colorava milioni di pixel poi nascosti. Mecha e arredi vanno
 * per primi, guscio e pavimento per ultimi: i pixel coperti vengono scartati
 * dal test di profondità.
 */
const FURNITURE = 1
const SHELL = 2
const BACKDROP = 3

/** Il nome dell'hangar, sulla lastra appesa nel vano del portone: più in alto lo coprono le barre dell'interfaccia. */
function HangarSign() {
  const name = useSettingsStore((state) => state.hangarName)
  const { shape, materials } = useHangarModel()
  if (!name) return null
  return (
    <>
      <mesh geometry={shape('insegna')} material={materials.metal} renderOrder={SHELL} />
      <mesh position={[0, SIGN_Y, BACK + 1.02]} renderOrder={BACKDROP}>
        <planeGeometry args={[SIGN_WIDTH, SIGN_WIDTH / 4]} />
        <meshBasicMaterial map={getStencilTexture(name.toUpperCase(), WHITE)} transparent depthWrite={false} />
      </mesh>
    </>
  )
}

/** Una torre: sparisce quando la camera, girando attorno all'hangar, le passa accanto. */
function Tower({ name }: { name: string }) {
  const { shape, materials } = useHangarModel()
  const geometry = shape(name)
  const at = useMemo(() => {
    geometry.computeBoundingBox()
    return geometry.boundingBox!.getCenter(new THREE.Vector3())
  }, [geometry])
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(({ camera }) => {
    if (mesh.current) mesh.current.visible = Math.hypot(camera.position.x - at.x, camera.position.z - at.z) > TOWER_CLEAR
  })
  return <mesh ref={mesh} geometry={geometry} material={materials.metal} castShadow renderOrder={FURNITURE} />
}

export function HangarEnvironment() {
  const { shape, materials } = useHangarModel()
  const station = useHangarStore((state) => state.cameraMode === 'station')
  // Il giro della panoramica esce dal fondo: da lì la parete si toglie, e si guarda dentro come in uno spaccato.
  const back = useRef<THREE.Group>(null)
  useFrame(({ camera }) => {
    if (back.current) back.current.visible = !behindBackWall(camera)
  })

  return (
    <group name="hangar">
      <mesh geometry={shape('pavimento')} material={materials.floor} receiveShadow renderOrder={BACKDROP} />
      <mesh geometry={shape('vernice')} material={materials.paint} receiveShadow renderOrder={BACKDROP} />
      <mesh geometry={shape('pareti')} material={materials.wall} renderOrder={BACKDROP} />
      <StationExterior />
      <group ref={back}>
        <mesh geometry={shape('parete-fondo')} material={materials.backWall} receiveShadow renderOrder={BACKDROP} />
        <mesh geometry={shape('fondo')} material={materials.metal} renderOrder={SHELL} />
        <HangarSign />
      </group>
      {/* Nella vista della stazione il tetto si toglie: si guardano le baie dall'alto. */}
      <group visible={!station}>
        <mesh geometry={shape('tetto')} material={materials.metal} renderOrder={SHELL} />
        <mesh geometry={shape('lampade')} renderOrder={SHELL}>
          <meshBasicMaterial color="#fff1d6" toneMapped={false} />
        </mesh>
      </group>
      <mesh geometry={shape('arredi')} material={materials.metal} castShadow renderOrder={FURNITURE} />
      {TOWERS.map((name) => (
        <Tower key={name} name={name} />
      ))}
    </group>
  )
}
