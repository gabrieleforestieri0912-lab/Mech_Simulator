import { floorRing, type Solid } from '../staticGeometry'

/* Pezzi comuni alle mappe e all'orizzonte: il generatore ripetibile e i crateri. */

export type Random = () => number

export function seeded(seed: number): Random {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Cratere: anello di terra smossa e fondo scuro. */
export function crater(x: number, z: number, radius: number): Solid[] {
  return [floorRing(radius * 0.7, radius, [x, 0.014, z], '#4b463f', 24), floorRing(0, radius * 0.7, [x, 0.012, z], '#2f2c29', 24)]
}
