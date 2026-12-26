import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader, type GroupProps } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import ironcladUrl from '@/assets/models/ironclad.glb?inline'
import battleUrl from '@/assets/models/battle.glb?inline'
import tl22Url from '@/assets/models/tl22.glb?inline'
import militaryUrl from '@/assets/models/military.glb?inline'
import camoUrl from '@/assets/models/camo.glb?inline'
import pvoUrl from '@/assets/models/pvo.glb?inline'
import ragno3Url from '@/assets/models/ragno3.glb?inline'
import tempraUrl from '@/assets/models/tempra.glb?inline'
import araldoUrl from '@/assets/models/araldo.glb?inline'
import medusaUrl from '@/assets/models/medusa.glb?inline'
import demolitoreUrl from '@/assets/models/demolitore.glb?inline'
import falcataUrl from '@/assets/models/falcata.glb?inline'
import scorpioneUrl from '@/assets/models/scorpione.glb?inline'
import grifoneUrl from '@/assets/models/grifone.glb?inline'
import battleStoricoUrl from '@/assets/models/battle-storico.glb?inline'
import camoStoricoUrl from '@/assets/models/camo-storico.glb?inline'
import ironcladStoricoUrl from '@/assets/models/ironclad-storico.glb?inline'
import militaryStoricoUrl from '@/assets/models/military-storico.glb?inline'
import pvoStoricoUrl from '@/assets/models/pvo-storico.glb?inline'
import ragno3StoricoUrl from '@/assets/models/ragno3-storico.glb?inline'
import tl22StoricoUrl from '@/assets/models/tl22-storico.glb?inline'
import { shotBus } from '@/lib/events'
import { getGlowTexture } from '@/lib/textures'
import type { SkinId } from '@/types/mecha'
import { UNBATCHED } from '../StaticBatch'
import { ProgettoLoader } from './ProgettoLoader'

/* ============================================================================
 * Pezzi dei mech
 * Il modello è già diviso nei pezzi del rig (scafo, cosce, stinchi, garretti,
 * piedi, spalle): ogni pezzo ha l'origine nella sua articolazione, quindi
 * basta appenderlo al gruppo che la cinematica muove. Non passa dal batch
 * statico: ha le sue texture e le sue UV, che il batch rifarebbe da capo.
 * ========================================================================== */

type ProgettoSkin = Extract<SkinId, `progetto-${string}`>
const importato = (skin: SkinId): skin is ProgettoSkin => skin.startsWith('progetto-')

const SKIN_URLS: Record<Exclude<SkinId, ProgettoSkin>, string> = {
  ironclad: ironcladUrl,
  battle: battleUrl,
  tl22: tl22Url,
  military: militaryUrl,
  camo: camoUrl,
  pvo: pvoUrl,
  ragno3: ragno3Url,
  tempra: tempraUrl,
  araldo: araldoUrl,
  medusa: medusaUrl,
  demolitore: demolitoreUrl,
  falcata: falcataUrl,
  scorpione: scorpioneUrl,
  grifone: grifoneUrl,
  'battle-storico': battleStoricoUrl,
  'camo-storico': camoStoricoUrl,
  'ironclad-storico': ironcladStoricoUrl,
  'military-storico': militaryStoricoUrl,
  'pvo-storico': pvoStoricoUrl,
  'ragno3-storico': ragno3StoricoUrl,
  'tl22-storico': tl22StoricoUrl
}

// Gli storici e i sei mech d'assalto si caricano quando servono: in baia, in vetrina o fra gli ostili.
const ON_DEMAND = /-storico$|^(araldo|medusa|demolitore|falcata|scorpione|grifone)$/
for (const [id, url] of Object.entries(SKIN_URLS)) if (!ON_DEMAND.test(id)) useGLTF.preload(url)

/** Mette in carico un modello prima che serva: chi sceglie gli ostili lo chiama sotto la copertina. */
export function preloadSkin(skin: SkinId | undefined): void {
  if (!skin) return
  if (importato(skin)) useLoader.preload(ProgettoLoader, skin)
  else useGLTF.preload(SKIN_URLS[skin])
}

/** I pezzi del modello, della casa o importato. Nessuno dei due lettori usa hook di React: si può scegliere qui. */
function useNodes(skin: SkinId): Record<string, THREE.Object3D> {
  return importato(skin) ? useLoader(ProgettoLoader, skin).nodes : useGLTF(SKIN_URLS[skin]).nodes
}

/** Tiene sospeso il `Suspense` che lo contiene finché il modello non è pronto. */
export function SkinReady({ skin }: { skin: SkinId }) {
  useNodes(skin)
  return null
}

const PENDING = { [UNBATCHED]: true }

interface SkinPieceProps extends GroupProps {
  skin: SkinId
  /** Nome del pezzo nel modello: `hull`, `thigh-p`, `arm-n`... */
  piece: string
}

/** Un pezzo del modello, con l'origine nella sua articolazione. */
export function SkinPiece(props: SkinPieceProps) {
  return (
    // Il segnaposto tiene vivo il ramo: vuoto, la fusione lo nasconderebbe e il pezzo non si vedrebbe più.
    <Suspense fallback={<group userData={PENDING} />}>
      <Piece {...props} />
    </Suspense>
  )
}

function Piece({ skin, piece, ...group }: SkinPieceProps) {
  const nodes = useNodes(skin)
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
