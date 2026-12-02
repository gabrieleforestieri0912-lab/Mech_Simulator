import type { DragEvent } from 'react'

/** MIME personalizzato per distinguere i moduli trascinati da testo generico. */
export const PART_MIME = 'application/x-aegis-part'

export function writePartDrag(event: DragEvent, partId: string): void {
  event.dataTransfer.setData(PART_MIME, partId)
  event.dataTransfer.setData('text/plain', partId)
  event.dataTransfer.effectAllowed = 'copy'
}

export function readPartDrag(event: DragEvent): string | null {
  const value = event.dataTransfer.getData(PART_MIME) || event.dataTransfer.getData('text/plain')
  return value ? String(value) : null
}
