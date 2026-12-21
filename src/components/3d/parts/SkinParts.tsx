import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, type GroupProps } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import ironcladUrl from '@/assets/models/ironclad.glb?inline'
import battleUrl from '@/assets/models/battle.glb?inline'
import tl22Url from '@/assets/models/tl22.glb?inline'
import riotUrl from '@/assets/models/riot.glb?inline'
import arcticUrl from '@/assets/models/arctic.glb?inline'
import x10Url from '@/assets/models/x10.glb?inline'
import militaryUrl from '@/assets/models/military.glb?inline'
import ragno2Url from '@/assets/models/ragno2.glb?inline'
import camoUrl from '@/assets/models/camo.glb?inline'
import pvoUrl from '@/assets/models/pvo.glb?inline'
import dvaUrl from '@/assets/models/dva.glb?inline'
import treaderUrl from '@/assets/models/treader.glb?inline'
import ragno3Url from '@/assets/models/ragno3.glb?inline'
import { shotBus } from '@/lib/events'
import { getGlowTexture } from '@/lib/textures'
import type { SkinId } from '@/types/mecha'
import { UNBATCHED } from '../StaticBatch'

/* ============================================================================
 * Pezzi dei mech importati
 * Il modello è già tagliato nei pezzi del rig (scafo, cosce, stinchi, garretti,
 * piedi, spalle, armi): ogni pezzo ha l'origine nella sua articolazione, quindi
 * basta appenderlo al gruppo che la cinematica muove. Non passa dal batch
 * statico: ha le sue texture e le sue UV, che il batch rifarebbe da capo.
 * ========================================================================== */

const SKIN_URLS: Record<SkinId, string> = {
  ironclad: ironcladUrl,
  battle: battleUrl,
  tl22: tl22Url,
  riot: riotUrl,
  arctic: arcticUrl,
  x10: x10Url,
  military: militaryUrl,
  ragno2: ragno2Url,
  camo: camoUrl,
  pvo: pvoUrl,
  dva: dvaUrl,
  treader: treaderUrl,
  ragno3: ragno3Url
}

for (const url of Object.values(SKIN_URLS)) useGLTF.preload(url)

interface SkinPieceProps extends GroupProps {
  skin: SkinId
  /** Nome del pezzo nel modello: `hull`, `thigh-p`, `gun-n`... */
  piece: string
}

/** Un pezzo del modello importato, con l'origine nella sua articolazione. */
export function SkinPiece(props: SkinPieceProps) {
  return (
    <Suspense fallback={null}>
      <Piece {...props} />
    </Suspense>
  )
}

function Piece({ skin, piece, ...group }: SkinPieceProps) {
  const { nodes } = useGLTF(SKIN_URLS[skin])
  const object = useMemo(() => {
    const source = nodes[piece]
    if (!source) return null
    const copy = source.clone()
    copy.position.set(0, 0, 0)
    copy.traverse((child) => {
      child.userData[UNBATCHED] = true
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
      }
    })
    return copy
  }, [nodes, piece])
  if (!object) return null
  return (
    <group {...group}>
      <primitive object={object} />
    </group>
  )
}

/**
 * Volata di un'arma del modello importato: il nodo da cui il controllo del tiro
 * fa partire i colpi, e la vampa quando spara. La canna è quella del modello.
 */
export function SkinMuzzle({ name, color, size = 0.7, ...group }: GroupProps & { name: string; color: string; size?: number }) {
  const flashRef = useRef<THREE.Sprite>(null)
  const flash = useRef(0)
  const glow = getGlowTexture()
  useEffect(
    () =>
      shotBus.on((shot) => {
        if (shot === name) flash.current = 1
      }),
    [name]
  )
  useFrame((_, delta) => {
    flash.current = Math.max(0, flash.current - delta * 6.5)
    const sprite = flashRef.current
    if (!sprite) return
    sprite.visible = flash.current > 0.01
    sprite.scale.setScalar(0.1 + flash.current * size)
    ;(sprite.material as THREE.SpriteMaterial).opacity = flash.current
  })
  return (
    <group name={name} {...group}>
      <sprite ref={flashRef} visible={false} position={[0, 0, 0.06]}>
        <spriteMaterial map={glow} color={color} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  )
}
