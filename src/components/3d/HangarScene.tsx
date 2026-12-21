import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import * as THREE from 'three'
import { BAY_LAYOUTS } from '@/data/bays'
import { installFrameProbe } from '@/dev/frameProbe'
import { readGlRenderer, useQualityTier, useQualityStore } from '@/store/useQualityStore'
import { useBootStore } from '@/store/useBootStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { BayPicker } from './BayPicker'
import { BayPlatform } from './BayPlatform'
import { CameraRig } from './CameraRig'
import { CockpitInterior } from './field/CockpitInterior'
import { Enemies } from './field/Enemies'
import { FieldCamera } from './field/FieldCamera'
import { FieldEffects } from './field/FieldEffects'
import { Mates } from './field/Mates'
import { MissionSky } from './field/MissionSky'
import { FieldDirector } from './field/FieldDirector'
import { FieldBackdrop } from './field/FieldBackdrop'
import { FieldMap } from './field/FieldMap'
import { PilotChute } from './field/Ejection'
import { EscortDrone } from './field/Escort'
import { OnFoot } from './field/OnFoot'
import { Units } from './field/Units'
import { Helicopter, RescueHelicopter } from './field/Helicopter'
import { Jets } from './field/Jets'
import { HangarCrew } from './HangarCrew'
import { HangarEnvironment } from './HangarEnvironment'
import { CircuitSparks } from './CircuitSparks'
import { HangarLighting } from './Lighting'
import { MechaAssembly } from './mecha/MechaAssembly'
import { ProjectileSystem } from './ProjectileSystem'
import { Showroom } from './Showroom'
import { SoundBridge } from './SoundBridge'
import { PhysicsStage } from './TestRange'
import { SceneWarmup } from './SceneWarmup'

/* ============================================================================
 * Scena principale: hangar, sei baie, fisica Rapier e poligono di collaudo.
 * Nessun post-processing: la luce è quella di un capannone (vedi Lighting.tsx).
 * La simulazione è in pausa finché nessuna baia è in collaudo.
 * ========================================================================== */

const BACKGROUND = '#1b1e21'
/** Fondo della sala del mech: quasi nero, appena freddo. */
const SHOWROOM = '#0e1012'
/** Cielo coperto sopra la città: si vede solo dove il cielo a cupola non arriva. */
const SKY = '#aeb1ad'
const SCENE_CAMERA = { position: [0, 6, 28] as [number, number, number], fov: 32, near: 0.5, far: 260 }
const GL_OPTIONS = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' as const }

export function HangarScene() {
  const anyTestMode = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const tier = useQualityTier()
  // Con la scheda aperta la scena è coperta: niente fotogrammi da disegnare.
  const dossier = useHangarStore((state) => state.dossierOpen)
  const companyView = useCompanyStore((state) => state.view)
  // In collaudo la scena non si ferma mai: proiettili e fisica devono andare avanti.
  // Solo guida e opzioni la mettono in pausa: lì il pilota non ha le mani sui comandi.
  // In squadra no: gli altri vanno avanti.
  const help = useHangarStore((state) => state.helpOpen)
  const options = useSettingsStore((state) => state.open)
  const squad = useRoomStore((state) => state.room !== null)
  const held = anyTestMode && (help || options) && !squad
  // Dietro la copertina di caricamento la scena si prepara: i fotogrammi servono, la fisica aspetta.
  const covered = useBootStore((state) => state.stage !== 'ready')
  const assets = useBootStore((state) => state.stage === 'assets')
  const paused = held || (!covered && (dossier || companyView !== null) && !anyTestMode)

  return (
    <Canvas
      // Il filtro delle ombre va dichiarato qui: R3F lo reimposta a ogni render del Canvas.
      shadows="variance"
      dpr={1}
      frameloop={paused ? 'never' : 'always'}
      camera={SCENE_CAMERA}
      gl={GL_OPTIONS}
      onCreated={(state) => {
        const { gl } = state
        // Solo in sviluppo: sonda per misurare il costo di un fotogramma dalla console.
        if (import.meta.env.DEV) installFrameProbe(state)
        // Il controllo degli shader blocca il fotogramma a ogni compilazione: serve solo mentre si sviluppa.
        gl.debug.checkShaderErrors = import.meta.env.DEV
        // AgX: alte luci che sfumano senza virare al giallo, colori meno saturi, come in fotografia.
        gl.toneMapping = THREE.AgXToneMapping
        gl.toneMappingExposure = 1.15
        gl.setClearColor(BACKGROUND)
        // Il livello automatico si decide sul renderer realmente in uso.
        useQualityStore.getState().setDetected(readGlRenderer(gl.getContext()))
      }}
      className="absolute inset-0"
    >
      {/* La scena si monta quando modelli e texture ci sono tutti: ogni attesa in mezzo la farebbe rifare da capo. */}
      {assets ? null : (
        <Suspense fallback={null}>
          <SceneContent physicsPaused={!anyTestMode || held || (covered && !squad)} highQuality={tier === 'high'} />
        </Suspense>
      )}
      <SceneWarmup />
    </Canvas>
  )
}

