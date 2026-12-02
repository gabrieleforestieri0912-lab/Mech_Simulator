import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import * as THREE from 'three'
import { BAY_LAYOUTS, getBayLayout } from '@/data/bays'
import { getPalette } from '@/lib/palette'
import { readGlRenderer, useQualityTier, useQualityStore } from '@/store/useQualityStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { BayId, BayState } from '@/types/mecha'
import { BayPlatform } from './BayPlatform'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { HangarEnvironment, VolumetricCone } from './HangarEnvironment'
import { MechaAssembly } from './MechaAssembly'
import { PhysicsStage, ProjectileSystem, TestRange } from './TestRange'

/* ============================================================================
 * Scena principale: hangar, cinque baie, fisica Rapier, range di test e
 * post-processing. Tutto viene montato una sola volta; la simulazione è in
 * pausa finché nessuna baia è in modalità test.
 * ========================================================================== */

const HIGH_DPR: [number, number] = [1, 1.8]
const LOW_DPR_RANGE: [number, number] = [0.6, 0.85]
const SCENE_CAMERA = { position: [0, 4.7, 14.2] as [number, number, number], fov: 44, near: 0.1, far: 220 }
const GL_HIGH = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' as const }
const GL_LOW = { antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' as const }

export function HangarScene() {
  const anyTestMode = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const tier = useQualityTier()
  const high = tier === 'high'

  return (
    <Canvas
      shadows
      // Le due configurazioni sono costanti: se cambiassero identità a ogni
      // render, R3F riconfigurerebbe il canvas e azzererebbe il DPR adattivo.
      dpr={high ? HIGH_DPR : LOW_DPR_RANGE}
      frameloop="always"
      camera={SCENE_CAMERA}
      gl={high ? GL_HIGH : GL_LOW}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NoToneMapping
        gl.toneMappingExposure = 1
        gl.shadowMap.type = high ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap
        gl.setClearColor('#04080a')
        // Il livello AUTO si affina sul renderer realmente in uso.
        useQualityStore.getState().setDetected(readGlRenderer(gl.getContext()))
      }}
      className="absolute inset-0"
    >
      <Suspense fallback={null}>
        <SceneContent physicsPaused={!anyTestMode} highQuality={high} />
      </Suspense>
      <Effects />
    </Canvas>
  )
}

