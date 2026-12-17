import { useEffect, useRef, type RefObject } from 'react'
import type { RapierRigidBody } from '@react-three/rapier'
import { impactBus, shakeBus } from '@/lib/events'
import type { MechRig } from '@/sim/rig'
import type { Vec3 } from '@/types/mecha'

const IMPACT_COUNT = 3
/** Quantità di moto di ogni impatto cinetico, N·s. */
const IMPACT_MOMENTUM: [number, number] = [6000, 16000]
const IMPACT_COLORS = ['#fbbf24', '#f87171']

/**
 * Stress test: tre impatti cinetici in punti casuali dello scafo, con direzione
 * prevalentemente orizzontale. Sono impulsi veri applicati nel punto colpito:
 * un telaio pesante e ben piantato li assorbe, uno leggero o al limite cade.
 */
export function useStressTest(stressTick: number, rig: MechRig, hull: RefObject<RapierRigidBody>): void {
  const lastTick = useRef(stressTick)

  useEffect(() => {
    if (stressTick === lastTick.current) return
    lastTick.current = stressTick
    const body = hull.current
    if (!body) return

    const { width, height, depth, bottomY } = rig.hull
    const rotation = body.rotation()
    const origin = body.translation()
    // Yaw del telaio: i punti locali vanno portati nel mondo senza allocare matrici.
    const yaw = Math.atan2(2 * (rotation.w * rotation.y + rotation.x * rotation.z), 1 - 2 * (rotation.y * rotation.y + rotation.x * rotation.x))
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)

    for (let index = 0; index < IMPACT_COUNT; index += 1) {
      const local: Vec3 = [(Math.random() - 0.5) * width, bottomY + Math.random() * height, (Math.random() - 0.5) * depth]
      const point = {
        x: origin.x + local[0] * cos + local[2] * sin,
        y: origin.y + local[1],
        z: origin.z - local[0] * sin + local[2] * cos
      }
      const heading = Math.random() * Math.PI * 2
      const momentum = IMPACT_MOMENTUM[0] + Math.random() * (IMPACT_MOMENTUM[1] - IMPACT_MOMENTUM[0])
      body.applyImpulseAtPoint(
        { x: Math.cos(heading) * momentum, y: (Math.random() - 0.3) * momentum * 0.25, z: Math.sin(heading) * momentum },
        point,
        true
      )
      impactBus.emit({ position: [point.x, point.y, point.z], color: IMPACT_COLORS[index % IMPACT_COLORS.length], scale: 1.8, surface: 'mech' })
    }
    shakeBus.emit(0.7)
  }, [stressTick, rig, hull])
}
