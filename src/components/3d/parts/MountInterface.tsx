import type { PaintDefinition } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Bolt, Cable } from './Greebles'

export type MountSize = 'light' | 'medium' | 'heavy'

const MOUNT_SCALE: Record<MountSize, number> = { light: 0.85, medium: 1, heavy: 1.15 }
/** Fori della corona di bulloni: uno ogni 45°. */
const BOLT_ANGLES = Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2 + Math.PI / 8)
/** Quota della faccia d'appoggio: l'arma ci poggia sopra con il fondo del corpo. */
const SEAT_Y = -0.17

interface MountInterfaceProps {
  palette: PaintDefinition
  size?: MountSize
  /** Con l'arma montata i tubi e il connettore sono innestati: niente tappi. */
  loaded: boolean
}

/**
 * Interfaccia d'attacco standard tra mecha e arma: flangia con corona di
 * bulloni, innesto rapido centrale con collare di bloccaggio, connettore
 * di potenza e dati, due tubi idraulici. È la stessa per tutte le armi, che
 * per questo si scambiano. Senza arma resta a vista, con i tappi gialli
 * sugli innesti.
 */
export function MountInterface({ palette, size = 'medium', loaded }: MountInterfaceProps) {
  const materials = useMechaMaterials(palette)
  return (
    <group position={[0, SEAT_Y, 0.16]} scale={MOUNT_SCALE[size]}>
      {/* Flangia e corona di bulloni */}
      <mesh position={[0, -0.03, 0]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.25, 0.27, 0.06, 24]} />
      </mesh>
      <mesh position={[0, 0.005, 0]} material={materials.steel}>
        <cylinderGeometry args={[0.235, 0.235, 0.012, 24]} />
      </mesh>
      {BOLT_ANGLES.map((angle) => (
        <Bolt key={angle} position={[Math.cos(angle) * 0.195, 0.02, Math.sin(angle) * 0.195]} material={materials.dark} scale={0.022} />
      ))}
      {/* Innesto rapido con collare */}
      <mesh position={[0, 0.04, 0]} material={materials.steel}>
        <cylinderGeometry args={[0.065, 0.075, 0.07, 16]} />
      </mesh>
      <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
        <torusGeometry args={[0.09, 0.014, 6, 18]} />
      </mesh>
      {/* Connettore di potenza e dati, sul retro */}
      <group position={[0.13, 0.02, -0.2]}>
        <mesh material={materials.dark}>
          <boxGeometry args={[0.12, 0.06, 0.09]} />
        </mesh>
        {[-0.03, 0, 0.03].map((x) => (
          <mesh key={x} position={[x, 0.035, 0]} material={materials.steel}>
            <cylinderGeometry args={[0.008, 0.008, 0.02, 6]} />
          </mesh>
        ))}
        {!loaded && (
          <mesh position={[0, 0.04, 0.0]} material={materials.accent}>
            <boxGeometry args={[0.1, 0.014, 0.07]} />
          </mesh>
        )}
      </group>
      {/* Tubi idraulici di mandata e ritorno */}
      {[-0.08, -0.16].map((x) => (
        <group key={x}>
          <Cable
            points={[
              [x, 0.01, -0.18],
              [x - 0.02, -0.08, -0.26],
              [x - 0.04, -0.2, -0.24]
            ]}
            material={materials.rubber}
            radius={0.018}
            segments={10}
          />
          <mesh position={[x, 0.025, -0.18]} material={loaded ? materials.steel : materials.accent}>
            <cylinderGeometry args={[0.026, 0.026, 0.04, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
