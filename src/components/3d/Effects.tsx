import { Bloom, EffectComposer, SSAO, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import { useQualityTier } from '@/store/useQualityStore'

/**
 * Post-processing stack.
 *
 * SSAO usa il normal pass del composer, Bloom spinge i nuclei del reattore e i
 * flash delle armi, poi ACES tone-mapping e una vignetta chiudono il look.
 *
 * Sul livello di qualità "bassa" l'SSAO viene tolto del tutto (è il pass più
 * costoso in assoluto su GPU integrate), mentre bloom, tone-mapping e vignetta
 * restano: sono loro a dare l'identità visiva dell'hangar.
 */
export function Effects() {
  const tier = useQualityTier()
  const high = tier === 'high'

  return (
    <EffectComposer key={tier} multisampling={0} enableNormalPass={high}>
      {high ? (
        <SSAO
          blendFunction={BlendFunction.MULTIPLY}
          samples={16}
          rings={4}
          radius={0.075}
          intensity={16}
          luminanceInfluence={0.42}
          bias={0.035}
          fade={1}
          resolutionScale={0.6}
          worldDistanceThreshold={12}
          worldDistanceFalloff={6}
          worldProximityThreshold={1.6}
          worldProximityFalloff={0.4}
        />
      ) : (
        <></>
      )}
      <Bloom
        mipmapBlur={high}
        intensity={high ? 0.85 : 0.72}
        luminanceThreshold={high ? 0.72 : 0.76}
        luminanceSmoothing={0.28}
        radius={high ? 0.72 : 0.62}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={0.72} eskil={false} />
    </EffectComposer>
  )
}
