import { useEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { useHangarStore } from '@/store/useHangarStore'

/* ============================================================================
 * Tastiera dei pannelli
 * Un pannello aperto si prende il fuoco, lo trattiene con Tab e Maiusc+Tab,
 * rende inerte ciò che gli sta dietro e alla chiusura lo restituisce a chi
 * l'aveva. Con più pannelli uno sopra l'altro comanda l'ultimo aperto.
 * La schermata della licenza rende inerte tutto il contenuto (vedi App): un
 * pannello che si trova lì dentro allora si fa da parte.
 * ========================================================================== */

interface Modal {
  el: HTMLElement
  /** Selettore di ciò che resta usabile col mouse dietro il pannello (le barre in alto). */
  keep?: string
}

const stack: Modal[] = []
let inerted: Element[] = []

/** Rende inerti i fratelli del pannello in cima e dei suoi antenati, fino al contenuto dell'app escluso. */
function applyInert(): void {
  for (const el of inerted) el.removeAttribute('inert')
  inerted = []
  const top = stack[stack.length - 1]
  if (!top) return
  for (let node: Element = top.el; node.parentElement && !node.matches('[data-contenuto]'); node = node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || sibling.hasAttribute('inert') || (top.keep && sibling.matches(top.keep))) continue
      sibling.setAttribute('inert', '')
      inerted.push(sibling)
    }
  }
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')].filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0
  )
}

export function useModalFocus(ref: RefObject<HTMLElement>, open: boolean, keep?: string): void {
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const opener = document.activeElement as HTMLElement | null
    const modal: Modal = { el, keep }
    stack.push(modal)
    applyInert()
    el.tabIndex = -1
    if (!el.contains(document.activeElement)) {
      const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? focusables(el)[0] ?? el
      first.focus({ preventScroll: true })
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || stack[stack.length - 1] !== modal || el.closest('[inert]')) return
      const items = focusables(el)
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const outside = !el.contains(active) || active === el
      if (!first || !last) event.preventDefault()
      else if (event.shiftKey ? outside || active === first : outside || active === last) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', onKey, true)

    return () => {
      window.removeEventListener('keydown', onKey, true)
      stack.splice(stack.indexOf(modal), 1)
      applyInert()
      // In missione tastiera e mouse sono del pilota: un pulsante col fuoco si premerebbe con la barra spaziatrice.
      if (useHangarStore.getState().bays.some((bay) => bay.testMode)) {
        ;(document.activeElement as HTMLElement | null)?.blur()
        return
      }
      const usable = opener && opener !== document.body && opener.isConnected && !opener.matches(':disabled') && !opener.closest('[inert]')
      // Il comando che aveva aperto il pannello può essere sparito o spento (un ordine appena fatto): si resta nel pannello di sotto.
      const target = usable ? opener : stack[stack.length - 1]?.el
      target?.focus({ preventScroll: true })
    }
  }, [ref, open, keep])
}

/** Frecce, Inizio e Fine fra le schede di un `role="tablist"`: scelgono la scheda e ci portano il fuoco. */
export function onTablistKey(event: ReactKeyboardEvent<HTMLElement>): void {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[event.key]
  if (next === undefined) return
  event.preventDefault()
  // Le frecce della schermata del mech sfogliano le baie: qui non devono arrivare.
  event.stopPropagation()
  const tab = tabs[(next + tabs.length) % tabs.length]
  tab?.focus()
  tab?.click()
}
