import { KeyHint } from './primitives'

/**
 * Nella vista dell'intera stazione i pannelli dell'hangar si tolgono: resta una
 * riga che dice come muoversi e come aprire una baia.
 */
export function StationHint() {
  return (
    <div className="station-hint" role="note">
      <span>Trascina per girare</span>
      <span>Rotella per zoomare</span>
      <span>Tasto destro per spostarti</span>
      <span>Clic su una baia per aprirla</span>
      <span className="station-hint-exit">
        Torna all'hangar
        <KeyHint>S</KeyHint>
      </span>
    </div>
  )
}
