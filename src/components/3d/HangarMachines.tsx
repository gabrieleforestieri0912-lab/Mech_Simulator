import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import macchineUrl from '@/assets/models/macchine.glb?inline'
import { BAY_LAYOUTS, PLATFORM_TOP } from '@/data/bays'
import { WORLD_SCALE } from '@/lib/scale'
import { getWeatheringTexture } from '@/lib/surfaces'
import { getGlowTexture } from '@/lib/textures'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'
import type { Vec3 } from '@/types/mecha'
import { CRANE_Y, buildBridge } from './HangarEnvironment'
import { JOBS, jobPoint, jobWorking } from './hangarJobs'
import { armPose, craneAt, HOOK_LOW, LINK, SHOULDER, TORSO } from './hangarMotion'
import { mergeSolids } from './staticGeometry'
import { wornMaterial } from './surfaces'
import { bayYaw } from './turntable'

/* ============================================================================
 * Le macchine dell'hangar
 * Un braccio robot per baia che salda un pezzo di corazza sul banco, dove `HangarCrew` accende l'arco, il
 * carroponte che sposta una turbina da una piazzola all'altra, i ventilatori sotto il
 * tetto e i lampeggianti di chi è al lavoro. I modelli stanno in `macchine.glb`
 * (`tools/modelli/blender/macchine.py`); i movimenti in `hangarMotion.ts`.
 * ========================================================================== */

useGLTF.preload(macchineUrl)

/** Con «riduci animazioni» l'hangar si muove lo stesso, perché è la scena e non un effetto: si spengono solo i lampi. */
const NO_FLASHES = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const unit = 1 / WORLD_SCALE
/** Ventilatori: posto e giri, sotto i proiettori e fuori dalle corse del carroponte. */
const FANS: Array<[number, number, number]> = [[-19, 5, 1.5], [0, 13, 1.25], [19, 5, 1.4], [-10, 22, 1.3], [10, 22, 1.55]]
const FAN_Y = 12.5

const at = new THREE.Vector3()
const size = new THREE.Vector3()
const turn = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const right = new THREE.Vector3(1, 0, 0)
const up = new THREE.Vector3(0, 1, 0)
const matrix = new THREE.Matrix4()

