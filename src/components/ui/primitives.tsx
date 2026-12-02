import type { CSSProperties, ReactNode } from 'react'
import type { PartTier } from '@/types/mecha'
import { TIER_COLOR } from '@/lib/format'

/* ============================================================================
 * Small presentational primitives shared by every HUD panel.
 * ========================================================================== */

export function Panel({
  title,
  subtitle,
  right,
  children,
  className = '',
  bodyClassName = '',
  scroll = false
}: {
  title: string
  subtitle?: string
  right?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  scroll?: boolean
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title truncate">{title}</h2>
          {subtitle ? <p className="panel-sub truncate">{subtitle}</p> : null}
        </div>
        {right ? <div className="flex shrink-0 items-center gap-1.5">{right}</div> : null}
      </header>
      <div className={`panel-body ${scroll ? 'flex-1 overflow-y-auto' : ''} ${bodyClassName}`}>{children}</div>
    </section>
  )
}

export type Tone = 'holo' | 'ice' | 'amber' | 'danger' | 'violet' | 'slate'

export const TONE_COLOR: Record<Tone, string> = {
  holo: 'rgb(94 234 212)',
  ice: 'rgb(125 211 252)',
  amber: 'rgb(251 191 36)',
  danger: 'rgb(248 113 113)',
  violet: 'rgb(192 132 252)',
  slate: 'rgb(148 163 184)'
}

export const TONE_TEXT: Record<Tone, string> = {
  holo: 'text-holo',
  ice: 'text-ice',
  amber: 'text-warning',
  danger: 'text-danger',
  violet: 'text-fuchsia-300',
  slate: 'text-slate-400'
}

export function Meter({
  label,
  value,
  max,
  display,
  tone = 'holo',
  hint,
  height = 6,
  invert = false
}: {
  label: string
  value: number
  max: number
  display: string
  tone?: Tone
  hint?: string
  height?: number
  invert?: boolean
}) {
  const ratio = max > 0 ? value / max : value > 0 ? 1 : 0
  const pct = Math.max(0, Math.min(1, ratio))
  const over = ratio > 1.001
  const color = over ? TONE_COLOR.danger : TONE_COLOR[tone]
  const style: CSSProperties = {
    width: `${pct * 100}%`,
    background: invert
      ? `linear-gradient(90deg, ${color}55, ${color})`
      : `linear-gradient(90deg, ${color}aa, ${color})`,
    color
  }

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="font-tech text-[9px] uppercase tracking-[0.13em] text-slate-400/75">{label}</span>
        <span className={`font-tech text-[10px] tracking-wide ${over ? 'text-danger' : TONE_TEXT[tone]}`}>{display}</span>
      </div>
      <div className="meter-track" style={{ height }}>
        <div className="meter-fill" style={style} />
      </div>
      {hint ? <p className="mt-1 font-tech text-[8.5px] uppercase tracking-[0.08em] text-slate-500/70">{hint}</p> : null}
    </div>
  )
}

export function StatCell({
  label,
  value,
  unit,
  tone = 'holo',
  className = ''
}: {
  label: string
  value: string
  unit?: string
  tone?: Tone
  className?: string
}) {
  return (
    <div className={`stat-cell ${className}`}>
      <p className="stat-label">{label}</p>
      <p className={`stat-value ${TONE_TEXT[tone]}`}>
        {value}
        {unit ? <span className="ml-0.5 font-tech text-[9px] font-normal tracking-wide text-slate-500">{unit}</span> : null}
      </p>
    </div>
  )
}

export function TierBadge({ tier }: { tier: PartTier }) {
  return (
    <span className={`border px-1 py-[1px] font-tech text-[8px] leading-none tracking-[0.1em] ${TIER_COLOR[tier]}`}>
      T{tier}
    </span>
  )
}

export function Dot({ tone = 'holo', pulse = false }: { tone?: Tone; pulse?: boolean }) {
  return (
    <span
      className={`inline-block h-1.5 w-1.5 rounded-full ${pulse ? 'live-dot' : ''}`}
      style={{ background: TONE_COLOR[tone], boxShadow: `0 0 8px ${TONE_COLOR[tone]}` }}
    />
  )
}

export function KeyHint({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>
}

export function Divider({ className = '' }: { className?: string }) {
  return <div className={`divider my-2 ${className}`} />
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-[60px] items-center justify-center border border-dashed border-slate-500/20 px-3 py-4 text-center">
      <p className="font-tech text-[9px] uppercase leading-relaxed tracking-[0.12em] text-slate-500/70">{children}</p>
    </div>
  )
}
