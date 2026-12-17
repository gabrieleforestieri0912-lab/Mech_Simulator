import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { getBayLayout } from '@/data/bays'
import { CABLE_LENGTH, dropPose, field, useFieldStore } from '@/field/fieldState'
import { useHangarStore } from '@/store/useHangarStore'
import { Loft } from '../parts/Armor'

/* ============================================================================
 * Elicottero da trasporto pesante a due rotori in tandem
 * Fusoliera lunga con il muso vetrato, rotore anteriore su una torretta bassa
 * e posteriore su un pilone alto, carrello fisso a quattro ruote, serbatoi
 * laterali. Dal gancio ventrale scendono due cavi fino alle spalle del mech.
 * Disegno originale; misure da elicottero pesante reale (circa 16 m di
 * fusoliera, rotori da 18 m).
 * ========================================================================== */

const OLIVE = '#4c5339'
const OLIVE_DARK = '#353a29'
const GLASS = '#1f2a30'
const STEEL = '#2b2e30'
const BLADE = '#1d1f20'
const FUSELAGE = 16
const ROTOR_RADIUS = 9
/** Giri del rotore: circa 225 al minuto. */
const ROTOR_SPEED = 23
/** Secondi in cui l'elicottero si allontana dopo lo sgancio. */
const DEPARTURE_SECONDS = 9

function Rotor({ position, direction }: { position: [number, number, number]; direction: 1 | -1 }) {
  const ref = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += ROTOR_SPEED * delta * direction
  })
  return (
    <group position={position}>
      <mesh>
        <cylinderGeometry args={[0.35, 0.45, 0.6, 12]} />
        <meshStandardMaterial color={STEEL} roughness={0.5} metalness={0.6} />
      </mesh>
      <group ref={ref}>
        {[0, 1, 2].map((k) => (
          <mesh key={k} rotation={[0, (k / 3) * Math.PI * 2, 0.02]} position={[0, 0.25, 0]}>
            <boxGeometry args={[0.55, 0.06, ROTOR_RADIUS * 2]} />
            <meshStandardMaterial color={BLADE} roughness={0.7} />
          </mesh>
        ))}
      </group>
      {/* Disco del rotore in moto: una velatura appena percettibile, niente alone. */}
      <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[ROTOR_RADIUS, 40]} />
        <meshBasicMaterial color="#101112" transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function Airframe() {
  return (
    <group>
      {/* Fusoliera: sezione quasi rettangolare a spigoli arrotondati, che si stringe in coda. */}
      <Loft
        roundness={3.2}
        position={[0, 0, -FUSELAGE / 2]}
        stations={[
          { at: 0, width: 2.6, height: 2.4, lift: 0.6 },
          { at: 1.2, width: 3.6, height: 3.6, lift: 0.2 },
          { at: FUSELAGE - 3.2, width: 3.7, height: 3.7 },
          { at: FUSELAGE - 1.2, width: 3.3, height: 3.2, lift: -0.15 },
          { at: FUSELAGE, width: 2.4, height: 2.2, lift: -0.4 }
        ]}
        material={new THREE.MeshStandardMaterial({ color: OLIVE, roughness: 0.75, metalness: 0.2 })}
      />
      {/* Muso vetrato */}
      <mesh position={[0, 0.45, FUSELAGE / 2 - 0.7]} scale={[1.55, 1.05, 1.2]}>
        <sphereGeometry args={[1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={GLASS} roughness={0.15} metalness={0.5} />
      </mesh>
      {/* Torretta del rotore anteriore e pilone posteriore */}
      <mesh position={[0, 2.3, FUSELAGE / 2 - 3.2]}>
        <boxGeometry args={[1.6, 1.0, 2.8]} />
        <meshStandardMaterial color={OLIVE_DARK} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.9, -FUSELAGE / 2 + 1.8]} rotation={[0.12, 0, 0]}>
        <boxGeometry args={[1.8, 2.6, 3.2]} />
        <meshStandardMaterial color={OLIVE} roughness={0.75} metalness={0.2} />
      </mesh>
      {/* Gondole dei motori ai lati del pilone */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 1.3, 3.2, -FUSELAGE / 2 + 2.2]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.45, 0.4, 2.6, 14]} />
          <meshStandardMaterial color={OLIVE_DARK} roughness={0.7} />
        </mesh>
      ))}
      {/* Serbatoi laterali e carrello */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 2.05, -1.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <capsuleGeometry args={[0.55, FUSELAGE * 0.45, 6, 12]} />
            <meshStandardMaterial color={OLIVE} roughness={0.75} metalness={0.2} />
          </mesh>
          {[-1, 1].map((end) => (
            <group key={end} position={[side * 1.9, -2.2, end * FUSELAGE * 0.3]}>
              <mesh>
                <cylinderGeometry args={[0.08, 0.08, 1.2, 6]} />
                <meshStandardMaterial color={STEEL} />
              </mesh>
              <mesh position={[0, -0.6, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.38, 0.38, 0.3, 14]} />
                <meshStandardMaterial color="#161718" roughness={0.9} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* Gancio ventrale */}
      <mesh position={[0, -1.95, 0]}>
        <boxGeometry args={[0.6, 0.4, 0.8]} />
        <meshStandardMaterial color={STEEL} />
      </mesh>
      <Rotor position={[0, 3.0, FUSELAGE / 2 - 3.2]} direction={1} />
      <Rotor position={[0, 4.4, -FUSELAGE / 2 + 1.6]} direction={-1} />
    </group>
  )
}

/** Un cavo teso fra due punti del mondo, aggiornato a ogni fotogramma. */
function Cable({ cable }: { cable: { from: THREE.Vector3; to: THREE.Vector3 } }) {
  const ref = useRef<THREE.Mesh>(null)
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const direction = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    direction.subVectors(cable.to, cable.from)
    const length = direction.length()
    mesh.position.copy(cable.from).addScaledVector(direction, 0.5)
    mesh.scale.set(1, Math.max(0.01, length), 1)
    mesh.quaternion.setFromUnitVectors(up, direction.normalize())
  })
  return (
    <mesh ref={ref}>
      <cylinderGeometry args={[0.035, 0.035, 1, 5]} />
      <meshStandardMaterial color="#1a1b1c" roughness={0.6} metalness={0.5} />
    </mesh>
  )
}