export function HangarMachines() {
  const { nodes } = useGLTF(macchineUrl)
  const scene = useMemo(() => {
    const material = wornMaterial(1, 0, 0)
    const group = new THREE.Group()
    const own: THREE.InstancedMesh[] = []
    const many = (name: string, count: number, shadow = true) => {
      const mesh = new THREE.InstancedMesh((nodes[name] as THREE.Mesh).geometry, material, count)
      mesh.frustumCulled = false
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      group.add(mesh)
      own.push(mesh)
      return mesh
    }
    const single = (name: string) => {
      const mesh = new THREE.Mesh((nodes[name] as THREE.Mesh).geometry, material)
      mesh.scale.setScalar(unit)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }
    const steel = new THREE.MeshLambertMaterial({ vertexColors: true, map: getWeatheringTexture() })
    const bridge = new THREE.Mesh(mergeSolids(buildBridge()), steel)
    bridge.castShadow = true
    group.add(bridge)
    const cable = new THREE.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, -0.5, 0)
    const rope = new THREE.MeshLambertMaterial({ color: '#1c1d1e' })
    const cables = [-0.12, 0.12].map(() => {
      const mesh = new THREE.Mesh(cable, rope)
      group.add(mesh)
      return mesh
    })
    const welds = JOBS.flatMap((job, index) => (job.kind === 'weld' ? [{ job, index, layout: BAY_LAYOUTS.find(({ id }) => id === job.bay)! }] : []))
    const lamps = Array.from({ length: welds.length + 2 }, () => {
      const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ff9a2e', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
      group.add(lamp)
      return lamp
    })
    const robots = welds.map((weld) => {
      const side = Math.sign(weld.job.at[0])
      const titan = weld.layout.mechClass === 'titan'
      return { ...weld, base: (titan ? [side * 4.3, 1.1] : [side * 3.4, 1.5]) as [number, number], tip: new THREE.Vector3(-side * 1, 6, 1.5) }
    })
    const n = robots.length
    return {
      group, own, material, steel, cable, rope, bridge, cables, robots, lamps,
      base: many('robot-base', n), torso: many('robot-torso', n), upper: many('robot-braccio', n), fore: many('robot-avambraccio', n), benches: many('banco', n),
      hubs: many('ventola-mozzo', FANS.length, false), fans: many('ventola', FANS.length, false), beacons: many('lampeggiante', n + 2, false),
      trolley: single('carrello'), hook: single('gancio'), load: single('carico')
    }
  }, [nodes])

  useEffect(
    () => () => {
      for (const mesh of scene.own) mesh.dispose()
      for (const lamp of scene.lamps) lamp.material.dispose()
      scene.bridge.geometry.dispose()
      for (const item of [scene.material, scene.steel, scene.cable, scene.rope]) item.dispose()
    },
    [scene]
  )

  useFrame(({ clock }, rawDelta) => {
    const { cameraMode, bays } = useHangarStore.getState()
    // Stessa regola delle maestranze: in missione o nella sala di un mech l'hangar è spento.
    if (cameraMode === 'bay' || bays.some((bay) => bay.testMode)) return
    const now = clock.elapsedTime
    const delta = Math.min(rawDelta, 0.1)
    const { wear } = useCompanyStore.getState()
    const { robots, lamps } = scene
    const beacon = (slot: number, position: Vec3, lit: boolean) => {
      scene.beacons.setMatrixAt(slot, matrix.compose(at.set(...position), turn.identity(), size.setScalar(unit)))
      const lamp = lamps[slot]
      // Uno specchio che gira: un lampo a ogni giro, non un acceso e spento.
      const flash = NO_FLASHES ? 0.3 : Math.max(0, Math.sin(now * 5.5 + slot * 1.7)) ** 6
      lamp.visible = lit
      lamp.position.set(position[0], position[1] + 0.1, position[2])
      lamp.scale.setScalar(0.12 + flash * 0.75)
      lamp.material.opacity = 0.25 + flash * 0.75
    }

    /* ---- Bracci robot ---- */
    robots.forEach((robot, slot) => {
      const { job, index, layout, base, tip } = robot
      const yaw = bayYaw(job.bay)
      const working = jobWorking(index, now) && wear[job.bay]?.status !== 'empty' && wear[job.bay]?.status !== 'recovering'
      const point = jobPoint(job, now)
      // In attesa si ritira e guarda il lavoro da sopra, muovendosi appena.
      if (working) at.set((point[0] - base[0]) * WORLD_SCALE, point[1] * WORLD_SCALE, (point[2] - base[1]) * WORLD_SCALE)
      else at.set((point[0] - base[0]) * WORLD_SCALE * 0.35 + Math.sin(now * 0.5 + slot) * 0.6, 7.2 + Math.sin(now * 0.31 + slot * 2) * 0.5, (point[2] - base[1]) * WORLD_SCALE * 0.35)
      tip.lerp(at, 1 - Math.exp(-delta * 2.6))
      const pose = armPose([tip.x, tip.y, tip.z])
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
      const x = layout.position[0] + base[0] * cos + base[1] * sin
      const z = layout.position[2] - base[0] * sin + base[1] * cos
      scene.base.setMatrixAt(slot, matrix.compose(at.set(x, PLATFORM_TOP, z), turn.setFromAxisAngle(up, yaw), size.setScalar(unit)))
      const [bx, , bz] = job.at
      scene.benches.setMatrixAt(slot, matrix.compose(at.set(layout.position[0] + bx * cos + bz * sin, PLATFORM_TOP, layout.position[2] - bx * sin + bz * cos), turn, size))
      const swing = yaw + pose.yaw
      scene.torso.setMatrixAt(slot, matrix.compose(at.set(x, PLATFORM_TOP + TORSO * unit, z), turn.setFromAxisAngle(up, swing), size))
      const shoulder = PLATFORM_TOP + SHOULDER * unit
      turn.setFromAxisAngle(up, swing).multiply(lean.setFromAxisAngle(right, pose.upper))
      scene.upper.setMatrixAt(slot, matrix.compose(at.set(x, shoulder, z), turn, size))
      const [reach, rise] = [Math.sin(pose.upper) * LINK * unit, Math.cos(pose.upper) * LINK * unit]
      turn.setFromAxisAngle(up, swing).multiply(lean.setFromAxisAngle(right, pose.fore))
      scene.fore.setMatrixAt(slot, matrix.compose(at.set(x + Math.sin(swing) * reach, shoulder + rise, z + Math.cos(swing) * reach), turn, size))
      const side = Math.sign(base[0]) * 0.36
      beacon(slot, [x + side * cos - 0.3 * sin, PLATFORM_TOP + 0.38, z - side * sin - 0.3 * cos], working)
    })

    /* ---- Carroponte ---- */
    const crane = craneAt(now)
    scene.bridge.position.z = crane.z
    scene.trolley.position.set(crane.x, CRANE_Y + 0.42, crane.z)
    const drop = CRANE_Y + 0.55 - crane.hook
    const hx = crane.x + Math.sin(crane.sway) * drop
    scene.cables.forEach((cable, k) => {
      cable.position.set(crane.x + (k ? 0.06 : -0.06), CRANE_Y + 0.55, crane.z)
      cable.rotation.z = crane.sway
      cable.scale.y = drop
    })
    scene.hook.position.set(hx, crane.hook, crane.z)
    scene.hook.rotation.z = crane.sway
    if (crane.resting) scene.load.position.set(crane.resting[0], HOOK_LOW, crane.resting[1])
    else scene.load.position.copy(scene.hook.position)
    scene.load.rotation.z = crane.resting ? 0 : crane.sway
    for (const [k, side] of [-1, 1].entries()) beacon(robots.length + k, [side * 14, CRANE_Y - 0.72, crane.z], crane.moving)

    /* ---- Ventilatori: con il tetto tolto, nella vista della stazione, spariscono anche loro ---- */
    scene.hubs.visible = scene.fans.visible = cameraMode !== 'station'
    FANS.forEach(([x, z, speed], slot) => {
      scene.hubs.setMatrixAt(slot, matrix.compose(at.set(x, FAN_Y, z), turn.identity(), size.setScalar(unit)))
      scene.fans.setMatrixAt(slot, matrix.compose(at, turn.setFromAxisAngle(up, now * speed + slot), size))
    })
    for (const mesh of scene.own) mesh.instanceMatrix.needsUpdate = true
  })

  return <primitive object={scene.group} />
}
