import { useThumbnail, type ThumbSubject } from './thumbStore'

interface ThumbProps {
  subject: ThumbSubject | null
  /** Testo alternativo: il nome di ciò che si vede. */
  alt: string
  className?: string
}

/**
 * Foto di un pezzo, di un mech o di un materiale, scattata dallo studio delle
 * anteprime. Finché la foto non è pronta resta il riquadro vuoto della stessa
 * misura: la scheda non salta.
 */
export function Thumb({ subject, alt, className = '' }: ThumbProps) {
  const src = useThumbnail(subject)
  return (
    <div className={`thumb ${className}`} data-ready={Boolean(src)} data-loading={Boolean(subject) && !src} aria-busy={Boolean(subject) && !src}>
      {src ? <img src={src} alt={alt} draggable={false} /> : null}
    </div>
  )
}
