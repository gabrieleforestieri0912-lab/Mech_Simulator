import type { Part, PartTier } from '@/types/mecha'

export function formatKg(kg: number): string {
  return `${Math.round(kg).toLocaleString('it-IT')} kg`
}

export function formatTons(kg: number): string {
  return `${(kg / 1000).toFixed(1)} t`
}

export function formatMW(mw: number): string {
  return `${mw >= 0 ? '+' : '−'}${Math.abs(mw).toFixed(1)} MW`
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('it-IT')
}

export function formatTime(date = new Date()): string {
  return date.toLocaleTimeString('it-IT', { hour12: false })
}

export function partPowerLabel(part: Part): string {
  if (part.category === 'reactor') return `${part.power.toFixed(1)} MW OUT`
  return `${Math.abs(part.power).toFixed(1)} MW`
}

export const TIER_COLOR: Record<PartTier, string> = {
  I: 'text-slate-300 border-slate-500/40 bg-slate-500/10',
  II: 'text-cyan-300 border-cyan-400/30 bg-cyan-400/10',
  III: 'text-amber-300 border-amber-400/30 bg-amber-400/10',
  IV: 'text-fuchsia-300 border-fuchsia-400/30 bg-fuchsia-400/10'
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Smorzamento frame-rate independent. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt))
}
