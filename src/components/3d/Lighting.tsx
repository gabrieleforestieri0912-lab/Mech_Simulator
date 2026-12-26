import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BAY_LAYOUTS } from '@/data/bays'
import { field } from '@/field/fieldState'
import { SUN_DIRECTION } from './field/MissionSky'
import { weather } from '@/lib/weather'
import { useBenchStore } from '@/store/useBenchStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useSettingsStore } from '@/store/useSettingsStore'

/* ============================================================================
 * Luci dell'hangar
 *
 * Tre sorgenti, scelte misurando il costo di ognuna su una GPU integrata:
 * - il cielo del capannone (emisfero), che riempie le ombre;
 * - il faro principale, di lato e dall'alto, che modella i volumi;
 * - le lampade a soffitto: un solo proiettore zenitale con una maschera che
 *   disegna un cono di luce su ogni baia. Sei proiettori veri costerebbero
 *   sei volte tanto per lo stesso risultato.
 * Faro e lampade proiettano ombre morbide (VSM): la sfumatura si calcola
 * quando la mappa viene ridisegnata, non a ogni pixel, quindi a scena ferma
 * costa quanto un'ombra netta. Il rovescio è che ridisegnarla costa il triplo:
 * per questo le mappe sono congelate finché niente si muove.
 * I riflessi sul metallo vengono da una mappa d'ambiente costruita una volta
 * all'avvio a partire da una stanza con le stesse plafoniere.
 * ========================================================================== */

/** Fotogrammi durante i quali le ombre si aggiornano dopo un cambiamento. */
const SHADOW_SETTLE_FRAMES = 12
const SHADOW_REFRESH_EVERY = 4

const KEY_MAP_SIZE = 2048
/** Mappa del faro mentre un mecha si muove: un quarto dei pixel da sfumare a ogni ridisegno. */
const KEY_MAP_SIZE_LIVE = 1024
const LAMPS_MAP_SIZE = 1024
/** Sfumatura dell'ombra del faro in texel, alla risoluzione piena. */
const KEY_SOFTNESS = 2.5

const LAMP_POSITION = new THREE.Vector3(0, 44, 4)
const LAMP_TARGET = new THREE.Vector3(0, 0, -3)
const LAMP_ANGLE = 0.62
const LAMP_NEAR = 12
const LAMP_FAR = 70
const COOKIE_SIZE = 512
/** Luce che le lampade danno fuori dai coni, rispetto al centro di un cono. */
const COOKIE_FLOOR = 0.2
/** Raggio a terra del cono di luce, in rapporto al raggio della piattaforma. */
const POOL_REACH = 1.55

/**
 * Maschera delle lampade: un disco sfumato per baia, disegnato nello spazio
 * del proiettore così ogni cono cade esattamente sulla sua piattaforma.
 */
