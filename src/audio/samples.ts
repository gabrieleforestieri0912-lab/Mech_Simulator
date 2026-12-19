/* ============================================================================
 * Suoni registrati
 * I file in `assets/sounds` (Opus in Ogg, mono, licenze libere: vedi il loro
 * CREDITS.md) entrano nel pacchetto come dati: l'app si apre da file:// e lì
 * fetch non legge i file accanto. Il nome dice il ruolo, il numero finale la
 * variante: `rifle_1.ogg` e `rifle_2.ogg` sono due spari di carabina, e il
 * motore ne sceglie uno a caso ogni volta. Dove un ruolo non ha file il motore
 * torna al suono sintetico di sempre.
 * ========================================================================== */

let files: Record<string, string> = {}
try {
  files = import.meta.glob('../assets/sounds/*.ogg', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>
} catch {
  // Fuori da Vite (i test in Node) non ci sono file: restano i suoni sintetici.
}

/** I dati dei file per ruolo: nome senza estensione e senza numero di variante. */
export const SAMPLE_SOURCES: Record<string, string[]> = {}
for (const [path, data] of Object.entries(files)) {
  const name = path.split('/').pop()!.replace(/\.ogg$/, '')
  const role = name.replace(/_\d+$/, '')
  ;(SAMPLE_SOURCES[role] ??= []).push(data)
}

/** Decodifica tutti i file nel contesto audio; i ruoli arrivano man mano che sono pronti. */
export async function decodeSamples(ctx: AudioContext, into: Map<string, AudioBuffer[]>): Promise<void> {
  await Promise.all(
    Object.entries(SAMPLE_SOURCES).flatMap(([role, sources]) =>
      sources.map(async (source) => {
        try {
          const bytes = await (await fetch(source)).arrayBuffer()
          const buffer = await ctx.decodeAudioData(bytes)
          const list = into.get(role) ?? []
          list.push(buffer)
          into.set(role, list)
        } catch {
          // Un file illeggibile vale come assente: resta il suono sintetico.
        }
      })
    )
  )
}
