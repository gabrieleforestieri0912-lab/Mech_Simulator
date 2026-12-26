import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Physics } from '@react-three/rapier'
import * as THREE from 'three'
import { BAY_LAYOUTS } from '@/data/bays'
import { installFrameProbe } from '@/dev/frameProbe'
import { readGlRenderer, useQualityTier, useQualityStore } from '@/store/useQualityStore'
import { useBootStore } from '@/store/useBootStore'
import { useFieldStore } from '@/field/fieldState'
import { useBenchStore } from '@/store/useBenchStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import { usePauseStore } from '@/store/usePauseStore'
import { useRoomStore } from '@/store/useRoomStore'
import { osservaContestoGrafico } from '@/store/useGraficaStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { BayPicker } from './BayPicker'
import { BayPlatform } from './BayPlatform'
import { BenchScene } from './BenchScene'
import { CameraRig } from './CameraRig'
import { CockpitInterior } from './field/CockpitInterior'
import { Enemies } from './field/Enemies'
import { FieldCamera } from './field/FieldCamera'
import { FallenWeapons } from './field/FallenWeapons'
import { FieldEffects } from './field/FieldEffects'
import { Mates } from './field/Mates'
import { MissionSky } from './field/MissionSky'
import { FieldDirector } from './field/FieldDirector'
import { FieldBackdrop } from './field/FieldBackdrop'
import { FieldMap } from './field/FieldMap'
import { PilotChute } from './field/Ejection'
import { EscortDrone } from './field/Escort'
import { OnFoot } from './field/OnFoot'
import { Fleet } from './field/Fleet'
import { Units } from './field/Units'
import { Carriers, Helicopter, RescueHelicopter } from './field/Helicopter'
import { Jets } from './field/Jets'
import { HangarCrew } from './HangarCrew'
import { HangarEnvironment } from './HangarEnvironment'
import { HangarMachines } from './HangarMachines'
import { CircuitSparks } from './CircuitSparks'
import { HangarLighting } from './Lighting'
import { MechaAssembly } from './mecha/MechaAssembly'
import { AdaptiveResolution, FrameLimiter, useFrameCap } from './FramePacing'
import { FOV } from './orbit'
import { LOOKS, setLook } from './post'
import { ProjectileSystem } from './ProjectileSystem'
import { Rain } from './Rain'
import { Showroom } from './Showroom'
import { StationView } from './StationCamera'
import { SoundBridge } from './SoundBridge'
import { PhysicsStage } from './TestRange'
import { SceneWarmup } from './SceneWarmup'

/* ============================================================================
 * Scena principale: hangar, sei baie, fisica Rapier e poligono di collaudo.
 * La luce è quella di un capannone (Lighting.tsx); su qualità alta un passaggio finale la rifinisce (post.ts).
 * La simulazione è in pausa finché nessuna baia è in collaudo.
 * ========================================================================== */

const BACKGROUND = '#1b1e21'
/** Fondo della sala del mech: quasi nero, appena freddo. */
const SHOWROOM = '#0e1012'
/** Cielo coperto sopra la città: si vede solo dove il cielo a cupola non arriva. */
const SKY = '#aeb1ad'
const SCENE_CAMERA = { position: [0, 6, 26] as [number, number, number], fov: FOV, near: 0.5, far: 260 }
const GL_OPTIONS = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' as const }

export function HangarScene() {
  const anyTestMode = useHangarStore((state) => state.bays.some((bay) => bay.testMode))
  const tier = useQualityTier()
  // Con la scheda aperta la scena è coperta: niente fotogrammi da disegnare.
  const dossier = useHangarStore((state) => state.dossierOpen)
  const companyView = useCompanyStore((state) => state.view)
  // In collaudo la scena non si ferma mai: proiettili e fisica devono andare avanti.
  // La fermano il menu di pausa, la guida e le opzioni: lì il pilota non ha le mani sui comandi.
  // In squadra no: gli altri vanno avanti.
  const help = useHangarStore((state) => state.helpOpen)
  const options = useSettingsStore((state) => state.open)
  const shadows = useSettingsStore((state) => state.shadows)
  const squad = useRoomStore((state) => state.room !== null)
  const menu = usePauseStore((state) => state.view !== null)
  const held = anyTestMode && (help || options || menu) && !squad
  // Dietro la copertina di caricamento la scena si prepara: i fotogrammi servono, la fisica aspetta.
  const covered = useBootStore((state) => state.stage !== 'ready')
  const assets = useBootStore((state) => state.stage === 'assets')
  const cap = useFrameCap()
  const limited = Number.isFinite(cap)
  const paused = held || (!covered && (dossier || companyView !== null) && !anyTestMode)

  return (
    <Canvas
      // Il filtro delle ombre va dichiarato qui: R3F lo reimposta a ogni render del Canvas.
      shadows={shadows ? 'variance' : false}
      dpr={1}
      frameloop={paused || limited ? 'never' : 'always'}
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
      <ContestoGrafico />
      <ShadowSwitch enabled={shadows} />
      <SceneWarmup />
      {limited && !paused ? <FrameLimiter cap={cap} /> : null}
    </Canvas>
  )
}

/** Se la scheda video interrompe la scena l'utente lo sa, e la scena può tornare da sola; il Canvas smontato smette di essere ascoltato. */
function ContestoGrafico() {
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => osservaContestoGrafico(canvas), [canvas])
  return null
}