function createLampCookie(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = COOKIE_SIZE
  canvas.height = COOKIE_SIZE
  const ctx = canvas.getContext('2d')
  const eye = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(LAMP_ANGLE * 2), 1, LAMP_NEAR, LAMP_FAR)
  eye.position.copy(LAMP_POSITION)
  eye.lookAt(LAMP_TARGET)
  eye.updateMatrixWorld()
  eye.updateProjectionMatrix()

  if (ctx) {
    const base = Math.round(COOKIE_FLOOR * 255)
    ctx.fillStyle = `rgb(${base},${base},${base})`
    ctx.fillRect(0, 0, COOKIE_SIZE, COOKIE_SIZE)
    ctx.globalCompositeOperation = 'lighter'
    const centre = new THREE.Vector3()
    const edge = new THREE.Vector3()
    for (const bay of BAY_LAYOUTS) {
      const reach = bay.platformRadius * POOL_REACH
      centre.set(bay.position[0], 2, bay.position[2]).project(eye)
      edge.set(bay.position[0] + reach, 2, bay.position[2]).project(eye)
      const u = (centre.x * 0.5 + 0.5) * COOKIE_SIZE
      const v = (1 - (centre.y * 0.5 + 0.5)) * COOKIE_SIZE
      const radius = Math.abs(edge.x - centre.x) * 0.5 * COOKIE_SIZE
      const gradient = ctx.createRadialGradient(u, v, 0, u, v, radius)
      gradient.addColorStop(0, 'rgba(255,255,255,1)')
      gradient.addColorStop(0.5, 'rgba(255,255,255,0.8)')
      gradient.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gradient
      ctx.beginPath()
      ctx.arc(u, v, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function createLamps(): THREE.SpotLight {
  // Senza decadimento: l'intensità è quella che arriva a terra, qualunque sia l'altezza.
  const lamps = new THREE.SpotLight('#fff1dc', 3.6, 0, LAMP_ANGLE, 1, 0)
  lamps.position.copy(LAMP_POSITION)
  lamps.target.position.copy(LAMP_TARGET)
  lamps.map = createLampCookie()
  // three.js applica la maschera solo ai proiettori che fanno ombra.
  lamps.castShadow = true
  lamps.shadow.mapSize.set(LAMPS_MAP_SIZE, LAMPS_MAP_SIZE)
  lamps.shadow.camera.near = LAMP_NEAR
  lamps.shadow.camera.far = LAMP_FAR
  lamps.shadow.radius = 2
  lamps.shadow.blurSamples = 8
  lamps.shadow.bias = -0.0004
  lamps.shadow.autoUpdate = false
  return lamps
}

function resetShadowMap(shadow: THREE.LightShadow): void {
  shadow.map?.dispose()
  shadow.map = null
  shadow.mapPass?.dispose()
  shadow.mapPass = null
}

interface HangarLightingProps {
  /** Qualcosa si muove: un mecha è in collaudo. */
  live: boolean
  /** All'aperto, nel campo di prova: cielo coperto e sole, lampade spente. */
  outdoor?: boolean
}

/**
 * Le stesse tre luci servono anche all'aperto: cambiano colore e intensità,
 * non numero, così passare dall'hangar alla città non ricompila gli shader.
 */
const INDOOR = { sky: '#cfd9e2', ground: '#57524b', hemisphere: 0.8, key: 2.1, keyColor: '#fff0dc', lamps: 3.6 }
const OUTDOOR = { sky: '#b9c7d3', ground: '#6b6458', hemisphere: 1.25, key: 3.8, keyColor: '#fff0dc', lamps: 0 }
/** Con la pioggia il sole resta dietro le nuvole: meno di metà della luce, fredda, e il cielo coperto che riempie le ombre. */
const RAINY = { key: 1.6, keyColor: new THREE.Color('#cfdbe6'), hemisphere: 1.9, sky: new THREE.Color('#9fadb8') }
const SUNNY = { keyColor: new THREE.Color(OUTDOOR.keyColor), sky: new THREE.Color(OUTDOOR.sky) }
/** All'aperto il sole sta lontano e la sua ombra copre i palazzi attorno al mech. */
const SUN_DISTANCE = 130
const OUTDOOR_SHADOW_HALF = 56
/** In missione l'ombra del sole si ridisegna venti volte al secondo, qualunque sia lo schermo. */
const LIVE_SUN_SECONDS = 0.045

export function HangarLighting({ live, outdoor = false }: HangarLightingProps) {
  const key = useRef<THREE.DirectionalLight>(null)
  const hemisphere = useRef<THREE.HemisphereLight>(null)
  const lamps = useMemo(createLamps, [])
  const pending = useRef(SHADOW_SETTLE_FRAMES)
  /** Ultimo ridisegno dell'ombra del sole, sull'orologio della scena. */
  const drawnAt = useRef(0)
  const keySize = live ? KEY_MAP_SIZE_LIVE : KEY_MAP_SIZE

  useEffect(
    () => () => {
      lamps.map?.dispose()
      lamps.dispose()
    },
    [lamps]
  )

  useEffect(() => {
    const shadow = key.current?.shadow
    if (!shadow) return
    shadow.mapSize.set(keySize, keySize)
    // La sfumatura è in texel: va scalata con la mappa perché l'ombra resti larga uguale.
    shadow.radius = (KEY_SOFTNESS * keySize) / KEY_MAP_SIZE
    resetShadowMap(shadow)
    pending.current = SHADOW_SETTLE_FRAMES
  }, [keySize])

  useEffect(() => {
    pending.current = SHADOW_SETTLE_FRAMES
  }, [live])

  useEffect(() => {
    const look = outdoor ? OUTDOOR : INDOOR
    hemisphere.current?.color.set(look.sky)
    hemisphere.current?.groundColor.set(look.ground)
    if (hemisphere.current) hemisphere.current.intensity = look.hemisphere
    if (key.current) {
      key.current.intensity = look.key
      key.current.color.set(look.keyColor)
    }
    lamps.intensity = look.lamps
    // L'ombra del sole all'aperto copre un riquadro largo attorno al mech, quella del faro solo la baia.
    const camera = key.current?.shadow.camera
    if (camera) {
      camera.left = outdoor ? -OUTDOOR_SHADOW_HALF : -36
      camera.right = outdoor ? OUTDOOR_SHADOW_HALF : 36
      camera.top = outdoor ? OUTDOOR_SHADOW_HALF : 26
      camera.bottom = outdoor ? -OUTDOOR_SHADOW_HALF : -26
      camera.far = outdoor ? SUN_DISTANCE * 2 : 90
      camera.updateProjectionMatrix()
    }
    pending.current = SHADOW_SETTLE_FRAMES
  }, [outdoor, lamps])

  // Riaccese dalle opzioni, le mappe congelate vanno ridisegnate: da spente non sono state aggiornate.
  useEffect(
    () =>
      useSettingsStore.subscribe((state, previous) => {
        if (state.shadows && !previous.shadows) pending.current = SHADOW_SETTLE_FRAMES
      }),
    []
  )

  // Un modulo montato o un collaudo avviato cambiano le ombre; un colpo a segno no.
  useEffect(
    () =>
      useHangarStore.subscribe((state, previous) => {
        const changed = state.bays.some((bay, index) => {
          const before = previous.bays[index]
          return bay.loadout !== before?.loadout || bay.testMode !== before?.testMode
        })
        if (changed) pending.current = SHADOW_SETTLE_FRAMES
      }),
    []
  )

  // Al banco di riparazione il mech lascia il posto al pezzo: le ombre sono altre.
  useEffect(
    () =>
      useBenchStore.subscribe((state, previous) => {
        if (state.bayId !== previous.bayId || state.key !== previous.key) pending.current = SHADOW_SETTLE_FRAMES
      }),
    []
  )

  /*
   * Ridisegnare una mappa delle ombre è la voce più cara del fotogramma, e a
   * scena ferma non cambia nulla: si ridisegnano solo per qualche fotogramma
   * dopo ogni modifica. In collaudo si ridisegnano a turni, mai due nello
   * stesso fotogramma.
   */
  useFrame(({ clock }) => {
    const keyShadow = key.current?.shadow
    if (!keyShadow) return
    // All'aperto il sole segue il mech: la mappa delle ombre copre sempre i dintorni del pilota.
    if (outdoor && key.current) {
      const p = field.player.position
      key.current.position.set(p.x + SUN_DIRECTION.x * SUN_DISTANCE, SUN_DIRECTION.y * SUN_DISTANCE, p.z + SUN_DIRECTION.z * SUN_DISTANCE)
      key.current.target.position.set(p.x, 0, p.z)
      key.current.target.updateMatrixWorld()
      const { rain } = weather
      key.current.intensity = THREE.MathUtils.lerp(OUTDOOR.key, RAINY.key, rain)
      key.current.color.lerpColors(SUNNY.keyColor, RAINY.keyColor, rain)
      if (hemisphere.current) {
        hemisphere.current.intensity = THREE.MathUtils.lerp(OUTDOOR.hemisphere, RAINY.hemisphere, rain)
        hemisphere.current.color.lerpColors(SUNNY.sky, RAINY.sky, rain)
      }
    } else if (key.current && key.current.target.position.lengthSq() > 0) {
      key.current.position.set(18, 34, 24)
      key.current.target.position.set(0, 0, 0)
      key.current.target.updateMatrixWorld()
    }
    if (live) {
      // A tempo e non a fotogrammi: su uno schermo veloce le ombre costerebbero il doppio senza che si veda.
      const now = clock.elapsedTime
      if (now < drawnAt.current || now - drawnAt.current >= LIVE_SUN_SECONDS) {
        drawnAt.current = now
        keyShadow.needsUpdate = true
      }
      return
    }
    if (pending.current <= 0) return
    pending.current -= 1
    if (pending.current % SHADOW_REFRESH_EVERY === 0) {
      keyShadow.needsUpdate = true
      lamps.shadow.needsUpdate = true
    }
  })

  return (
    <>
      <hemisphereLight ref={hemisphere} args={[INDOOR.sky, INDOOR.ground, INDOOR.hemisphere]} />
      <directionalLight
        ref={key}
        castShadow
        position={[18, 34, 24]}
        intensity={2.1}
        color="#fff0dc"
        shadow-camera-near={4}
        shadow-camera-far={90}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-blurSamples={8}
        shadow-autoUpdate={false}
        shadow-bias={-0.0004}
      />
      <primitive object={lamps} />
      <primitive object={lamps.target} />
      <StudioEnvironment />
    </>
  )
}

/* -------------------------------------------------------------------------- */
/* Riflessi                                                                   */
/* -------------------------------------------------------------------------- */

const ENVIRONMENT_INTENSITY = 0.8

/** Stanza scura con una griglia di plafoniere accese: ciò che il metallo riflette. */
function buildReflectionRoom(): { room: THREE.Scene; dispose: () => void } {
  const room = new THREE.Scene()
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const walls = new THREE.MeshBasicMaterial({ color: '#23272b', side: THREE.BackSide })
  const ground = new THREE.MeshBasicMaterial({ color: '#4a4c4d' })
  // Oltre il bianco: le plafoniere devono restare la cosa più luminosa anche sfocate.
  const panels = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.6, 6) })

  const shell = new THREE.Mesh(geometry, walls)
  shell.scale.set(40, 20, 40)
  room.add(shell)
  const floor = new THREE.Mesh(geometry, ground)
  floor.scale.set(40, 0.1, 40)
  floor.position.y = -10
  room.add(floor)
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -1; j <= 1; j += 1) {
      const panel = new THREE.Mesh(geometry, panels)
      panel.scale.set(5, 0.1, 2.4)
      panel.position.set(i * 11, 9.9, j * 11)
      room.add(panel)
    }
  }
  // Due file di neon verticali, fredde dietro e calde di lato: disegnano un filo di luce
  // sui bordi dei mech scuri, che altrimenti si confondono con la parete.
  const cold = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.5, 6) })
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2.2) })
  for (const x of [-14, -5, 5, 14]) {
    const tube = new THREE.Mesh(geometry, cold)
    tube.scale.set(0.9, 13, 0.1)
    tube.position.set(x, 1, -19.8)
    room.add(tube)
  }
  for (const side of [-1, 1]) {
    const tube = new THREE.Mesh(geometry, warm)
    tube.scale.set(0.1, 9, 1.6)
    tube.position.set(side * 19.8, 0, 5)
    room.add(tube)
  }
  return {
    room,
    dispose: () => {
      cold.dispose()
      warm.dispose()
      geometry.dispose()
      walls.dispose()
      ground.dispose()
      panels.dispose()
    }
  }
}

/**
 * Mappa d'ambiente per i materiali metallici dei mecha. I materiali
 * dell'hangar non la leggono, quindi il costo cade solo sui mecha.
 */
export function StudioEnvironment() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl)
    const { room, dispose } = buildReflectionRoom()
    const target = generator.fromScene(room, 0.04)
    dispose()
    generator.dispose()
    scene.environment = target.texture
    scene.environmentIntensity = ENVIRONMENT_INTENSITY
    return () => {
      scene.environment = null
      target.dispose()
    }
  }, [gl, scene])

  return null
}