/**
 * Elicottero dello sgancio. Segue la stessa traiettoria del mech appeso
 * (`dropPose`): arriva, si ferma sulla piazzola, cala il carico e, a cavi
 * sganciati, riprende quota e se ne va.
 */
export function Helicopter() {
  const phase = useFieldStore((state) => state.phase)
  const activeBay = useHangarStore((state) => state.activeBay)
  const group = useRef<THREE.Group>(null)
  const cables = useMemo(
    () => [
      { from: new THREE.Vector3(), to: new THREE.Vector3() },
      { from: new THREE.Vector3(), to: new THREE.Vector3() }
    ],
    []
  )
  const pose = useMemo(() => new THREE.Vector3(), [])
  const releasedAt = useRef(-1)
  const cablesGroup = useRef<THREE.Group>(null)

  useFrame(() => {
    const node = group.current
    if (!node) return
    const layout = getBayLayout(activeBay)
    const rig = field.playerRig
    const mechHeight = field.playerRig ? rig?.height ?? 6 : 6
    if (phase === 'drop') {
      releasedAt.current = -1
      dropPose(field.drop.progress, layout.yaw, pose)
    } else {
      if (releasedAt.current < 0) releasedAt.current = field.time
      const t = field.time - releasedAt.current
      // Risale e se ne va in avanti, accelerando.
      pose.set(Math.sin(layout.yaw) * t * t * 1.6, t * 3 + t * t * 0.35, Math.cos(layout.yaw) * t * t * 1.6)
    }
    const base = node.position.set(layout.position[0] + pose.x, pose.y + mechHeight + CABLE_LENGTH + 2.2, layout.position[2] + pose.z)
    node.rotation.set(phase === 'drop' && field.drop.progress < 0.3 ? 0.08 : phase === 'drop' ? 0 : -0.12, layout.yaw, 0)
    node.visible = phase === 'drop' || field.time - releasedAt.current < DEPARTURE_SECONDS
    // Cavi: dal gancio alle due spalle del carico; dopo lo sgancio pendono e salgono con l'elicottero.
    const hookY = base.y - 2.15
    const shoulder = (rig?.hull.width ?? 2) / 2
    const c = Math.cos(layout.yaw)
    const s = Math.sin(layout.yaw)
    cables.forEach((cable, index) => {
      const side = index === 0 ? -1 : 1
      cable.from.set(base.x, hookY, base.z)
      if (phase === 'drop') {
        cable.to.set(layout.position[0] + pose.x + side * shoulder * c, pose.y + mechHeight - 0.4, layout.position[2] + pose.z - side * shoulder * s)
      } else {
        cable.to.set(base.x + side * 0.6 * c, hookY - CABLE_LENGTH * 0.8, base.z - side * 0.6 * s)
      }
    })
    if (cablesGroup.current) cablesGroup.current.visible = node.visible
  })

  if (phase === 'idle') return null
  return (
    <>
      <group ref={group}>
        <Airframe />
      </group>
      <group ref={cablesGroup}>
        {cables.map((cable, index) => (
          <Cable key={index} cable={cable} />
        ))}
      </group>
    </>
  )
}
