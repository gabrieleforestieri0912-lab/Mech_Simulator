import type { ReactNode } from 'react'
import type { LogLevel, PartTier } from '@/types/mecha'

/* ============================================================================
 * Primitive di presentazione condivise dai pannelli.
 * ========================================================================== */

/** Stato semantico: l'unico motivo per cui un elemento prende colore. */
export type Status = 'neutral' | 'ok' | 'warn' | 'crit' | 'accent'

export const LEVEL_STATUS: Record<LogLevel, Status> = {
  info: 'neutral',
  success: 'ok',
  warning: 'warn',
  critical: 'crit'
}

const STATUS_TEXT: Record<Status, string> = {
  neutral: 'text-fg',
  ok: 'text-fg',
  warn: 'text-warn',
  crit: 'text-crit',
  accent: 'text-accent'
}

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
    <section className={`panel panel-enter ${className}`}>
      <header className="panel-head">
        <div className="min-w-0">
          <h2 className="panel-title truncate">{title}</h2>
          {subtitle ? <p className="panel-sub truncate">{subtitle}</p> : null}
        </div>
        {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
      </header>
      <div className={`panel-body ${scroll ? 'flex-1 overflow-y-auto' : ''} ${bodyClassName}`}>{children}</div>
    </section>
  )
}

/** Conteggi e meta accanto a un titolo: testo quieto, mai una pillola. */
export function Meta({ children }: { children: ReactNode }) {
  return <span className="num text-meta text-fg-3">{children}</span>
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="label">{children}</span>
      {right ? <Meta>{right}</Meta> : null}
    </div>
  )
}

/**
 * Barra sottile. Resta neutra finché il valore è nella norma: prende colore
 * solo con `status`, e diventa critica da sola oltre il massimo.
 */
export function Meter({
  label,
  value,
  max,
  display,
  status = 'neutral',
  hint
}: {
  label: string
  value: number
  max: number
  display: string
  status?: Status
  hint?: string
}) {
  const ratio = max > 0 ? value / max : value > 0 ? 1 : 0
  const over = ratio > 1.001
  const shown: Status = over ? 'crit' : status

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">{label}</span>
        <span className={`num text-label ${STATUS_TEXT[shown]}`}>{display}</span>
      </div>
      <div className="meter-track mt-2">
        <div className="meter-fill" data-status={shown} style={{ transform: `scaleX(${Math.max(0, Math.min(1, ratio))})` }} />
      </div>
      {hint ? <p className="mt-1 text-label text-fg-3">{hint}</p> : null}
    </div>
  )
}

/** Una statistica è un numero: etichetta, cifra, unità. */
export function Stat({
  label,
  value,
  unit,
  status = 'neutral'
}: {
  label: string
  value: string
  unit?: string
  status?: Status
}) {
  return (
    <div className="min-w-0">
      <p className="label truncate">{label}</p>
      <p className={`num mt-1 truncate text-figure font-medium ${STATUS_TEXT[status]}`}>
        {value}
        {unit ? <span className="ml-1 text-label font-normal text-fg-3">{unit}</span> : null}
      </p>
    </div>
  )
}

export function Tier({ tier }: { tier: PartTier }) {
  return (
    <span className="num shrink-0 text-meta text-fg-3" title={`Livello ${tier}`}>
      T{tier}
    </span>
  )
}

export function Dot({ status = 'neutral' }: { status?: Status }) {
  return <span className="dot" data-status={status} />
}

export function KeyHint({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/** Perché il comando accanto è spento (o non c'è), in chiaro: un suggerimento su un pulsante disabilitato non lo legge nessuno. */
export function Reason({ children, className = 'mt-1' }: { children: ReactNode; className?: string }) {
  return children ? <p className={`text-label text-warn ${className}`}>{children}</p> : null
}

export function Divider({ className = '' }: { className?: string }) {
  return <div className={`divider my-4 ${className}`} />
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-body text-fg-3">{children}</p>
}