/** In un capannone lungo duecentosessanta metri l'aria si vede: velo di polvere fra un mech e la parete. */
function HangarAir({ showroom }: { showroom: boolean }) {
  const scene = useThree((state) => state.scene)
  // In un effetto, come il cielo della missione: così chi esce ripulisce prima che l'altro entri.
  useEffect(() => {
    // Nella sala del mech il buio comincia subito dietro la piattaforma.
    scene.fog = showroom ? new THREE.Fog(SHOWROOM, 20, 62) : new THREE.Fog('#414950', 24, 165)
    return () => {
      scene.fog = null
    }
  }, [scene, showroom])
  return <color attach="background" args={[showroom ? SHOWROOM : BACKGROUND]} />
}

function SceneContent({ physicsPaused, highQuality }: { physicsPaused: boolean; highQuality: boolean }) {
  // Solo ciò che cambia la composizione della scena: lo stato del bersaglio,
  // che cambia a ogni colpo, qui non deve far ridisegnare nulla.
  const activeBay = useHangarStore((state) => state.activeBay)
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // Scelto un mech si entra nella sua sala: l'hangar e gli altri mech si spengono, senza smontarli.
  const showroom = useHangarStore((state) => state.cameraMode === 'bay') && !testing
  // All'avvio un passo per fotogramma, in quest'ordine: è anche l'ordine in cui i pezzi si aggiornano a ogni fotogramma.
  const mounted = useBootStore((state) => state.mounted)

  return (
    <>
      {/* In missione il cielo fisico fa da sfondo, da mappa d'ambiente e da foschia. */}
      {testing ? <FieldBackdrop bayId={activeBay} /> : null}
      {testing ? <MissionSky /> : <HangarAir showroom={showroom} />}

      <HangarLighting live={testing} outdoor={testing} />

      {/* L'hangar resta montato durante il collaudo, nascosto: al ritorno non va ricaricato nulla. */}
      <group visible={!testing && !showroom}>
        {mounted > 0 && <HangarEnvironment />}
        {mounted > 1 && <HangarCrew />}
      </group>
      <group visible={!testing}>
        {BAY_LAYOUTS.map((layout) => (
          <group key={layout.id} visible={!showroom || layout.id === activeBay}>
            <BayPlatform bayId={layout.id} active={layout.id === activeBay} bare={showroom} />
          </group>
        ))}
      </group>
      {showroom ? <Showroom bayId={activeBay} /> : null}

      {/*
       * Passo fisico fisso a 60 Hz con loop indipendente dal render: sospensioni
       * e giunti delle braccia sono molle rigide e diventano instabili se il
       * passo si allunga con il frame rate.
       */}
      {mounted > 2 && (
        <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60} updateLoop="independent" paused={physicsPaused}>
          <PhysicsStage />
          {/* Le auto della mappa entrano al passo dopo: vedi `FieldMap`. */}
          {mounted > 3 && <FieldMap bayId={activeBay} visible={testing} solid={testing} />}
          <Enemies />
          <Mates />
          {/*
            * Il collaudo si svolge in città: gli altri mecha restano in hangar,
            * nascosti ma montati, così al ritorno non vanno rimontati né rifusi.
            */}
          {BAY_LAYOUTS.filter((_, index) => mounted > 5 + index).map(({ id }) => (
            <MechaAssembly key={`mecha-${id}`} bayId={id} active={id === activeBay} cleared={testing && id !== activeBay} veiled={showroom && id !== activeBay} />
          ))}
          {mounted > 11 && (
            <>
              <ProjectileSystem />
              <CircuitSparks />
              {/* Camera e regia della missione interrogano il mondo fisico: stanno dentro <Physics>. */}
              <FieldCamera />
              {/* Dopo la camera: si mette dove lei ha appena messo gli occhi del pilota. */}
              <CockpitInterior />
              <FieldEffects />
              <FieldDirector />
              <Helicopter />
              <EscortDrone />
              <OnFoot />
              <Units />
              <Jets />
            </>
          )}
        </Physics>
      )}
      {/* Espulsione del pilota: paracadute ed elicottero di recupero. */}
      {mounted > 12 && <PilotChute />}
      {mounted > 12 && <RescueHelicopter />}

      {/* In hangar un clic su un mech apre la sua baia. In missione il puntatore è del pilota. */}
      {testing || showroom ? null : BAY_LAYOUTS.map(({ id }) => <BayPicker key={`pick-${id}`} bayId={id} />)}

      {mounted > 12 && <CameraRig />}
      {mounted > 12 && <SoundBridge />}
      {mounted > 12 && <AdaptiveResolution highQuality={highQuality} />}
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Risoluzione adattiva                                                       */
/* -------------------------------------------------------------------------- */

const TARGET_FPS = 60
/** Sotto questa soglia si abbassa la risoluzione. */
const FPS_FLOOR = TARGET_FPS * 0.92
const WINDOW_MS = 1000
const DPR_MIN = 0.65
const DPR_STEP_DOWN = 0.1
const DPR_STEP_UP = 0.05
/** Finestre di attesa prima di riprovare a salire. */
const RAISE_COOLDOWN = 5
/** Dopo un tentativo fallito il tetto resta abbassato per questo numero di finestre. */
const CEILING_MEMORY = 45
/** Un fotogramma più lungo di così è un inciampo isolato (shader, fusione di un modello), non il ritmo della scena. */
const HITCH_MS = 100
/**
 * Finestre lente consecutive prima di abbassare. Un cambio di baia ne rallenta
 * una, la raffica di un Titan due: in entrambi i casi il carico è della CPU e
 * passa da solo, e abbassare la risoluzione non servirebbe.
 */
const SLOW_WINDOWS = 3

/**
 * Tiene il 3D a 60 fotogrammi al secondo regolando la risoluzione di
 * rendering. Si parte dalla risoluzione piena: se il frame rate scende la si
 * riduce, e quando regge la si riporta su un passo alla volta, ricordando per
 * un po' il livello che non ha retto. Gli inciampi isolati, come il cambio di
 * baia o l'avvio di un collaudo, non contano. L'interfaccia è DOM e resta nitida.
 */
function AdaptiveResolution({ highQuality }: { highQuality: boolean }) {
  const setDpr = useThree((state) => state.setDpr)
  const state = useRef({ frames: 0, since: 0, last: 0, stalled: 0, slow: 0, dpr: 1, cooldown: 0, ceiling: 1, ceilingAge: 0, raised: false })

  const max = Math.min(window.devicePixelRatio || 1, highQuality ? 2 : 1)

  useEffect(() => {
    const sample = state.current
    sample.dpr = max
    sample.ceiling = max
    sample.frames = 0
    sample.since = 0
    setDpr(max)
  }, [max, setDpr])

  useFrame(({ viewport }) => {
    const sample = state.current
    // R3F rimette il `dpr` del Canvas a ogni suo render: senza questo la scena restava a 1 dopo il primo cambio di vista.
    const wanted = Number(sample.dpr.toFixed(3))
    if (viewport.dpr !== wanted) setDpr(wanted)
    const now = performance.now()
    if (!sample.since) {
      sample.since = now
      sample.last = now
      sample.frames = 0
      sample.stalled = 0
      return
    }
    const frame = now - sample.last
    sample.last = now
    if (frame > HITCH_MS) sample.stalled += frame
    else sample.frames += 1
    const elapsed = now - sample.since
    if (elapsed < WINDOW_MS) return

    const measured = elapsed - sample.stalled
    const fps = measured > WINDOW_MS / 2 ? (sample.frames * 1000) / measured : TARGET_FPS
    sample.frames = 0
    sample.stalled = 0
    sample.since = now
    // Una scheda in secondo piano non dice nulla sulle prestazioni.
    if (document.hidden) return

    if (sample.ceilingAge > 0) {
      sample.ceilingAge -= 1
      if (sample.ceilingAge === 0) sample.ceiling = max
    }

    const slow = fps < FPS_FLOOR
    sample.slow = slow ? sample.slow + 1 : 0
    // Subito dopo un rialzo basta una finestra lenta per tornare indietro.
    const lower = sample.slow >= (sample.raised ? 1 : SLOW_WINDOWS)

    let next = sample.dpr
    if (lower) {
      if (sample.raised) {
        sample.ceiling = Math.max(DPR_MIN, sample.dpr - DPR_STEP_UP)
        sample.ceilingAge = CEILING_MEMORY
      }
      next = Math.max(DPR_MIN, sample.dpr - DPR_STEP_DOWN)
      sample.cooldown = RAISE_COOLDOWN
      sample.raised = false
    } else if (slow) {
      // Una sola finestra lenta può essere un cambio di scena: si aspetta la conferma.
    } else if (sample.cooldown > 0) {
      sample.cooldown -= 1
      sample.raised = false
    } else if (sample.dpr < sample.ceiling) {
      next = Math.min(sample.ceiling, sample.dpr + DPR_STEP_UP)
      sample.raised = true
      sample.cooldown = 1
    } else {
      sample.raised = false
    }

    if (Math.abs(next - sample.dpr) >= 0.001) {
      sample.dpr = next
      setDpr(Number(next.toFixed(3)))
    }
  })

  return null
}
