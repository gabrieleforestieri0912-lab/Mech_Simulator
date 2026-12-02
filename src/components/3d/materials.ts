import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { PaintDefinition } from '@/types/mecha'
import { getArmorNormalMap } from '@/lib/textures'

export interface MechaMaterials {
  primary: THREE.MeshPhysicalMaterial
  secondary: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
  accent: THREE.MeshStandardMaterial
  glow: THREE.MeshStandardMaterial
  glass: THREE.MeshPhysicalMaterial
  rubber: THREE.MeshStandardMaterial
  dispose: () => void
}

function makeStandard(color: string, roughness: number, metalness: number, envMapIntensity = 1.15): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    envMapIntensity,
    normalMap: getArmorNormalMap(),
    normalScale: new THREE.Vector2(0.55, 0.55)
  })
}

export function createMechaMaterials(palette: PaintDefinition, accentColor?: string, glowColor?: string): MechaMaterials {
  const accent = accentColor ?? palette.accent
  const glow = glowColor ?? palette.glow
  const primary = new THREE.MeshPhysicalMaterial({
    color: palette.primary,
    roughness: palette.roughness,
    metalness: palette.metalness,
    clearcoat: 0.22,
    clearcoatRoughness: 0.55,
    envMapIntensity: 1.25,
    normalMap: getArmorNormalMap(),
    normalScale: new THREE.Vector2(0.6, 0.6)
  })
  const secondary = makeStandard(palette.secondary, 0.46, 0.82)
  const dark = makeStandard(palette.dark, 0.62, 0.7)
  const accentMat = makeStandard(accent, 0.32, 0.72, 1.3)
  const glowMat = new THREE.MeshStandardMaterial({
    color: glow,
    emissive: new THREE.Color(glow),
    emissiveIntensity: 3.2,
    roughness: 0.2,
    metalness: 0.2,
    toneMapped: false
  })
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#0a2026',
    emissive: new THREE.Color(glow),
    emissiveIntensity: 0.55,
    metalness: 0.35,
    roughness: 0.08,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 2.2
  })
  const rubber = new THREE.MeshStandardMaterial({ color: '#090c0f', roughness: 0.95, metalness: 0.05 })

  const materials = [primary, secondary, dark, accentMat, glowMat, glass, rubber]
  return {
    primary,
    secondary,
    dark,
    accent: accentMat,
    glow: glowMat,
    glass,
    rubber,
    dispose: () => {
      for (const material of materials) material.dispose()
    }
  }
}

/**
 * Materiali condivisi all'interno di un singolo pezzo.
 * La normal map è globale, quindi il costo GPU resta basso anche con 5 mecha.
 */
export function useMechaMaterials(palette: PaintDefinition, accent?: string, glow?: string): MechaMaterials {
  const materials = useMemo(() => createMechaMaterials(palette, accent, glow), [palette, accent, glow])
  useEffect(() => () => materials.dispose(), [materials])
  return materials
}