function SceneContent({ physicsPaused, highQuality }: { physicsPaused: boolean; highQuality: boolean }) {
  const bays = useHangarStore((state) => state.bays)
  const activeBay = useHangarStore((state) => state.activeBay)

  return (
    <>
      <color attach="background" args={['#04080a']} />
      <fogExp2 attach="fog" args={['#04161a', 0.0072]} />

      {/* ---------------------------------------------------------- luci base */}
      <ambientLight intensity={0.62} color="#5f8590" />
      <hemisphereLight args={['#9bdfe8', '#04090b', 0.85]} />
      <directionalLight
        castShadow
        position={[16, 27, 14]}
        intensity={2.1}
        color="#dbeafe"
        shadow-mapSize-width={highQuality ? 2048 : 1024}
        shadow-mapSize-height={highQuality ? 2048 : 1024}
        shadow-camera-near={1}
        shadow-camera-far={90}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={34}
        shadow-camera-bottom={-24}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
      />
      <pointLight position={[0, 15, 24]} intensity={420} distance={60} decay={2} color="#8fd8e2" />
      <pointLight position={[-26, 12, 6]} intensity={280} distance={46} decay={2} color="#2dd4bf" />
      <pointLight position={[26, 12, 6]} intensity={260} distance={46} decay={2} color="#f59e0b" />

      {/* ------------------------------------------------ ambiente IBL / HDRI */}
      <Environment resolution={highQuality ? 256 : 128} frames={1} background={false} environmentIntensity={0.95}>
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#c7ecff"
          position={[0, 15, -14]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[24, 12, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#5eead4"
          position={[-20, 8, 10]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[14, 7, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2.1}
          color="#f59e0b"
          position={[20, 8, 10]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[14, 7, 1]}
        />
        <Lightformer form="ring" intensity={1.8} color="#7dd3fc" position={[0, 7, 22]} scale={9} />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#16303a"
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[30, 30, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#bae6fd"
          position={[28, 4, -26]}
          rotation={[0, -Math.PI / 4, 0]}
          scale={[10, 5, 1]}
        />
      </Environment>

      <HangarEnvironment />
      <CentralGantry />

      {/* -------------------------------------------- piattaforme delle baie */}
      {BAY_LAYOUTS.map((layout) => {
        const bay = bays.find((entry) => entry.id === layout.id)
        if (!bay) return null
        return <BayPlatform key={`platform-${bay.id}`} bay={bay} active={bay.id === activeBay} />
      })}

      {/* ------------------------------------------------------------- luci */}
      {bays.map((bay) => (
        <BayLighting key={`light-${bay.id}`} bay={bay} active={bay.id === activeBay} highQuality={highQuality} />
      ))}

      {/* ----------------------------------------------------------- fisica */}
      {/*
       * Passo fisico fisso a 60 Hz con loop indipendente dal render.
       * Con `timeStep="vary"` a 12-15 FPS ogni passo durava ~80 ms e i vincoli
       * (gambe, giunti delle braccia, contatti) diventavano instabili: il mecha
       * si ribaltava da solo dopo pochi secondi. Il loop indipendente mantiene
       * la simulazione in tempo reale e stabile anche su GPU integrate lente.
       */}
      <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60} updateLoop="independent" paused={physicsPaused}>
        <PhysicsStage />
        {bays.map((bay) => (
          <MechaAssembly key={`mecha-${bay.id}`} bay={bay} active={bay.id === activeBay} />
        ))}
        <TestRange />
      </Physics>

      <ProjectileSystem />
      <CameraRig />
      <AdaptiveResolution enabled={!highQuality} />
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Risoluzione adattiva                                                       */
/* -------------------------------------------------------------------------- */

const LOW_DPR_START = 0.85
const LOW_DPR_MIN = 0.6
const LOW_DPR_MAX = 0.9

/**
 * Sulle GPU integrate il costo è quasi tutto fill-rate: invece di scegliere a
 * priori un DPR bassissimo, si misura il frame rate reale e si abbassa la
 * risoluzione di rendering finché il collaudo non torna fluido. La UI è DOM,
 * quindi resta nitida anche quando il 3D viene renderizzato a risoluzione
 * ridotta.
 */
function AdaptiveResolution({ enabled }: { enabled: boolean }) {
  const setDpr = useThree((state) => state.setDpr)
  const perf = useRef({ frames: 0, since: 0, dpr: LOW_DPR_START })

  useEffect(() => {
    if (!enabled) return
    perf.current.dpr = LOW_DPR_START
    perf.current.frames = 0
    perf.current.since = 0
    setDpr(LOW_DPR_START)
  }, [enabled, setDpr])

  useFrame(() => {
    if (!enabled) return
    const sample = perf.current
    const now = performance.now()
    if (!sample.since) {
      sample.since = now
      sample.frames = 0
      return
    }
    sample.frames += 1
    const elapsed = now - sample.since
    if (elapsed < 1800) return

    const fps = (sample.frames * 1000) / elapsed
    sample.frames = 0
    sample.since = now

    let next = sample.dpr
    if (fps < 20) next = Math.max(LOW_DPR_MIN, next - 0.05)
    else if (fps > 34) next = Math.min(LOW_DPR_MAX, next + 0.03)

    if (Math.abs(next - sample.dpr) >= 0.001) {
      sample.dpr = next
      setDpr(Number(next.toFixed(3)))
    }
  })

  return null
}

/** Fasci volumetrici e proiettore dedicato per ogni postazione. */
function BayLighting({ bay, active, highQuality }: { bay: BayState; active: boolean; highQuality: boolean }) {
  const layout = getBayLayout(bay.id)
  const palette = getPalette(bay.loadout.paint)
  const lightRef = useRef<THREE.SpotLight>(null)
  const targetRef = useRef<THREE.Object3D>(null)

  /*
   * Ogni luce dinamica costa su tutti i materiali standard della scena. In
   * qualità bassa si illuminano solo la baia in primo piano e i fasci
   * volumetrici: le altre baie restano leggibili grazie alle emissive.
   */
  const withLights = highQuality || active

  useEffect(() => {
    const light = lightRef.current
    const target = targetRef.current
    if (!light || !target) return
    light.target = target
    light.target.updateMatrixWorld()
    light.updateMatrixWorld()
  }, [active, highQuality])

  return (
    <group>
      {withLights ? (
        <>
          <spotLight
            ref={lightRef}
            position={[layout.position[0] + 1.6, 14.2, layout.position[2] + 3.2]}
            angle={0.44}
            penumbra={0.72}
            decay={1.7}
            distance={42}
            intensity={active ? 2300 : 1050}
            color={active ? '#d6f6ff' : '#7fa7b4'}
            castShadow={active && highQuality}
            shadow-mapSize-width={highQuality ? 1024 : 512}
            shadow-mapSize-height={highQuality ? 1024 : 512}
            shadow-camera-near={1}
            shadow-camera-far={32}
            shadow-bias={-0.0008}
            shadow-normalBias={0.04}
          />
          <object3D ref={targetRef} position={[layout.position[0], 1.35, layout.position[2]]} />
          <pointLight
            position={[layout.position[0], 7.8, layout.position[2] + 1.4]}
            intensity={active ? 140 : 70}
            distance={16}
            decay={2}
            color={palette.glow}
          />
        </>
      ) : null}
      <VolumetricCone
        position={[layout.position[0] + 1.6, 15.6, layout.position[2] + 3.2]}
        height={14}
        radius={4.1}
        color={active ? palette.glow : '#5d8b95'}
        opacity={active ? 0.052 : 0.014}
      />
      {active && bay.testMode && (
        <VolumetricCone
          position={[layout.position[0], 16.4, layout.position[2] + 8.4]}
          height={16}
          radius={5.6}
          color="#7dd3fc"
          opacity={0.024}
        />
      )}
    </group>
  )
}

/** Passerella e arco centrale che incorniciano la baia 03. */
function CentralGantry() {
  return (
    <group position={[0, 0, 2.5]}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 7.6, 0, 6.4]}>
          <mesh position={[0, 5.4, 0]} castShadow>
            <boxGeometry args={[0.5, 10.8, 0.5]} />
            <meshStandardMaterial color="#16242a" metalness={0.86} roughness={0.42} />
          </mesh>
          <mesh position={[side * -0.26, 6.6, 0]}>
            <boxGeometry args={[0.05, 6.8, 0.22]} />
            <meshBasicMaterial color="#5eead4" transparent opacity={0.35} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 10.6, 6.4]} castShadow>
        <boxGeometry args={[15.7, 0.5, 0.5]} />
        <meshStandardMaterial color="#1a2a31" metalness={0.86} roughness={0.4} />
      </mesh>
      <mesh position={[0, 10.2, 6.15]}>
        <boxGeometry args={[14.6, 0.08, 0.08]} />
        <meshBasicMaterial color="#5eead4" transparent opacity={0.4} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  )
}

/** Badge usato dall'HUD per mostrare la baia in primo piano. */
export function describeBay(bayId: BayId): string {
  const layout = getBayLayout(bayId)
  return `${layout.name} // SECTOR ${layout.sector}`
}
