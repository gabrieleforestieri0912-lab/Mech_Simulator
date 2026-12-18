import { useEffect, useMemo, useRef } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import jetUrl from '@/assets/models/jet.glb?inline'
import { sound } from '@/audio/engine'
import { JETS, jetPosition } from '@/field/airstrike'
import { field } from '@/field/fieldState'
import { WORLD_SCALE } from '@/lib/scale'
import type { Vec3 } from '@/types/mecha'

/* ============================================================================
 * Caccia in passaggio
 * Tre F-14 a grandezza vera (20 m di apertura), uno dietro l'altro. Qui si
 * disegnano soltanto: rotta, razzi e scia stanno in `field/airstrike`. Il
 * modello è già ridotto e colorato per vertice; gli ostili sono più scuri.
 * ========================================================================== */

useGLTF.preload(jetUrl)

/** Gli ugelli dei due motori, nel sistema del modello: metri, muso verso +Z. */
const NOZZLES: Array<[number, number, number]> = [
  [-1.35, -0.9, -9.3],
  [1.35, -0.9, -9.3]
]
const ALLY_TINT = '#ffffff'
const HOSTILE_TINT = '#8f6f66'

const here = new THREE.Vector3()
const ahead = new THREE.Vector3()
const before = new THREE.Vector3()
const roll = new THREE.Quaternion()
const FORWARD = new THREE.Vector3(0, 0, 1)

export function Jets() {
  const { scene } = useGLTF(jetUrl)
  const geometry = useMemo(() => {
    let found: THREE.BufferGeometry | null = null
    scene.traverse((node) => {
      if (!found && (node as THREE.Mesh).isMesh) found = (node as THREE.Mesh).geometry
    })
    return found as THREE.BufferGeometry | null
  }, [scene])
  const material = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true }), [])
  const flame = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffa64a', transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), [])
  const cone = useMemo(() => new THREE.ConeGeometry(0.42, 2.6, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.3), [])
  const nodes = useRef<Array<THREE.Group | null>>([])
  const heard = useRef({ distance: 0, on: false })

  useEffect(
    () => () => {
      sound.setJets(null)
      material.dispose()
      flame.dispose()
      cone.dispose()
    },
    [material, flame, cone]
  )

  useFrame(({ camera }, delta) => {
    const flight = field.air.flight
    if (!flight) {
      for (const node of nodes.current) if (node) node.visible = false
      if (heard.current.on) {
        heard.current.on = false
        sound.setJets(null)
      }
      return
    }
    material.color.set(flight.side === 'hostile' ? HOSTILE_TINT : ALLY_TINT)
    // La fiamma dei postbruciatori trema appena.
    flame.opacity = 0.75 + Math.sin(field.time * 43) * 0.15
    for (let index = 0; index < JETS; index += 1) {
      const node = nodes.current[index]
      if (!node) continue
      jetPosition(flight, index, field.time, here)
      jetPosition(flight, index, field.time + 0.08, ahead)
      jetPosition(flight, index, field.time - 0.08, before)
      node.visible = true
      node.position.copy(here)
      node.lookAt(ahead)
      // Si inclina dalla parte verso cui sta scivolando.
      const slip = (ahead.x - 2 * here.x + before.x) * flight.direction.z - (ahead.z - 2 * here.z + before.z) * flight.direction.x
      node.quaternion.multiply(roll.setFromAxisAngle(FORWARD, THREE.MathUtils.clamp(slip * 40, -0.5, 0.5) + Math.sin(field.time * 0.8 + index * 2) * 0.05))
    }
    // Il rombo viene dalla macchina di mezzo; il tono sale finché si avvicina e cala quando è passata.
    jetPosition(flight, 1, field.time, here)
    const distance = here.distanceTo(camera.position)
    const closing = heard.current.on && delta > 0 ? (heard.current.distance - distance) / delta / 58 : 0
    heard.current = { distance, on: true }
    sound.setJets(here.toArray() as Vec3, closing)
  })

  if (!geometry) return null
  return (
    <>
      {Array.from({ length: JETS }, (_, index) => (
        <group
          key={index}
          ref={(node) => {
            nodes.current[index] = node
          }}
          visible={false}
        >
          <group scale={1 / WORLD_SCALE}>
            <mesh geometry={geometry} material={material} frustumCulled={false} />
            {NOZZLES.map((position, k) => (
              <mesh key={k} geometry={cone} material={flame} position={position} />
            ))}
          </group>
        </group>
      ))}
    </>
  )
}
