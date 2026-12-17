import { useEffect } from 'react'
import { useHangarStore } from '@/store/useHangarStore'
import { Dot, LEVEL_STATUS } from './primitives'

/** Notifica in alto al centro, si chiude da sola o con un clic. */
export function Toast() {
  const toast = useHangarStore((state) => state.toast)
  const dismissToast = useHangarStore((state) => state.dismissToast)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(dismissToast, 3800)
    return () => window.clearTimeout(timer)
  }, [toast?.id, dismissToast])

  if (!toast) return null

  return (
    <div key={toast.id} className="toast" role="status" aria-live="polite" onClick={dismissToast}>
      <span className="translate-y-[-1px]">
        <Dot status={LEVEL_STATUS[toast.level]} />
      </span>
      <span>{toast.message}</span>
    </div>
  )
}
