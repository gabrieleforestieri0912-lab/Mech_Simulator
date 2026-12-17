import { RoundedBox } from '@react-three/drei'
import type { MaterialId } from '@/lib/production'

/* ============================================================================
 * Campioni dei materiali
 * Un oggetto riconoscibile per ognuno dei cinque materiali d'officina: lamiere
 * e una trave d'acciaio, lingotti di titanio, una scheda elettronica, un
 * cilindro idraulico, un pacco di celle. Servono solo allo studio delle
 * anteprime.
 * ========================================================================== */

export function MaterialSample({ material }: { material: MaterialId }) {
  if (material === 'steel') return <Steel />
  if (material === 'titanium') return <Titanium />
  if (material === 'electronics') return <Electronics />
  if (material === 'actuators') return <Actuator />
  return <Cells />
}

function Steel() {
  return (
    <group rotation={[0, 0.5, 0]}>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[k * 0.03, 0.05 + k * 0.1, k * 0.04]}>
          <boxGeometry args={[1.6, 0.08, 1.0]} />
          <meshStandardMaterial color={k % 2 ? '#7f848a' : '#8b9096'} metalness={0.85} roughness={0.5} />
        </mesh>
      ))}
      {/* Trave a doppio T appoggiata sopra. */}
      <group position={[0, 0.62, 0.05]} rotation={[0, 0.25, 0]}>
        <mesh position={[0, 0.16, 0]}>
          <boxGeometry args={[1.9, 0.03, 0.26]} />
          <meshStandardMaterial color="#6e7378" metalness={0.8} roughness={0.55} />
        </mesh>
        <mesh>
          <boxGeometry args={[1.9, 0.3, 0.035]} />
          <meshStandardMaterial color="#6e7378" metalness={0.8} roughness={0.55} />
        </mesh>
        <mesh position={[0, -0.16, 0]}>
          <boxGeometry args={[1.9, 0.03, 0.26]} />
          <meshStandardMaterial color="#6e7378" metalness={0.8} roughness={0.55} />
        </mesh>
      </group>
    </group>
  )
}

function Titanium() {
  const ingots: Array<[number, number, number, number]> = [
    [-0.36, 0.11, 0, 0],
    [0.36, 0.11, 0, 0],
    [0, 0.33, 0, 0.04],
    [0, 0.11, 0.62, 0],
    [0.36, 0.11, 0.62, 0]
  ]
  return (
    <group rotation={[0, -0.4, 0]}>
      {ingots.map(([x, y, z, r], index) => (
        <RoundedBox key={index} args={[0.66, 0.22, 0.5]} radius={0.05} smoothness={3} position={[x, y, z - 0.3]} rotation={[0, r, 0]}>
          <meshStandardMaterial color="#b9bcc2" metalness={1} roughness={0.28} />
        </RoundedBox>
      ))}
    </group>
  )
}

function Electronics() {
  const chips: Array<[number, number, number, number]> = [
    [-0.35, -0.12, 0.42, 0.42],
    [0.28, -0.2, 0.3, 0.3],
    [0.3, 0.25, 0.5, 0.22],
    [-0.45, 0.32, 0.22, 0.22]
  ]
  return (
    <group rotation={[-0.95, 0, 0.35]}>
      <mesh>
        <boxGeometry args={[1.6, 1.1, 0.04]} />
        <meshStandardMaterial color="#1d4a35" roughness={0.6} />
      </mesh>
      {/* Piste in rame. */}
      {[-0.4, -0.2, 0, 0.2, 0.4].map((y) => (
        <mesh key={y} position={[0, y, 0.022]}>
          <boxGeometry args={[1.4, 0.012, 0.004]} />
          <meshStandardMaterial color="#b58b45" metalness={0.9} roughness={0.35} />
        </mesh>
      ))}
      {chips.map(([x, y, w, h], index) => (
        <group key={index} position={[x, y, 0.05]}>
          <mesh>
            <boxGeometry args={[w, h, 0.06]} />
            <meshStandardMaterial color="#17181a" roughness={0.45} />
          </mesh>
          {Array.from({ length: 6 }, (_, k) => (
            <mesh key={k} position={[-w / 2 - 0.02, -h / 2 + ((k + 0.5) * h) / 6, -0.02]}>
              <boxGeometry args={[0.04, 0.018, 0.012]} />
              <meshStandardMaterial color="#d4b15c" metalness={1} roughness={0.25} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Condensatori. */}
      {[-0.1, 0.0, 0.1].map((x) => (
        <mesh key={x} position={[x - 0.05, 0.38, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.16, 16]} />
          <meshStandardMaterial color="#2a3b6b" roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

function Actuator() {
  return (
    <group rotation={[0, 0.3, 0.35]}>
      {/* Canna verniciata, stelo cromato, due forcelle. */}
      <mesh position={[-0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.2, 0.2, 1.1, 28]} />
        <meshStandardMaterial color="#c09a3a" metalness={0.3} roughness={0.55} />
      </mesh>
      <mesh position={[-0.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.215, 0.215, 0.12, 28]} />
        <meshStandardMaterial color="#3a3a38" metalness={0.6} roughness={0.5} />
      </mesh>
      <mesh position={[0.55, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.08, 0.08, 0.9, 20]} />
        <meshStandardMaterial color="#e6e8ea" metalness={1} roughness={0.12} />
      </mesh>
      {[-0.98, 1.05].map((x) => (
        <mesh key={x} position={[x, 0, 0]}>
          <torusGeometry args={[0.1, 0.045, 12, 24]} />
          <meshStandardMaterial color="#55585b" metalness={0.8} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

function Cells() {
  const cells: Array<[number, number]> = [
    [-0.36, -0.2],
    [0, -0.2],
    [0.36, -0.2],
    [-0.18, 0.12],
    [0.18, 0.12]
  ]
  return (
    <group rotation={[0.2, 0.5, 0]}>
      {cells.map(([x, z], index) => (
        <group key={index} position={[x, 0.45, z]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.16, 0.9, 28]} />
            <meshStandardMaterial color="#2f5f8f" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.46, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 0.03, 28]} />
            <meshStandardMaterial color="#c8cacc" metalness={1} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.05, 16]} />
            <meshStandardMaterial color="#c8cacc" metalness={1} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.162, 0.162, 0.12, 28]} />
            <meshStandardMaterial color="#d9a441" roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
