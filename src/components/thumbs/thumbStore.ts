import { useEffect } from 'react'
import { create } from 'zustand'
import type { MaterialId } from '@/lib/production'
import type { Loadout } from '@/types/mecha'

/* ============================================================================
 * Anteprime
 * Le schede mostrano i pezzi veri: un piccolo studio fuori schermo
 * (`ThumbnailStudio`) monta il modello 3D, lo inquadra, ne fa una foto e la
 * tiene qui in memoria. Ogni anteprima si scatta una volta per sessione.
 * ========================================================================== */

export type ThumbSubject =
  | { kind: 'part'; partId: string }
  | { kind: 'mech'; loadout: Loadout }
  | { kind: 'material'; material: MaterialId }

export interface ThumbRequest {
  key: string
  subject: ThumbSubject
}

interface ThumbState {
  images: Record<string, string>
  queue: ThumbRequest[]
  request: (request: ThumbRequest) => void
  resolve: (key: string, image: string) => void
}

export const useThumbStore = create<ThumbState>()((set, get) => ({
  images: {},
  queue: [],
  request: (request) => {
    const state = get()
    if (state.images[request.key] || state.queue.some((entry) => entry.key === request.key)) return
    set({ queue: [...state.queue, request] })
  },
  resolve: (key, image) => set((state) => ({ images: { ...state.images, [key]: image }, queue: state.queue.filter((entry) => entry.key !== key) }))
}))

/** Chiave stabile di un soggetto: per un mech conta tutto il loadout, livrea compresa. */
export function thumbKey(subject: ThumbSubject): string {
  if (subject.kind === 'part') return `part:${subject.partId}`
  if (subject.kind === 'material') return `material:${subject.material}`
  const { loadout } = subject
  const weapons = Object.entries(loadout.weapons)
    .filter(([, id]) => id)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mount, id]) => `${mount}=${id}`)
    .join(',')
  return `mech:${loadout.chassisId}|${loadout.legsId}|${loadout.armsId}|${loadout.reactorId}|${loadout.electronicsId ?? ''}|${loadout.paint}|${loadout.callsign}|${weapons}`
}

/** L'immagine del soggetto, chiesta allo studio se non c'è ancora. */
export function useThumbnail(subject: ThumbSubject | null): string | undefined {
  const key = subject ? thumbKey(subject) : ''
  const image = useThumbStore((state) => (key ? state.images[key] : undefined))
  useEffect(() => {
    if (!subject || image) return
    useThumbStore.getState().request({ key, subject })
    // La chiave riassume il soggetto: basta lei come dipendenza.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, image])
  return image
}
