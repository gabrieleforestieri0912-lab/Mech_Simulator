import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { field, useFieldStore } from '@/field/fieldState'

/* ============================================================================
 * Paracadute del pilota espulso, visto da sotto
 * La calotta a spicchi arancio e bianchi sta sopra la testa del pilota, tenuta
 * da un fascio di funicelle che scendono alle bretelle; guardando in giù si
 * vedono le gambe che dondolano sopra la città. Tutto segue `field.eject`.
 * ========================================================================== */

const RADIUS = 3.6
/** Apertura della calotta dal polo, radianti: poco meno di una mezza sfera. */
const CAP = Math.PI * 0.42
/** Quanto sta sopra gli occhi il centro della sfera della calotta. */
const ABOVE = 5.6
const LINES = 14
const SUIT = '#4c4d3d'
const BOOT = '#1d1e1a'

let goreTexture: THREE.CanvasTexture | null = null
/** Spicchi alternati arancio e bianco, con le cuciture. */
function getGores(): THREE.CanvasTexture {
  if (goreTexture) return goreTexture
  const canvas = document.createElement('canvas')
  canvas.width = 14 * 16
  canvas.height = 8
  const ctx = canvas.getContext('2d')
  if (ctx) {
    for (let k = 0; k < 14; k += 1) {
      ctx.fillStyle = k % 2 === 0 ? '#e2661a' : '#e9e4d6'
      ctx.fillRect(k * 16, 0, 16, 8)
      ctx.fillStyle = 'rgba(40, 30, 20, 0.45)'
      ctx.fillRect(k * 16, 0, 1, 8)
    }
  }
  goreTexture = new THREE.CanvasTexture(canvas)
  goreTexture.colorSpace = THREE.SRGBColorSpace
  return goreTexture
}

export function PilotChute() {
  const phase = useFieldStore((state) => state.phase)
  const canopy = useRef<THREE.Group>(null)
  const legs = useRef<THREE.Group>(null)
  const lines = useMemo(() => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3))
    return geometry
  }, [])
  const lag = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, rawDelta) => {
    const eject = field.eject
    const open = eject.active ? eject.chute : 0
    const delta = Math.min(rawDelta, 0.1)
    const t = field.time - eject.at
    if (legs.current) {
      // Le gambe pendono sotto il pilota e dondolano; a bordo dell'elicottero non servono più.
      legs.current.visible = eject.active
      legs.current.position.copy(eject.pilot)
      legs.current.rotation.set(Math.sin(t * 1.7) * 0.12 - 0.15, eject.heading, Math.sin(t * 1.1) * 0.08, 'YXZ')
    }
    const group = canopy.current
    if (!group) return
    group.visible = open > 0.01
    if (!group.visible) return
    // La calotta resta un poco indietro rispetto al pilota: è lei che frena.
    lag.lerp(eject.pilot, 1 - Math.exp(-delta * 3.5))
    if (open < 0.05) lag.copy(eject.pilot)
    const breathe = 1 + Math.sin(t * 2.3) * 0.02
    const spread = (0.12 + 0.88 * open) * breathe
    const rise = 0.35 + 0.65 * open
    group.position.set(lag.x, eject.pilot.y + ABOVE, lag.z)
    group.rotation.set(Math.sin(t * 0.9) * 0.06, eject.heading, Math.cos(t * 0.7) * 0.05, 'YXZ')
    group.scale.set(spread, rise, spread)

    // Funicelle: dal bordo della calotta alle due bretelle sopra le spalle.
    const position = lines.attributes.position as THREE.BufferAttribute
    const rimY = RADIUS * Math.cos(CAP)
    const rim = RADIUS * Math.sin(CAP)
    for (let k = 0; k < LINES; k += 1) {
      const angle = (k / LINES) * Math.PI * 2
      // Coordinate del gruppo della calotta, che è già scalato: le bretelle vanno riportate in quella scala.
      const side = Math.cos(angle) > 0 ? 1 : -1
      position.setXYZ(k * 2, Math.cos(angle) * rim, rimY, Math.sin(angle) * rim)
      position.setXYZ(k * 2 + 1, (side * 0.28) / spread, (-ABOVE + 0.95) / rise, 0)
    }
    position.needsUpdate = true
  })

  // In combattimento c'è solo il lancio voluto: la calotta resta nascosta finché non parte.
  if (phase !== 'ejecting' && phase !== 'over' && phase !== 'combat') return null
  return (
    <>
      <group ref={canopy} visible={false}>
        <mesh>
          <sphereGeometry args={[RADIUS, 28, 8, 0, Math.PI * 2, 0, CAP]} />
          <meshLambertMaterial map={getGores()} side={THREE.DoubleSide} />
        </mesh>
        {/* Bordo rinforzato e foro di sfiato in cima */}
        <mesh position={[0, RADIUS * Math.cos(CAP), 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[RADIUS * Math.sin(CAP), 0.035, 5, 40]} />
          <meshLambertMaterial color="#5a4a36" />
        </mesh>
        <mesh position={[0, RADIUS - 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.32, 16]} />
          <meshBasicMaterial color="#20262b" side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={lines} frustumCulled={false}>
          <lineBasicMaterial color="#d8d4c8" />
        </lineSegments>
      </group>
      <group ref={legs} visible={false}>
        {/* Bretelle che salgono dalle spalle, e le gambe in tuta con gli stivali */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh position={[side * 0.28, 0.55, 0.02]}>
              <boxGeometry args={[0.05, 0.9, 0.02]} />
              <meshLambertMaterial color="#6b6348" />
            </mesh>
            <mesh position={[side * 0.16, -1.5, 0.3]} rotation={[-0.3, 0, 0]}>
              <capsuleGeometry args={[0.07, 0.8, 4, 10]} />
              <meshLambertMaterial color={SUIT} />
            </mesh>
            <mesh position={[side * 0.16, -2.05, 0.56]} rotation={[0.1, 0, 0]}>
              <boxGeometry args={[0.12, 0.13, 0.3]} />
              <meshLambertMaterial color={BOOT} />
            </mesh>
          </group>
        ))}
      </group>
    </>
  )
}
