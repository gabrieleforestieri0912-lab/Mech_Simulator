import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sound } from '@/audio/engine'
import { field, useFieldStore } from '@/field/fieldState'
import { sparkBus } from '@/lib/events'
import { animateStatusLights } from './materials'

/** Nome dei punti da cui un mech può fare scintille: elettronica, reattore, consolle. */
export const SPARK_ANCHOR = 'spark-anchor'
/** Ogni quanto si rifà l'elenco dei punti, secondi: i mech cambiano pezzi di rado. */
const SURVEY_EVERY = 4
const SPARK_COLORS = ['#d8f1ff', '#bfe4ff', '#ffe3a8']

function shown(object: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false
  }
  return true
}

/**
 * Le scariche dei circuiti: ogni tanto un connettore, un modulo dell'elettronica o
 * il reattore di un mech sputa qualche scintilla con uno schiocco. In missione
 * capita più spesso quanto più il mech è colpito. Fa anche respirare le spie.
 */
export function CircuitSparks() {
  const scene = useThree((state) => state.scene)
  const anchors = useRef<THREE.Object3D[]>([])
  const surveyed = useRef(-Infinity)
  const nextAt = useRef(1.5)
  const point = useRef(new THREE.Vector3())

  useFrame((state) => {
    const t = state.clock.elapsedTime
    animateStatusLights(t)
    if (t - surveyed.current > SURVEY_EVERY) {
      surveyed.current = t
      const found: THREE.Object3D[] = []
      scene.traverse((object) => {
        if (object.name === SPARK_ANCHOR) found.push(object)
      })
      anchors.current = found
    }
    if (t < nextAt.current) return
    const visible = anchors.current.filter(shown)
    // In missione le scintille vengono dal mech del pilota, tanto più fitte quanto è malridotto.
    const testing = useFieldStore.getState().phase === 'combat'
    let wear = 0
    if (testing) {
      const zones = Object.values(field.player.zones)
      wear = 1 - zones.reduce((sum, value) => sum + value, 0) / Math.max(1, zones.length)
    }
    nextAt.current = t + (testing ? 1.2 + Math.random() * 6 * (1 - wear) : 0.9 + Math.random() * 2.6)
    if (visible.length === 0 || (testing && Math.random() > 0.15 + wear * 1.5)) return
    const anchor = visible[Math.floor(Math.random() * visible.length)]
    anchor.getWorldPosition(point.current)
    const position = point.current.toArray() as [number, number, number]
    sparkBus.emit({ position, color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)], size: 0.3 + Math.random() * 0.25 })
    sound.zap(position)
  })

  return null
}

/** Punto di scarica dentro un pezzo: non si vede, serve a sapere da dove partono le scintille. */
export function SparkAnchor({ position }: { position: [number, number, number] }) {
  return <group name={SPARK_ANCHOR} position={position} />
}
