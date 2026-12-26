import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { PaintDefinition, WeaponKit, WeaponPart } from '@/types/mecha'
import { useMechaMaterials, type MechaMaterials } from '../materials'
import { Segment } from '../StaticBatch'
import { SkinPiece } from './SkinParts'
import { useWeaponPiece } from './weaponKit'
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

/** La canna comincia qui, sull'asse del castello; l'ottica sta sulla slitta sopra. */
const BARREL_AT = 0.85
const OPTIC_AT = 0.2
/** Lanciatori: tengono il posto della canna. Origine, quota della slitta dell'ottica e fianco per la sigla. */
const LAUNCHERS: Partial<Record<WeaponKit['barrel'], { at: [number, number, number]; long: boolean; optic: [number, number]; side: number }>> = {
  six: { at: [0, 0, 0], long: false, optic: [0.45, 0.33], side: 0.385 },
  eight: { at: [0, 0, 0], long: false, optic: [0.39, 0.33], side: 0.425 },
  mortar: { at: [0, 0.15, 0.55], long: true, optic: [0.385, 0.43], side: 0 },
  honeycomb: { at: [0, 0.15, 0.55], long: true, optic: [0.41, 0.62], side: 0 },
  ram: { at: [0, 0, 0], long: true, optic: [0.445, 0.25], side: 0 }
}
/** Fianco del castello su cui sta la sigla. */
const SIDE: Record<WeaponKit['receiver'], number> = { light: 0.188, heavy: 0.249, energy: 0, cradle: 0.213, breech: 0, turret: 0, twin: 0.316 }
/** Quanto allargare e alzare il bagliore del calore sulle armi a più canne. */
const HOT_SIZE: Partial<Record<WeaponKit['barrel'], [number, number]>> = { triple: [1.4, 1.4], quad: [1.5, 1.3], duo: [1.4, 0.7], siege: [1.7, 1.7], gemini: [2.3, 1] }
/** Distanza dall'asse dei due fasci rotanti affiancati. */
const TWIN_OFFSET = 0.17
/** La lama sporge oltre la volata. */
const BLADE_REACH = 0.55

/**
 * Ogni arma è una piccola macchina montata con i pezzi del kit: castello, canna,
 * bocca, alimentazione e ottica, con rinculo animato e vampa di volata. L'asse +Z
 * è la linea di tiro: il nodo `muzzle-*` in fondo alla canna definisce origine e
 * direzione reali del colpo.
 */
export function WeaponModel(props: WeaponModelProps) {
  const { weapon, palette } = props
  const materials = useMechaMaterials(palette)
  if (weapon.kit !== 'shield') return <GunModel {...props} kit={weapon.kit} />
  return (
    <group name={`weapon-${weapon.id}`}>
      <Segment>
        <KitPiece name="shield" materials={materials} />
      </Segment>
    </group>
  )
}

/** Un pezzo del kit, nelle vernici dell'arma. `length`: a che misura portare una canna. */
function KitPiece({ name, materials, position, length }: { name: string; materials: MechaMaterials; position?: [number, number, number]; length?: number }) {
  return (
    <group position={position}>
      {useWeaponPiece(name, length).map(({ slot, geometry }) => (
        <mesh key={slot} geometry={geometry} material={materials[slot]} castShadow />
      ))}
    </group>
  )
}

function GunModel({ weapon, palette, muzzleName, kit }: WeaponModelProps & { kit: WeaponKit }) {
  const materials = useMechaMaterials(palette)
  const flashRef = useRef<THREE.Sprite>(null)
  const recoilRef = useRef<THREE.Group>(null)
  const spinRef = useRef<THREE.Group>(null)
  const twinRef = useRef<THREE.Group>(null)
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
    // Il secondo fascio gira al contrario, ingranato sul primo.
    if (twinRef.current && spin.current > 0.05) twinRef.current.rotation.z -= delta * spin.current
  })

  const barrel = weapon.barrelLength
  const launcher = LAUNCHERS[kit.barrel]
  // Armi a parabola: la volata sta sul supporto brandeggiabile, non in fondo alla canna.
  const lobbed = !weapon.progetto && (kit.barrel === 'mortar' || kit.barrel === 'honeycomb')
  const muzzle: [number, number, number] = lobbed ? [0, 0.15, 0.55 + barrel * (kit.barrel === 'mortar' ? 1.02 : 0.95)] : [0, 0, barrel]
  const hot = HOT_SIZE[kit.barrel] ?? [1, 1]
  const side = launcher?.side || SIDE[kit.receiver]
  const barrelPiece = (
    <KitPiece
      name={`${launcher ? 'launcher' : 'barrel'}-${kit.barrel}`}
      materials={materials}
      position={launcher ? launcher.at : [0, 0, BARREL_AT]}
      length={launcher ? (launcher.long ? barrel : undefined) : barrel - BARREL_AT + (kit.barrel === 'blade' ? BLADE_REACH : 0)}
    />
  )

  // Arma importata: un pezzo solo, che rincula tutto insieme. Volata e vampa restano in fondo alla canna.
  const body = weapon.progetto ? (
    <Segment>
      <SkinPiece skin={weapon.progetto} piece="arma" />
      <group name={muzzleName} position={muzzle} />
    </Segment>
  ) : null

  return (
    <group name={`weapon-${weapon.id}`}>
      <group ref={recoilRef}>
        {body ?? <Segment>
          <KitPiece name={`receiver-${kit.receiver}`} materials={materials} />
          {/* Il fascio di canne gira: è un segmento a sé. */}
          {kit.barrel === 'gemini' ? (
            [spinRef, twinRef].map((ref, side) => (
              <group key={side} ref={ref} position={[side ? TWIN_OFFSET : -TWIN_OFFSET, 0, 0]}>
                <Segment>{barrelPiece}</Segment>
              </group>
            ))
          ) : kit.barrel === 'rotary' ? (
            <group ref={spinRef}>
              <Segment>{barrelPiece}</Segment>
            </group>
          ) : (
            barrelPiece
          )}
          {kit.tip && <KitPiece name={`tip-${kit.tip}`} materials={materials} position={[0, 0, barrel]} />}
          {kit.feed && <KitPiece name={`feed-${kit.feed}`} materials={materials} />}
          {kit.optic && <KitPiece name={`optic-${kit.optic}`} materials={materials} position={launcher ? [0, ...launcher.optic] : [0, OPTIC_AT, 0.33]} />}

          {side > 0 && (
            <mesh position={[side, kit.receiver === 'cradle' && !launcher?.side ? -0.05 : 0.05, 0.26]} rotation={[0, Math.PI / 2, 0]} castShadow={false}>
              <planeGeometry args={[0.32, 0.08]} />
              <meshLambertMaterial map={marking} transparent depthWrite={false} />
            </mesh>
          )}

          <group name={muzzleName} position={muzzle} />
        </Segment>}
        {/* Ultimo tratto di canna che si arroventa. Nasce nascosto: la fusione lo lascia stare. */}
        {!weapon.progetto && (weapon.weaponClass === 'ballistic' || weapon.weaponClass === 'energy') ? (
          <mesh ref={hotRef} visible={false} position={[0, 0, barrel * 0.8]} rotation={[Math.PI / 2, 0, 0]} scale={[hot[0], 1, hot[1]]}>
            <cylinderGeometry args={[0.13, 0.135, barrel * 0.42, 14, 1, true]} />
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
