import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { PaintDefinition, WeaponPart } from '@/types/mecha'
import { useMechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { Bolt, Cable, Decal, Fins, PanelSeam, RivetRow, VentSlats } from './Greebles'
import { HEAT_COOLING, heatPerShot } from '@/field/fieldState'
import { shotBus } from '@/lib/events'
import { getGlowTexture, getStencilTexture } from '@/lib/textures'

interface WeaponModelProps {
  weapon: WeaponPart
  palette: PaintDefinition
  /** Nome del nodo di volata: il controllo del tiro lo cerca per sapere da dove e verso dove parte il colpo. */
  muzzleName: string
}

/** Spinta del colpo, rigidezza del ricuperatore e freno: 60 ms indietro, tre decimi per tornare. */
const RECOIL_KICK = 34
const RECOIL_SPRING = 190
const RECOIL_BRAKE = 22
/** Le canne rotanti arrivano a regime al primo colpo e girano a vuoto per un paio di secondi. */
const SPIN_SPEED = 26

/**
 * Ogni arma è una piccola macchina: corpo, canna, sistemi di alimentazione,
 * rinculo animato e vampa di volata. L'asse +Z è la linea di tiro: il nodo
 * `muzzle-*` in fondo alla canna definisce origine e direzione reali del colpo.
 */
export function WeaponModel(props: WeaponModelProps) {
  return props.weapon.visual === 'shield' ? <ShieldModel {...props} /> : <GunModel {...props} />
}

/**
 * Scudo: una lastra corazzata a tre pannelli inclinati, tenuta da un telaio con due
 * bracci, davanti all'attacco. Rinforzi, bulloni e una fascia di pericolo sul bordo.
 */
function ShieldModel({ weapon, palette }: WeaponModelProps) {
  const materials = useMechaMaterials(palette)
  const marking = getStencilTexture(weapon.name.slice(0, 8), palette.accent)
  return (
    <group name={`weapon-${weapon.id}`}>
      <Segment>
        {/* Telaio d'attacco e due bracci che portano la lastra avanti */}
        <RoundedBox args={[0.3, 0.3, 0.5]} radius={0.04} smoothness={2} position={[0, 0, 0.05]} material={materials.dark} castShadow />
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.22, 0, 0.42]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} castShadow>
            <cylinderGeometry args={[0.05, 0.05, 0.7, 8]} />
          </mesh>
        ))}
        {/* Lastra: centrale dritta, laterali piegate all'indietro */}
        <mesh position={[0, 0.1, 0.82]} material={materials.primary} castShadow receiveShadow>
          <boxGeometry args={[0.8, 1.7, 0.1]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.6, 0.1, 0.74]} rotation={[0, side * 0.42, 0]} material={materials.primary} castShadow receiveShadow>
            <boxGeometry args={[0.44, 1.6, 0.09]} />
          </mesh>
        ))}
        {/* Rinforzi orizzontali e bordo scuro */}
        {[-0.55, 0.1, 0.75].map((y) => (
          <mesh key={y} position={[0, y, 0.885]} material={materials.secondary} castShadow={false}>
            <boxGeometry args={[0.84, 0.09, 0.04]} />
          </mesh>
        ))}
        <mesh position={[0, 0.98, 0.82]} material={materials.dark} castShadow={false}>
          <boxGeometry args={[0.86, 0.06, 0.13]} />
        </mesh>
        <mesh position={[0, -0.78, 0.82]} material={materials.accent} castShadow={false}>
          <boxGeometry args={[0.86, 0.1, 0.12]} />
        </mesh>
        {[-1, 1].flatMap((x) => [-0.55, 0.75].map((y) => <Bolt key={`${x}${y}`} position={[x * 0.32, y, 0.91]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} scale={0.035} />))}
        {/* Feritoia di osservazione e sigla */}
        <mesh position={[0, 0.45, 0.875]} material={materials.dark} castShadow={false}>
          <boxGeometry args={[0.34, 0.05, 0.03]} />
        </mesh>
        <mesh position={[0, -0.2, 0.876]} castShadow={false}>
          <planeGeometry args={[0.5, 0.13]} />
          <meshLambertMaterial map={marking} transparent depthWrite={false} />
        </mesh>
      </Segment>
    </group>
  )
}

