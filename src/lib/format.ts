/* Un solo formato numerico in tutta l'interfaccia: convenzione italiana. */

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('it-IT')
}

export function formatDecimal(value: number, digits = 1): string {
  return value.toLocaleString('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Masse di catalogo, che sono in chilogrammi, scritte in tonnellate: un mech di 15 m ne pesa una trentina. */
export function formatTons(kilograms: number): string {
  const tons = kilograms / 1000
  return `${Math.abs(tons) < 100 ? formatDecimal(tons) : formatNumber(tons)} t`
}

/** Potenza con segno: negativa = consumo, positiva = generazione. */
export function formatPower(mw: number): string {
  const sign = mw >= 0 ? '+' : '−'
  // L'elettronica consuma decine di kW: in MW sarebbe "0,0".
  if (mw !== 0 && Math.abs(mw) < 0.95) return `${sign}${Math.round(Math.abs(mw) * 1000)} kW`
  return `${sign}${formatDecimal(Math.abs(mw))} MW`
}

export function formatTime(date = new Date()): string {
  return date.toLocaleTimeString('it-IT', { hour12: false })
}

/** "AEGIS DYNAMICS" → "Aegis Dynamics": per i nomi che il catalogo scrive in maiuscolo. */
export function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|[\s/-])(\p{L})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase())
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
