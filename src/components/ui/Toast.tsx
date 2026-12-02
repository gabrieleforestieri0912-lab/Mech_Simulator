import { useEffect } from 'react'
import { useHangarStore } from '@/store/useHangarStore'
import type { LogLevel } from '@/types/mecha'

const LEVEL_META: Record<LogLevel, { color: string; tag: string }> = {
  info: { color: '#7dd3fc', tag: 'SYS' },
  success: { color: '#5eead4', tag: 'OK' },
  warning: { color: '#fbbf24', tag: 'WARN' },
  critical: { color: '#f87171', tag: 'ALERT' }
}

/** Notifica centrale con auto-dismiss. */
export function Toast() {
  const toast = useHangarStore((state) => state.toast)
  const dismissToast = useHangarStore((state) => state.dismissToast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(dismissToast, 3800)
    return () => window.clearTimeout(timer)
  }, [toast?.id, dismissToast])

  if (!toast) return null
  const meta = LEVEL_META[toast.level]

  return (
    <div
      className="toast"
      style={{ borderColor: `${meta.color}66`, boxShadow: `0 16px 44px rgba(0,0,0,0.55), 0 0 26px ${meta.color}22` }}
      role="status"
      aria-live="polite"
      onClick={dismissToast}
    >
      <span className="mr-2 font-semibold" style={{ color: meta.color }}>
        [{meta.tag}]
      </span>
      <span style={{ color: '#d5f7f1' }}>{toast.message}</span>
    </div>
  )
}