function GunModel({ weapon, palette, muzzleName }: WeaponModelProps) {
  const materials = useMechaMaterials(palette)
  const flashRef = useRef<THREE.Sprite>(null)
  const recoilRef = useRef<THREE.Group>(null)
  const spinRef = useRef<THREE.Group>(null)
  const flash = useRef(0)
  /** Corsa della canna, 0-1, e la sua velocità: il freno la ferma, il ricuperatore la riporta. */
  const recoil = useRef({ travel: 0, rate: 0 })
  /** Giri del fascio di canne, rad/s. */
  const spin = useRef(0)
  /** Calore della canna, con le stesse regole del controllo del tiro: così vale anche per gli ostili. */
  const heat = useRef(0)
  const hotRef = useRef<THREE.Mesh>(null)
  const glow = getGlowTexture()
  const marking = getStencilTexture(weapon.name.split(' ')[0]?.slice(0, 8) ?? '', palette.accent)

  // La vampa parte quando il controllo del tiro annuncia un colpo da questa volata.
  useEffect(
    () =>
      shotBus.on((name) => {
        if (name !== muzzleName) return
        flash.current = 1
        heat.current = Math.min(1.4, heat.current + heatPerShot(weapon))
        recoil.current.rate = RECOIL_KICK
        spin.current = SPIN_SPEED
      }),
    [muzzleName, weapon]
  )

  useFrame((_, delta) => {
    flash.current = Math.max(0, flash.current - delta * 6.5)
    // Massa, molla e freno idraulico, a passi fini: con una cadenza alta i colpi si sommano fino al fine corsa.
    const mass = recoil.current
    const step = Math.min(delta, 0.05) / 4
    for (let k = 0; k < 4; k += 1) {
      mass.rate += (-RECOIL_SPRING * mass.travel - RECOIL_BRAKE * mass.rate) * step
      mass.travel = Math.min(1.15, mass.travel + mass.rate * step)
    }
    spin.current *= Math.exp(-delta * 0.9)
    heat.current = Math.max(0, heat.current - HEAT_COOLING * delta)
    if (hotRef.current) {
      const red = THREE.MathUtils.clamp((heat.current - 0.35) / 0.65, 0, 1)
      hotRef.current.visible = red > 0.01
      ;(hotRef.current.material as THREE.MeshBasicMaterial).opacity = red * 0.75
    }
    if (flashRef.current) {
      const scale = 0.1 + flash.current * (0.55 + weapon.barrelLength * 0.12)
      flashRef.current.scale.setScalar(scale)
      const material = flashRef.current.material as THREE.SpriteMaterial
      material.opacity = flash.current
      flashRef.current.visible = flash.current > 0.01
    }
    if (recoilRef.current) recoilRef.current.position.z = -mass.travel * (weapon.weaponClass === 'ballistic' ? 0.18 : 0.06)
    if (spinRef.current && spin.current > 0.05) spinRef.current.rotation.z += delta * spin.current
  })

  const barrel = weapon.barrelLength
  // Armi a parabola: la volata sta sul supporto brandeggiabile, non in fondo alla canna.
  const lobbed = weapon.visual === 'mortar' || weapon.visual === 'hive'

  return (
    <group name={`weapon-${weapon.id}`}>
      <group ref={recoilRef}>
        <Segment>
          {/* Corpo comune */}
          <RoundedBox args={[0.34, 0.32, 0.86]} radius={0.04} smoothness={2} position={[0, 0, 0.18]} material={materials.secondary} castShadow />
          <mesh position={[0, -0.11, 0.0]} material={materials.dark}>
            <boxGeometry args={[0.14, 0.24, 0.18]} />
          </mesh>
          <Bolt position={[0.14, 0.13, 0.36]} material={materials.dark} scale={0.03} />
          <Bolt position={[-0.14, 0.13, 0.36]} material={materials.dark} scale={0.03} />
          {/* Adattatore che si aggancia all'interfaccia d'attacco: piastra, bulloni e cavo di potenza */}
          <mesh position={[0, -0.168, 0.16]} material={materials.dark} castShadow={false}>
            <boxGeometry args={[0.3, 0.03, 0.46]} />
          </mesh>
          {[-1, 1].map((x) =>
            [-1, 1].map((z) => <Bolt key={`${x}${z}`} position={[x * 0.12, -0.15, 0.16 + z * 0.19]} material={materials.steel} scale={0.022} />)
          )}
          <Cable points={[[0.13, -0.13, -0.04], [0.2, -0.02, -0.14], [0.12, 0.08, -0.24]]} material={materials.rubber} radius={0.02} segments={10} />
          <RivetRow from={[0.172, -0.08, -0.15]} to={[0.172, -0.08, 0.5]} count={6} normal="x" material={materials.dark} size={0.014} />
          <RivetRow from={[-0.172, -0.08, -0.15]} to={[-0.172, -0.08, 0.5]} count={6} normal="x" material={materials.dark} size={0.014} />
          {/* Culatta con maniglione di armamento */}
          <mesh position={[0, 0.02, -0.29]} material={materials.dark} castShadow={false}>
            <boxGeometry args={[0.26, 0.24, 0.08]} />
          </mesh>
          <mesh position={[-0.19, 0.06, -0.12]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} castShadow={false}>
            <cylinderGeometry args={[0.018, 0.018, 0.2, 6]} />
          </mesh>

          {weapon.visual === 'rail' && (
            <group>
              <mesh position={[0, 0.02, 0.62]} material={materials.primary} castShadow>
                <boxGeometry args={[0.4, 0.38, 0.8]} />
              </mesh>
              {[-0.13, 0.13].map((x) => (
                <mesh key={x} position={[x, 0.1, barrel * 0.52]} material={materials.accent} castShadow>
                  <boxGeometry args={[0.07, 0.09, barrel * 0.95]} />
                </mesh>
              ))}
              {Array.from({ length: 7 }, (_, index) => (
                <mesh key={index} position={[0, 0.1, 0.55 + index * (barrel / 9)]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                  <torusGeometry args={[0.15, 0.022, 5, 16]} />
                </mesh>
              ))}
              <mesh position={[0, 0.1, barrel * 0.98]} material={materials.dark} castShadow>
                <boxGeometry args={[0.36, 0.28, 0.18]} />
              </mesh>
              <mesh position={[0.26, -0.08, 0.6]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <cylinderGeometry args={[0.1, 0.1, 0.7, 10]} />
              </mesh>
              {/* Banco di condensatori e telemetro */}
              {[0.4, 0.6, 0.8].map((z) => (
                <mesh key={z} position={[-0.26, -0.06, z]} material={materials.secondary} castShadow={false}>
                  <cylinderGeometry args={[0.06, 0.06, 0.22, 10]} />
                </mesh>
              ))}
              <mesh position={[0, 0.27, 0.5]} material={materials.dark} castShadow={false}>
                <boxGeometry args={[0.12, 0.1, 0.3]} />
              </mesh>
              <mesh position={[0, 0.27, 0.66]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens} castShadow={false}>
                <cylinderGeometry args={[0.035, 0.035, 0.02, 10]} />
              </mesh>
              <Fins position={[0, 0.1, barrel * 0.75]} count={6} pitch={0.07} size={[0.32, 0.3]} material={materials.dark} />
            </group>
          )}

          {weapon.visual === 'gatling' && (
            <group>
              <mesh position={[0, 0.02, 0.55]} material={materials.primary} castShadow>
                <boxGeometry args={[0.42, 0.4, 0.62]} />
              </mesh>
              <group ref={spinRef} position={[0, 0.04, 0.85]}>
                <Segment>
                  {Array.from({ length: 6 }, (_, index) => {
                    const angle = (index / 6) * Math.PI * 2
                    return (
                      <mesh
                        key={index}
                        position={[Math.cos(angle) * 0.11, Math.sin(angle) * 0.11, barrel * 0.34]}
                        rotation={[Math.PI / 2, 0, 0]}
                        material={index % 2 === 0 ? materials.accent : materials.dark}
                        castShadow
                      >
                        <cylinderGeometry args={[0.035, 0.035, barrel * 0.72, 8]} />
                      </mesh>
                    )
                  })}
                  <mesh position={[0, 0, barrel * 0.72]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                    <torusGeometry args={[0.13, 0.028, 6, 18]} />
                  </mesh>
                </Segment>
              </group>
              <mesh position={[-0.3, -0.14, 0.22]} rotation={[Math.PI / 2, 0, 0]} material={materials.primary} castShadow>
                <cylinderGeometry args={[0.16, 0.16, 0.32, 14]} />
              </mesh>
              {/* Nervature del tamburo e scivolo di alimentazione */}
              {[0.1, 0.22, 0.34].map((z) => (
                <mesh key={z} position={[-0.3, -0.14, z]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow={false}>
                  <torusGeometry args={[0.162, 0.012, 4, 18]} />
                </mesh>
              ))}
              <Cable points={[[-0.22, -0.02, 0.3], [-0.16, 0.1, 0.42], [-0.08, 0.14, 0.5]]} material={materials.dark} radius={0.045} segments={10} />
              <mesh position={[0, 0.04, 0.85 + barrel * 0.5]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} castShadow={false}>
                <torusGeometry args={[0.15, 0.02, 5, 18]} />
              </mesh>
            </group>
          )}

          {weapon.visual === 'missile' && (
            <group>
              <RoundedBox args={[0.78, 0.62, 1.1]} radius={0.05} smoothness={2} position={[0, 0.08, 0.58]} material={materials.primary} castShadow />
              {[-1, 0, 1].map((row) =>
                [-1, 1].map((column) => (
                  <group key={`${row}-${column}`} position={[column * 0.19, 0.08 + row * 0.17, 1.04]}>
                    <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                      <cylinderGeometry args={[0.115, 0.115, 0.16, 14]} />
                    </mesh>
                    <mesh position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                      <coneGeometry args={[0.08, 0.14, 10]} />
                    </mesh>
                    <mesh position={[0, 0, 0.12]} material={materials.dark}>
                      <sphereGeometry args={[0.025, 6, 6]} />
                    </mesh>
                  </group>
                ))
              )}
              <mesh position={[0, 0.44, 0.58]} material={materials.secondary} castShadow>
                <boxGeometry args={[0.6, 0.08, 0.9]} />
              </mesh>
              <VentSlats position={[0, -0.25, 0.38]} count={3} width={0.44} material={materials.dark} />
              <mesh position={[0, 0.08, 0.03]} material={materials.accent}>
                <boxGeometry args={[0.5, 0.04, 0.02]} />
              </mesh>
              {/* Cerniera del portello di ricarica e maniglie di movimentazione */}
              <mesh position={[0, 0.49, 0.14]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} castShadow={false}>
                <cylinderGeometry args={[0.025, 0.025, 0.56, 8]} />
              </mesh>
              {[-1, 1].map((x) => (
                <mesh key={x} position={[x * 0.41, 0.1, 0.58]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} castShadow={false}>
                  <torusGeometry args={[0.07, 0.014, 4, 10, Math.PI]} />
                </mesh>
              ))}
              <RivetRow from={[-0.36, 0.4, 0.1]} to={[0.36, 0.4, 0.1]} count={7} normal="y" material={materials.dark} size={0.014} />
            </group>
          )}

          {weapon.visual === 'plasma' && (
            <group>
              <mesh position={[0, 0.02, 0.52]} material={materials.primary} castShadow>
                <boxGeometry args={[0.38, 0.36, 0.7]} />
              </mesh>
              {Array.from({ length: 5 }, (_, index) => (
                <mesh key={index} position={[0, 0.03, 0.8 + index * 0.18]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                  <torusGeometry args={[0.13, 0.025, 6, 16]} />
                </mesh>
              ))}
              <mesh position={[0, 0.03, barrel * 0.62]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
                <cylinderGeometry args={[0.07, 0.07, barrel * 0.55, 12]} />
              </mesh>
              <mesh position={[0, 0.03, barrel * 0.95]} material={materials.dark} castShadow>
                <boxGeometry args={[0.3, 0.26, 0.16]} />
              </mesh>
              <mesh position={[0.25, -0.12, 0.35]} material={materials.dark}>
                <cylinderGeometry args={[0.09, 0.09, 0.22, 12]} />
              </mesh>
              <Cable points={[[0.2, -0.14, 0.1], [0.26, -0.22, 0.4], [0.12, -0.14, 0.72]]} material={materials.rubber} radius={0.025} />
              <Fins position={[0, 0.03, barrel * 0.62]} count={8} pitch={barrel * 0.06} size={[0.26, 0.26]} material={materials.dark} />
              <Cable points={[[-0.2, -0.1, 0.3], [-0.24, -0.04, barrel * 0.4], [-0.1, 0.0, barrel * 0.7]]} material={materials.dark} radius={0.02} segments={12} />
            </group>
          )}

          {weapon.visual === 'blade' && (
            <group>
              <mesh position={[0, 0.02, 0.28]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
                <cylinderGeometry args={[0.08, 0.08, 0.5, 10]} />
              </mesh>
              <mesh position={[0, 0.02, 0.52]} material={materials.accent} castShadow>
                <boxGeometry args={[0.42, 0.12, 0.1]} />
              </mesh>
              <mesh position={[0, 0.02, 0.52 + barrel * 0.48]} material={materials.primary} castShadow>
                <boxGeometry args={[0.1, 0.28, barrel * 0.9]} />
              </mesh>
              <mesh position={[0, 0.02, 0.52 + barrel * 0.46]} material={materials.accent}>
                <boxGeometry args={[0.018, 0.3, barrel * 0.86]} />
              </mesh>
              <mesh position={[0, 0.02, 0.52 + barrel * 0.98]} rotation={[0, 0, Math.PI / 4]} material={materials.accent} castShadow>
                <boxGeometry args={[0.1, 0.1, 0.3]} />
              </mesh>
              {/* Dorso con le resistenze di riscaldamento e bulloni dell'elsa */}
              <mesh position={[0, 0.2, 0.52 + barrel * 0.45]} material={materials.dark} castShadow={false}>
                <boxGeometry args={[0.06, 0.05, barrel * 0.82]} />
              </mesh>
              <RivetRow from={[0.056, 0.02, 0.62]} to={[0.056, 0.02, 0.52 + barrel * 0.85]} count={8} normal="x" material={materials.steel} size={0.012} />
              {[-0.15, 0.15].map((x) => (
                <Bolt key={x} position={[x, 0.02, 0.58]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} scale={0.022} />
              ))}
            </group>
          )}

          {weapon.visual === 'cannon' && (
            <group>
              <mesh position={[0, 0.02, 0.54]} material={materials.primary} castShadow>
                <boxGeometry args={[0.42, 0.4, 0.72]} />
              </mesh>
              <mesh position={[0, 0.05, 0.7 + barrel * 0.42]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
                <cylinderGeometry args={[0.13, 0.15, barrel * 0.86, 14]} />
              </mesh>
              <mesh position={[0, 0.05, 0.7 + barrel * 0.86]} material={materials.secondary} castShadow>
                <boxGeometry args={[0.3, 0.24, 0.3]} />
              </mesh>
              <mesh position={[0, 0.05, 0.7 + barrel * 0.98]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                <torusGeometry args={[0.15, 0.03, 6, 16]} />
              </mesh>
              {[-0.22, 0.22].map((x) => (
                <mesh key={x} position={[x, -0.16, 0.35]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                  <cylinderGeometry args={[0.06, 0.06, 0.5, 8]} />
                </mesh>
              ))}
              <mesh position={[-0.32, -0.1, 0.2]} material={materials.secondary} castShadow>
                <boxGeometry args={[0.22, 0.3, 0.42]} />
              </mesh>
              <VentSlats position={[0, 0.24, 0.45]} count={3} width={0.28} material={materials.dark} />
              {/* Freno di bocca a deflettori, cilindri di rinculo e nastro delle munizioni */}
              {[-1, 1].map((x) =>
                [0, 1].map((k) => (
                  <mesh key={`${x}${k}`} position={[x * 0.17, 0.05, 0.7 + barrel * 0.86 - 0.07 + k * 0.12]} material={materials.dark} castShadow={false}>
                    <boxGeometry args={[0.06, 0.2, 0.05]} />
                  </mesh>
                ))
              )}
              {[-1, 1].map((x) => (
                <mesh key={x} position={[x * 0.12, 0.17, 0.7 + barrel * 0.2]} rotation={[Math.PI / 2, 0, 0]} material={materials.steel} castShadow={false}>
                  <cylinderGeometry args={[0.035, 0.035, barrel * 0.36, 8]} />
                </mesh>
              ))}
              <Cable points={[[-0.3, 0.06, 0.2], [-0.22, 0.2, 0.32], [-0.1, 0.2, 0.42]]} material={materials.accent} radius={0.04} segments={10} />
            </group>
          )}

          {weapon.visual === 'laser' && (
            <group>
              <mesh position={[0, 0.02, 0.5]} material={materials.primary} castShadow>
                <boxGeometry args={[0.32, 0.34, 0.82]} />
              </mesh>
              <mesh position={[0, 0.04, barrel * 0.55]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
                <cylinderGeometry args={[0.09, 0.12, barrel * 0.92, 12]} />
              </mesh>
              {Array.from({ length: 6 }, (_, index) => (
                <mesh key={index} position={[0, 0.04, 0.5 + index * 0.2]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                  <torusGeometry args={[0.11, 0.018, 5, 14]} />
                </mesh>
              ))}
              <mesh position={[0, 0.04, barrel * 0.98]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens}>
                <cylinderGeometry args={[0.11, 0.11, 0.04, 16]} />
              </mesh>
              <PanelSeam position={[0, 0.2, 0.55]} size={[0.2, 0.012, 0.01]} material={materials.dark} />
              {/* Telemetro e linea del refrigerante */}
              <mesh position={[0.2, 0.18, 0.45]} material={materials.dark} castShadow={false}>
                <boxGeometry args={[0.1, 0.1, 0.24]} />
              </mesh>
              <mesh position={[0.2, 0.18, 0.58]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens} castShadow={false}>
                <cylinderGeometry args={[0.03, 0.03, 0.02, 10]} />
              </mesh>
              <Cable points={[[-0.17, -0.06, 0.2], [-0.2, 0.0, barrel * 0.45], [-0.11, 0.04, barrel * 0.75]]} material={materials.rubber} radius={0.02} segments={12} />
            </group>
          )}

          {weapon.visual === 'mortar' && (
            <group>
              <mesh position={[0, 0.02, 0.34]} material={materials.primary} castShadow>
                <boxGeometry args={[0.62, 0.44, 0.72]} />
              </mesh>
              {/* Nessun alzo fisso: è il supporto a puntare la canna sulla soluzione di tiro. */}
              <group position={[0, 0.15, 0.55]}>
                <mesh position={[0, 0, barrel * 0.45]} rotation={[Math.PI / 2, 0, 0]} material={materials.secondary} castShadow>
                  <cylinderGeometry args={[0.19, 0.23, barrel * 0.9, 16]} />
                </mesh>
                <mesh position={[0, 0, barrel * 0.92]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                  <cylinderGeometry args={[0.26, 0.26, 0.14, 16]} />
                </mesh>
                <mesh position={[0, 0, barrel * 0.9]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                  <cylinderGeometry args={[0.15, 0.15, 0.02, 14]} />
                </mesh>
                <group name={muzzleName} position={[0, 0, barrel * 1.02]} />
              </group>
              {[-0.3, 0.3].map((x) => (
                <mesh key={x} position={[x, -0.1, 0.3]} material={materials.dark} castShadow>
                  <boxGeometry args={[0.12, 0.32, 0.55]} />
                </mesh>
              ))}
              <mesh position={[0, 0.28, 0.3]} material={materials.accent}>
                <boxGeometry args={[0.36, 0.04, 0.2]} />
              </mesh>
              {/* Settori dentati dell'alzo e volantino di puntamento */}
              {[-0.34, 0.34].map((x) => (
                <mesh key={x} position={[x, 0.15, 0.55]} rotation={[0, Math.PI / 2, 0]} material={materials.dark} castShadow={false}>
                  <torusGeometry args={[0.22, 0.025, 4, 14, Math.PI * 0.6]} />
                </mesh>
              ))}
              <mesh position={[0.4, -0.02, 0.2]} rotation={[0, Math.PI / 2, 0]} material={materials.steel} castShadow={false}>
                <torusGeometry args={[0.08, 0.012, 4, 14]} />
              </mesh>
              <RivetRow from={[-0.3, 0.245, 0.05]} to={[0.3, 0.245, 0.05]} count={6} normal="y" material={materials.dark} size={0.014} />
            </group>
          )}

          {weapon.visual === 'flamer' && (
            <group>
              <mesh position={[0, 0.04, 0.5]} material={materials.primary} castShadow>
                <boxGeometry args={[0.34, 0.3, 0.56]} />
              </mesh>
              {/* Due serbatoi del combustibile sotto il corpo, con le fascette */}
              {[-0.13, 0.13].map((x) => (
                <group key={x} position={[x, -0.2, 0.32]}>
                  <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.accent} castShadow>
                    <capsuleGeometry args={[0.1, 0.5, 4, 12]} />
                  </mesh>
                  {[-0.15, 0.15].map((z) => (
                    <mesh key={z} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow={false}>
                      <torusGeometry args={[0.104, 0.014, 4, 14]} />
                    </mesh>
                  ))}
                </group>
              ))}
              {/* Lancia sottile, schermo termico a lamelle e ugello svasato */}
              <mesh position={[0, 0.06, 0.78 + (barrel - 0.78) * 0.5]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
                <cylinderGeometry args={[0.06, 0.07, barrel - 0.78, 10]} />
              </mesh>
              <Fins position={[0, 0.06, 0.78 + (barrel - 0.78) * 0.45]} count={5} pitch={(barrel - 0.78) * 0.14} size={[0.2, 0.2]} material={materials.secondary} />
              <mesh position={[0, 0.06, barrel - 0.06]} rotation={[-Math.PI / 2, 0, 0]} material={materials.steel} castShadow>
                <cylinderGeometry args={[0.11, 0.065, 0.14, 12, 1, true]} />
              </mesh>
              {/* Fiammella pilota: sempre accesa sotto l'ugello */}
              <mesh position={[0, -0.05, barrel - 0.08]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow={false}>
                <cylinderGeometry args={[0.022, 0.022, 0.16, 6]} />
              </mesh>
              <mesh position={[0, -0.05, barrel + 0.01]}>
                <sphereGeometry args={[0.03, 8, 6]} />
                <meshBasicMaterial color="#60a5fa" toneMapped={false} />
              </mesh>
              <Cable points={[[0.13, -0.12, 0.6], [0.18, -0.02, 0.72], [0.06, 0.04, 0.86]]} material={materials.rubber} radius={0.025} segments={10} />
              <Cable points={[[-0.13, -0.12, 0.6], [-0.18, -0.02, 0.72], [-0.06, 0.04, 0.86]]} material={materials.rubber} radius={0.025} segments={10} />
            </group>
          )}

          {weapon.visual === 'hive' && (
            <group>
              <mesh position={[0, 0.0, 0.34]} material={materials.primary} castShadow>
                <boxGeometry args={[0.58, 0.4, 0.66]} />
              </mesh>
              {/* Il supporto punta il fascio di tubi sulla soluzione di tiro. */}
              <group position={[0, 0.16, 0.52]}>
                <mesh position={[0, 0, barrel * 0.42]} rotation={[Math.PI / 2, 0, 0]} material={materials.secondary} castShadow>
                  <cylinderGeometry args={[0.3, 0.3, barrel * 0.84, 6]} />
                </mesh>
                {/* Sette tubi a nido d'ape, uno al centro e sei attorno */}
                {Array.from({ length: 7 }, (_, index) => {
                  const angle = (index / 6) * Math.PI * 2
                  const r = index === 6 ? 0 : 0.17
                  return (
                    <group key={index} position={[Math.cos(angle) * r, Math.sin(angle) * r, barrel * 0.86]}>
                      <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                        <cylinderGeometry args={[0.075, 0.075, 0.1, 10]} />
                      </mesh>
                      <mesh position={[0, 0, 0.052]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                        <cylinderGeometry args={[0.05, 0.05, 0.01, 10]} />
                      </mesh>
                    </group>
                  )
                })}
                <mesh position={[0, 0, barrel * 0.2]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                  <torusGeometry args={[0.305, 0.025, 4, 6]} />
                </mesh>
                <group name={muzzleName} position={[0, 0, barrel * 0.95]} />
              </group>
              {[-0.28, 0.28].map((x) => (
                <mesh key={x} position={[x, 0.12, 0.52]} rotation={[0, 0, Math.PI / 2]} material={materials.steel} castShadow={false}>
                  <cylinderGeometry args={[0.07, 0.07, 0.08, 10]} />
                </mesh>
              ))}
              <VentSlats position={[0, -0.22, 0.3]} count={3} width={0.36} material={materials.dark} />
              <RivetRow from={[-0.27, 0.205, 0.05]} to={[0.27, 0.205, 0.05]} count={5} normal="y" material={materials.dark} size={0.014} />
            </group>
          )}

          {weapon.visual === 'ram' && (
            <group>
              {/* Un solo tubo di lancio, grosso, con la bocca posteriore svasata */}
              <mesh position={[0, 0.1, barrel * 0.45]} rotation={[Math.PI / 2, 0, 0]} material={materials.primary} castShadow>
                <cylinderGeometry args={[0.3, 0.3, barrel * 1.1, 18]} />
              </mesh>
              <mesh position={[0, 0.1, -0.2]} rotation={[-Math.PI / 2, 0, 0]} material={materials.dark} castShadow>
                <cylinderGeometry args={[0.36, 0.3, 0.2, 18, 1, true]} />
              </mesh>
              {[0.15, 0.5, 0.85].map((k) => (
                <mesh key={k} position={[0, 0.1, barrel * k]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark} castShadow={false}>
                  <torusGeometry args={[0.305, 0.03, 5, 20]} />
                </mesh>
              ))}
              {/* La testata si vede in fondo al tubo */}
              <mesh position={[0, 0.1, barrel * 0.98]} rotation={[Math.PI / 2, 0, 0]} material={materials.dark}>
                <cylinderGeometry args={[0.26, 0.26, 0.04, 18]} />
              </mesh>
              <mesh position={[0, 0.1, barrel * 0.93]} rotation={[Math.PI / 2, 0, 0]} material={materials.accent}>
                <coneGeometry args={[0.2, 0.22, 14]} />
              </mesh>
              {/* Gondola di puntamento sopra il tubo, con l'ottica */}
              <mesh position={[0.2, 0.46, barrel * 0.5]} material={materials.secondary} castShadow>
                <boxGeometry args={[0.16, 0.14, 0.5]} />
              </mesh>
              <mesh position={[0.2, 0.46, barrel * 0.5 + 0.26]} rotation={[Math.PI / 2, 0, 0]} material={materials.lens} castShadow={false}>
                <cylinderGeometry args={[0.045, 0.045, 0.02, 12]} />
              </mesh>
              <Decal mark="warning" position={[-0.305, 0.1, barrel * 0.5]} facing="-x" width={0.3} material={materials.decal} />
            </group>
          )}

          {/* Decal e luci comuni */}
          <mesh position={[0.18, 0.08, 0.2]} rotation={[0, Math.PI / 2, 0]} castShadow={false}>
            <planeGeometry args={[0.32, 0.08]} />
            <meshLambertMaterial map={marking} transparent depthWrite={false} />
          </mesh>

          {!lobbed && <group name={muzzleName} position={[0, 0, barrel]} />}
        </Segment>
        {/* Ultimo tratto di canna che si arroventa. Nasce nascosto: la fusione lo lascia stare. */}
        {weapon.weaponClass === 'ballistic' || weapon.weaponClass === 'energy' ? (
          <mesh ref={hotRef} visible={false} position={[0, lobbed ? 0.12 : 0.05, barrel * 0.8]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.155, 0.14, barrel * 0.42, 14, 1, true]} />
            <meshBasicMaterial color="#ff4a14" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        ) : null}
      </group>

      {/* Flash di volata (sprite sempre frontale) */}
      <group position={[0, lobbed ? 0.15 : 0, lobbed ? 0.55 + barrel * 1.06 : barrel + 0.06]}>
        <sprite ref={flashRef} visible={false}>
          <spriteMaterial
            map={glow}
            color={weapon.tracerColor}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </group>
    </group>
  )
}