/**
 * Ombre accese o spente dalle opzioni. Il Canvas ne dichiara il filtro; qui si ricompilano i materiali,
 * perché three.js non si accorge da solo che il renderer ha smesso di proiettare (o ricominciato).
 */
function ShadowSwitch({ enabled }: { enabled: boolean }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const first = useRef(true)
  useEffect(() => {
    gl.shadowMap.enabled = enabled
    if (first.current) {
      first.current = false
      return
    }
    scene.traverse((object) => {
      const { material } = object as THREE.Mesh
      for (const one of Array.isArray(material) ? material : material ? [material] : []) one.needsUpdate = true
    })
  }, [gl, scene, enabled])
  return null
}

/** In un capannone lungo duecentosessanta metri l'aria si vede: velo di polvere fra un mech e la parete. */
function HangarAir({ showroom, station }: { showroom: boolean; station: boolean }) {
  const scene = useThree((state) => state.scene)
  // In un effetto, come il cielo della missione: così chi esce ripulisce prima che l'altro entri.
  useEffect(() => {
    // Nella sala del mech il buio comincia subito dietro la piattaforma.
    // Dall'alto sulla stazione l'aria non si vede: la foschia comincia oltre la base intera.
    scene.fog = showroom ? new THREE.Fog(SHOWROOM, 20, 62) : station ? new THREE.Fog('#414950', 1200, 3000) : new THREE.Fog('#414950', 24, 165)
    return () => {
      scene.fog = null
    }
  }, [scene, showroom, station])
  return <color attach="background" args={[showroom ? SHOWROOM : BACKGROUND]} />
}

/** Ogni luogo ha la sua taratura del colore. */
function PlaceLook({ place }: { place: 'mission' | 'showroom' | 'station' | 'hangar' }) {
  const map = useFieldStore((state) => state.map)
  useEffect(() => setLook(LOOKS[place === 'mission' ? map : place]), [place, map])
  return null
}

function SceneContent({ physicsPaused, highQuality }: { physicsPaused: boolean; highQuality: boolean }) {
  // Solo ciò che cambia la composizione della scena: lo stato del bersaglio,
  // che cambia a ogni colpo, qui non deve far ridisegnare nulla.
  const activeBay = useHangarStore((state) => state.activeBay)
  const testing = useHangarStore((state) => state.bays[state.activeBay - 1]?.testMode ?? false)
  // Scelto un mech si entra nella sua sala: l'hangar e gli altri mech si spengono, senza smontarli.
  const showroom = useHangarStore((state) => state.cameraMode === 'bay') && !testing
  // Al banco di riparazione anche il mech si fa da parte: resta la sua centralina aperta.
  const bench = useBenchStore((state) => state.bayId !== null) && showroom
  // La vista dell'intera stazione: camera in alto, tetto del capannone tolto, baie scelte con un clic.
  const station = useHangarStore((state) => state.cameraMode === 'station') && !testing
  // All'avvio un passo per fotogramma, in quest'ordine: è anche l'ordine in cui i pezzi si aggiornano a ogni fotogramma.
  const mounted = useBootStore((state) => state.mounted)

  return (
    <>
      {/* In missione il cielo fisico fa da sfondo, da mappa d'ambiente e da foschia. */}
      {testing ? <FieldBackdrop bayId={activeBay} /> : null}
      {testing ? <MissionSky /> : <HangarAir showroom={showroom} station={station} />}

      <HangarLighting live={testing} outdoor={testing} />
      <Rain outdoor={testing} hidden={showroom} />
      <PlaceLook place={testing ? 'mission' : showroom ? 'showroom' : station ? 'station' : 'hangar'} />

      {/* L'hangar resta montato durante il collaudo, nascosto: al ritorno non va ricaricato nulla. */}
      <group visible={!testing && !showroom}>
        {mounted > 0 && <HangarEnvironment />}
        {mounted > 1 && <HangarCrew />}
        {mounted > 1 && (
          <Suspense fallback={null}>
            <HangarMachines />
          </Suspense>
        )}
      </group>
      <group visible={!testing}>
        {BAY_LAYOUTS.map((layout) => (
          <group key={layout.id} visible={!showroom || (layout.id === activeBay && !bench)}>
            <BayPlatform bayId={layout.id} active={layout.id === activeBay} bare={showroom} />
          </group>
        ))}
      </group>
      {showroom ? bench ? <BenchScene bayId={activeBay} /> : <Showroom bayId={activeBay} /> : null}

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
            <MechaAssembly key={`mecha-${id}`} bayId={id} active={id === activeBay} cleared={testing && id !== activeBay} veiled={showroom && (bench || id !== activeBay)} />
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
              <FallenWeapons />
              <FieldDirector />
              <Helicopter />
              <Carriers />
              <EscortDrone />
              <OnFoot />
              <Fleet />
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
      {testing || showroom || station ? null : BAY_LAYOUTS.map(({ id }) => <BayPicker key={`pick-${id}`} bayId={id} />)}

      {/* La vista della stazione ha la sua camera e i suoi segni sulle baie: prende il posto della regia dell'hangar. */}
      {mounted > 12 && (station ? <StationView /> : <CameraRig />)}
      {mounted > 12 && <SoundBridge />}
      {mounted > 12 && <AdaptiveResolution highQuality={highQuality} />}
    </>
  )
}
