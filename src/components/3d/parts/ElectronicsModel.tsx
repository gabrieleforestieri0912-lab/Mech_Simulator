import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import type * as THREE from 'three'
import type { MechRig } from '@/sim/rig'
import type { ElectronicsPart, PaintDefinition } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { useWhip } from './motion'
import { SparkAnchor } from '../CircuitSparks'

interface ElectronicsModelProps {
  electronics: ElectronicsPart
  rig: MechRig
  palette: PaintDefinition
}

/**
 * Il gruppo sensori sul ponte dello scafo, dietro la cabina e fra i piloni:
 * un albero con l'antenna radar che gira (`mast`), una cupola radar (`dome`)
 * o due pannelli a schiera con la torretta del telemetro (`array`). Più il
 * radar vede lontano, più è grande.
 */
export function ElectronicsModel({ electronics, rig, palette }: ElectronicsModelProps) {
  const materials = useMechaMaterials(palette)
  const spin = useRef<THREE.Group>(null)
  const whips = useRef<THREE.Group>(null)
  useWhip(whips)
  const { deckY, depth, width } = rig.hull
  const size = 0.75 + electronics.sensorRange / 600

  useFrame((_, delta) => {
    if (spin.current) spin.current.rotation.y += delta * 1.6
  })

  return (
    <group name={`electronics-${electronics.id}`} position={[0, deckY, -depth * 0.26]} scale={size}>
      {/* Basamento con i connettori del bus di bordo. */}
      <RoundedBox args={[Math.min(0.9, width * 0.4), 0.14, 0.62]} radius={0.03} smoothness={2} position={[0, 0.07, 0]} material={materials.dark} castShadow />
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.16, -0.24]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel}>
          <cylinderGeometry args={[0.03, 0.03, 0.1, 10]} />
        </mesh>
      ))}
      {/* Spie del bus di bordo e i due connettori da cui può partire una scarica. */}
      {[-0.12, 0, 0.12].map((x, index) => (
        <mesh key={x} position={[x, 0.145, 0.31]} material={index === 1 ? materials.statusAmber : materials.statusGreen}>
          <sphereGeometry args={[0.022, 8, 6]} />
        </mesh>
      ))}
      <SparkAnchor position={[-0.28, 0.2, -0.3]} />
      <SparkAnchor position={[0.28, 0.2, -0.3]} />

      {electronics.style === 'mast' ? (
        <>
          <mesh position={[0, 0.6, 0]} material={materials.secondary} castShadow>
            <cylinderGeometry args={[0.05, 0.07, 0.9, 10]} />
          </mesh>
          <group ref={spin} position={[0, 1.08, 0]}>
            <Segment>
              <mesh material={materials.dark} castShadow>
                <boxGeometry args={[0.7, 0.12, 0.05]} />
              </mesh>
              <mesh position={[0, 0, 0.04]} material={materials.secondary}>
                <boxGeometry args={[0.62, 0.08, 0.02]} />
              </mesh>
            </Segment>
          </group>
          <mesh position={[0, 0.42, 0.12]} material={materials.lens}>
            <sphereGeometry args={[0.07, 14, 10]} />
          </mesh>
        </>
      ) : null}

      {electronics.style === 'dome' ? (
        <>
          <mesh position={[0, 0.16, 0]} material={materials.secondary} castShadow>
            <cylinderGeometry args={[0.36, 0.38, 0.08, 24]} />
          </mesh>
          <mesh position={[0, 0.2, 0]} material={materials.primary} castShadow>
            <sphereGeometry args={[0.34, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.36, 0.22]} material={materials.lens}>
            <sphereGeometry args={[0.06, 14, 10]} />
          </mesh>
        </>
      ) : null}

      {electronics.style === 'array' ? (
        <>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.2, 0.42, -0.05]} rotation={[0, side * 0.5, side * -0.08]}>
              <mesh material={materials.dark} castShadow>
                <boxGeometry args={[0.04, 0.5, 0.44]} />
              </mesh>
              {/* Elementi radianti della schiera. */}
              {[-0.15, -0.05, 0.05, 0.15].map((y) => (
                <mesh key={y} position={[side * 0.025, y, 0]} material={materials.secondary}>
                  <boxGeometry args={[0.012, 0.06, 0.38]} />
                </mesh>
              ))}
            </group>
          ))}
          {/* Torretta del telemetro laser, rivolta in avanti. */}
          <RoundedBox args={[0.22, 0.16, 0.26]} radius={0.03} smoothness={2} position={[0, 0.26, 0.24]} material={materials.secondary} castShadow />
          <mesh position={[0, 0.26, 0.38]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
            <cylinderGeometry args={[0.05, 0.05, 0.03, 16]} />
          </mesh>
        </>
      ) : null}

      {/* Antenne a frusta del collegamento dati: una per canale, fino a quattro. */}
      <group ref={whips}>
        <Segment>
      {Array.from({ length: Math.min(4, electronics.datalink) }, (_, k) => (
        <mesh key={k} position={[(k % 2 ? 1 : -1) * (0.3 + 0.05 * k), 0.5, -0.22 - 0.04 * k]} material={materials.dark}>
          <cylinderGeometry args={[0.008, 0.012, 0.75, 6]} />
        </mesh>
      ))}
        </Segment>
      </group>
    </group>
  )
}
