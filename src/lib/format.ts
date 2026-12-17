/* Un solo formato numerico in tutta l'interfaccia: convenzione italiana. */

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('it-IT')
}

export function formatDecimal(value: number, digits = 1): string {
  return value.toLocaleString('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** Masse di catalogo in tonnellate: un mech di 260 m pesa quanto una nave. */
export function formatTons(tons: number): string {
  return `${formatNumber(tons)} t`
}

/** Potenza con segno: negativa = consumo, positiva = generazione. */
export function formatPower(gw: number): string {
  const sign = gw >= 0 ? '+' : '−'
  // L'elettronica consuma decine di MW: in GW sarebbe "0,0".
  if (gw !== 0 && Math.abs(gw) < 0.95) return `${sign}${Math.round(Math.abs(gw) * 1000)} MW`
  return `${sign}${formatDecimal(Math.abs(gw))} GW`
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
