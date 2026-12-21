/* ============================================================================
 * Impostazioni di video, audio e comandi: limiti, valori di partenza e la
 * funzione che porta in questi limiti ciò che si legge dal file salvato.
 * Pura: niente React, niente Electron, così la prova Node la usa com'è.
 * ========================================================================== */

/** Campo visivo verticale della camera di bordo, in gradi. */
export const FOV_MIN = 60
export const FOV_MAX = 110
/** Quello di sempre, prima che diventasse regolabile. */
export const FOV_DEFAULT = 68

/** Volume di ciascun gruppo di suoni, da 0 a 1. Moltiplica il volume generale. */
export const VOLUME_MIN = 0
export const VOLUME_MAX = 1
/** 1 = il livello di prima: con il volume generale com'è, il suono non cambia. */
export const VOLUME_DEFAULT = 1

/** I tre gruppi di suoni: tutto ciò che non è ambiente né allarme è «effects». */
export type SoundGroup = 'effects' | 'ambient' | 'alarms'
export const SOUND_GROUPS: readonly SoundGroup[] = ['effects', 'ambient', 'alarms']

export type GroupVolumes = Record<SoundGroup, number>

export interface VideoAudioSettings {
  fov: number
  shadows: boolean
  invertY: boolean
  volumes: GroupVolumes
}

export const DEFAULT_VOLUMES: GroupVolumes = { effects: VOLUME_DEFAULT, ambient: VOLUME_DEFAULT, alarms: VOLUME_DEFAULT }

export const DEFAULT_VIDEO_AUDIO: VideoAudioSettings = { fov: FOV_DEFAULT, shadows: true, invertY: false, volumes: DEFAULT_VOLUMES }

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/** Un numero finito dentro [min, max]; qualunque altra cosa (testo, null, NaN) dà il valore di partenza. */
function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

export const clampFov = (value: unknown): number => clampNumber(value, FOV_MIN, FOV_MAX, FOV_DEFAULT)
export const clampVolume = (value: unknown): number => clampNumber(value, VOLUME_MIN, VOLUME_MAX, VOLUME_DEFAULT)

/**
 * Porta nei limiti ciò che si è letto dal file: i campi mancanti (un salvataggio vecchio)
 * prendono il valore di partenza, i numeri fuori scala il limite più vicino, e un valore
 * che non è un oggetto dà tutti i valori di partenza. Ogni volume vale per conto suo.
 */
export function clampSettings(raw: unknown): VideoAudioSettings {
  const source = asRecord(raw)
  const volumes = asRecord(source.volumes)
  return {
    fov: clampFov(source.fov),
    shadows: typeof source.shadows === 'boolean' ? source.shadows : DEFAULT_VIDEO_AUDIO.shadows,
    invertY: typeof source.invertY === 'boolean' ? source.invertY : DEFAULT_VIDEO_AUDIO.invertY,
    volumes: { effects: clampVolume(volumes.effects), ambient: clampVolume(volumes.ambient), alarms: clampVolume(volumes.alarms) }
  }
}
