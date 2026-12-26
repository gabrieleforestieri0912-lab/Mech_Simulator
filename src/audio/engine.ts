import type { Vec3, WeaponClass } from '@/types/mecha'
import { DEFAULT_VOLUMES, SOUND_GROUPS, clampVolume, type GroupVolumes, type SoundGroup } from '@/lib/impostazioni'
import { decodeSamples } from './samples'

/* ============================================================================
 * Motore audio
 * Tutti i suoni sono sintetizzati in tempo reale con Web Audio: nessun file.
 * Il metallo è sintesi modale (una manciata di sinusoidi con rapporti non
 * armonici, ognuna con il suo decadimento), i colpi sono rumore filtrato con
 * inviluppi brevi, le esplosioni e i passi un'onda che scende di tono.
 * Tutto passa da un riverbero a convoluzione con una risposta all'impulso
 * generata per un capannone di lamiera: è il riverbero, più del suono, che
 * fa sembrare le cose grandi e pesanti.
 * ========================================================================== */

/** Rapporti dei modi di vibrazione di una piastra d'acciaio incastrata. */
const PLATE_MODES = [1, 1.59, 2.14, 2.65, 3.6, 4.52, 5.9, 7.3]
/** Durata della coda del riverbero, secondi: un capannone di 64 × 80 m in lamiera. */
const REVERB_SECONDS = 2.6
/** Taglio degli acuti dentro la cabina e fuori, Hz. */
const CABIN_CUTOFF = 2400
const OPEN_CUTOFF = 20000
/** Pale al secondo che passano sopra la fusoliera: tre per rotore, a 225 giri. */
const BLADE_RATE = 11

/** Distanza a cui un suono perde metà del volume, metri. */
const HALF_GAIN_DISTANCE = 14

interface Listener {
  position: Vec3
  right: Vec3
}

interface EngineVoice {
  /** Livello del motore: spento, minimo, regime. */
  gain: GainNode
  /** Attenuazione con la distanza dall'ascoltatore. */
  distance: GainNode
  low: OscillatorNode
  mid: OscillatorNode
  whine: OscillatorNode
  rumble: AudioBufferSourceNode
  panner: StereoPannerNode
}

export type EngineLevel = 'off' | 'idle' | 'running'

/**
 * Un gruppo di suoni ha il suo volume (opzioni): tre ingressi, ciascuno con la sua uscita
 * asciutta (passa dal filtro della cabina), la sua mandata al riverbero e un'uscita diretta.
 * Il volume del gruppo scala tutti e tre, quindi anche l'eco; il generale sta a valle di tutto.
 */
interface Bus {
  dry: GainNode
  send: GainNode
  direct: GainNode
}

export type ImpactSurface = 'target' | 'floor' | 'mech' | 'blade'

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function jitter(amount: number): number {
  return 1 + (Math.random() - 0.5) * 2 * amount
}

class SoundEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  /** Effetti (colpi, passi, urti, interfaccia), ambiente (capannone, vento, motore, velivoli in volo) e allarmi (cicala). */
  private buses!: Record<SoundGroup, Bus>
  private groupVolumes: GroupVolumes = { ...DEFAULT_VOLUMES }
  /** Tutto ciò che viene da fuori passa da qui: in cabina il vetro blindato toglie gli acuti. */
  private cabin!: BiquadFilterNode
  private inside = false
  private jets: { gain: GainNode; distance: GainNode; panner: StereoPannerNode; roar: BiquadFilterNode; tear: BiquadFilterNode; whine: OscillatorNode; sources: AudioScheduledSourceNode[] } | null = null
  private rotor: { gain: GainNode; distance: GainNode; panner: StereoPannerNode; sources: AudioScheduledSourceNode[] } | null = null
  private reverbReturn!: GainNode
  private noise!: AudioBuffer
  private brown!: AudioBuffer
  private gait: { gain: GainNode; distance: GainNode; panner: StereoPannerNode; motor: OscillatorNode; motor2: OscillatorNode; filter: BiquadFilterNode } | null = null
  private engine: EngineVoice | null = null
  private engineLevel: EngineLevel = 'off'
  private enginePosition: Vec3 = [0, 0, 0]
  private ambienceTimer = 0
  private rain = 0
  private outdoor = false
  private ambience: { reverb: GainNode; room: GainNode; air: GainNode; airFilter: BiquadFilterNode; hum: GainNode; rain: GainNode; rainFilter: BiquadFilterNode } | null = null
  private enabled = true
  /** Missione in pausa: il contesto resta sospeso, qualunque tasto si prema. */
  private paused = false
  private volume = 0.8
  private listener: Listener = { position: [0, 8, 40], right: [1, 0, 0] }
  /** Suoni registrati per ruolo (vedi `samples.ts`): dove ci sono, prendono il posto di quelli sintetici. */
  private samples = new Map<string, AudioBuffer[]>()
  /** Ultima variante suonata per ruolo: la stessa due volte di fila suona finta. */
  private lastVariant = new Map<string, number>()

  /** Crea il contesto al primo gesto dell'utente, come chiedono i browser. */
  unlock(): void {
    if (!this.ctx) this.build()
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled && !this.paused) void this.ctx.resume()
  }

  /** Ferma o riprende tutti i suoni, cicli compresi, con la missione in pausa. */
  setPaused(paused: boolean): void {
    this.paused = paused
    if (!this.ctx) return
    if (paused || !this.enabled) void this.ctx.suspend()
    else void this.ctx.resume()
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!this.ctx) return
    this.applyVolume()
    // Spento, il contesto si sospende: niente lavoro sul thread audio.
    if (enabled && !this.paused) void this.ctx.resume()
    else void this.ctx.suspend()
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1)
    this.applyVolume()
  }

  /** Volume di effetti, ambiente e allarmi, ciascuno da 0 a 1: si moltiplicano per il volume generale. */
  setGroupVolumes(volumes: GroupVolumes): void {
    for (const group of SOUND_GROUPS) this.groupVolumes[group] = clampVolume(volumes[group])
    this.applyGroupVolumes()
  }

  private applyGroupVolumes(): void {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const group of SOUND_GROUPS) {
      const bus = this.buses[group]
      for (const node of [bus.dry, bus.send, bus.direct]) node.gain.setTargetAtTime(this.groupVolumes[group], now, 0.05)
    }
  }

  setListener(position: Vec3, right: Vec3): void {
    this.listener.position = position
    this.listener.right = right
    this.placeEngine()
  }

  /** Il mecha in collaudo si sposta: il suo motore lo segue. */
  setEnginePosition(position: Vec3): void {
    this.enginePosition = position
    this.placeEngine()
  }

  private placeEngine(): void {
    if (this.engine && this.ctx) this.place(this.engine.panner, this.engine.distance, this.enginePosition, 0.05)
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running' && this.enabled
  }

  /* ------------------------------------------------------------------------ */
  /* Costruzione                                                              */
  /* ------------------------------------------------------------------------ */

  private build(): void {
    const AudioContextClass = window.AudioContext
    if (!AudioContextClass) return
    const ctx = new AudioContextClass({ latencyHint: 'interactive' })
    this.ctx = ctx

    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.knee.value = 12
    compressor.ratio.value = 4
    compressor.attack.value = 0.004
    compressor.release.value = 0.25
    compressor.connect(ctx.destination)

    this.master = ctx.createGain()
    this.master.connect(compressor)
    this.applyVolume()

    this.cabin = ctx.createBiquadFilter()
    this.cabin.type = 'lowpass'
    this.cabin.frequency.value = this.inside ? CABIN_CUTOFF : OPEN_CUTOFF
    this.cabin.Q.value = 0.4
    this.cabin.connect(this.master)

    const reverb = ctx.createConvolver()
    reverb.buffer = this.hallImpulse(ctx)
    const reverbReturn = ctx.createGain()
    reverbReturn.gain.value = 0.55
    reverb.connect(reverbReturn)
    reverbReturn.connect(this.cabin)
    this.reverbReturn = reverbReturn

    const makeBus = (group: SoundGroup): Bus => {
      const level = this.groupVolumes[group]
      const dry = ctx.createGain()
      dry.gain.value = level
      dry.connect(this.cabin)
      const send = ctx.createGain()
      send.gain.value = level
      send.connect(reverb)
      const direct = ctx.createGain()
      direct.gain.value = level
      direct.connect(this.master)
      return { dry, send, direct }
    }
    this.buses = { effects: makeBus('effects'), ambient: makeBus('ambient'), alarms: makeBus('alarms') }

    this.noise = this.noiseBuffer(ctx, 2, 'white')
    this.brown = this.noiseBuffer(ctx, 4, 'brown')
    this.startAmbience()
    void decodeSamples(ctx, this.samples)
    if (!this.enabled) void ctx.suspend()
  }

  /** C'è almeno un suono registrato per questo ruolo. */
  private has(role: string): boolean {
    return (this.samples.get(role)?.length ?? 0) > 0
  }

  /**
   * Suona una variante registrata del ruolo su `out`. Intonazione e volume variano di
   * poco a ogni colpo, come nella realtà. Restituisce false se il ruolo non ha file.
   */
  private sample(role: string, out: AudioNode, at: number, gain = 1, options: { rate?: number; detune?: number; offset?: number } = {}): boolean {
    const list = this.samples.get(role)
    const ctx = this.ctx
    if (!list || list.length === 0 || !ctx) return false
    let pick = Math.floor(Math.random() * list.length)
    if (list.length > 1 && pick === this.lastVariant.get(role)) pick = (pick + 1) % list.length
    this.lastVariant.set(role, pick)
    const source = ctx.createBufferSource()
    source.buffer = list[pick]
    source.playbackRate.value = (options.rate ?? 1) * jitter(options.detune ?? 0.05)
    const amp = ctx.createGain()
    amp.gain.value = gain * jitter(0.08)
    source.connect(amp)
    amp.connect(out)
    source.start(Math.max(at, ctx.currentTime), options.offset ?? 0)
    return true
  }

  private applyVolume(): void {
    if (!this.ctx) return
    const target = this.enabled ? this.volume * 0.9 : 0
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05)
  }

  private noiseBuffer(ctx: AudioContext, seconds: number, colour: 'white' | 'brown'): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1
      if (colour === 'white') data[i] = white
      else {
        last = (last + 0.02 * white) / 1.02
        data[i] = last * 3.5
      }
    }
    return buffer
  }

  /**
   * Risposta all'impulso di un capannone: prime riflessioni rade dalle pareti
   * vicine, poi una coda densa che perde gli acuti più in fretta dei bassi.
   */
  private hallImpulse(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate
    const length = Math.floor(rate * REVERB_SECONDS)
    const buffer = ctx.createBuffer(2, length, rate)
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel)
      let low = 0
      for (let i = 0; i < length; i += 1) {
        const t = i / rate
        const white = Math.random() * 2 - 1
        // Il filtro si chiude col tempo: la lamiera assorbe gli acuti.
        const smoothing = clamp(0.15 + t * 0.55, 0, 0.92)
        low = low * smoothing + white * (1 - smoothing)
        const envelope = Math.exp(-t / 0.62) * (t < 0.012 ? t / 0.012 : 1)
        data[i] = low * envelope * 0.9
      }
      // Riflessioni dalle pareti e dal soffitto, diverse fra i due canali.
      for (const [delay, gain] of [
        [0.019, 0.5],
        [0.034, 0.38],
        [0.051, 0.3],
        [0.077, 0.24],
        [0.108, 0.18]
      ]) {
        const index = Math.floor((delay + channel * 0.0037) * rate)
        if (index < length) data[index] += gain * (channel === 0 ? 1 : -1)
      }
    }
    return buffer
  }

  /* ------------------------------------------------------------------------ */
  /* Spazializzazione                                                         */
  /* ------------------------------------------------------------------------ */

  /** Volume, panorama e mandata al riverbero di un suono nel punto `position`. */
  private place(panner: StereoPannerNode, gain: GainNode, position: Vec3 | undefined, rampTime = 0): void {
    if (!this.ctx) return
    let pan = 0
    let distanceGain = 1
    if (position) {
      const [lx, ly, lz] = this.listener.position
      const dx = position[0] - lx
      const dy = position[1] - ly
      const dz = position[2] - lz
      const distance = Math.hypot(dx, dy, dz)
      const [rx, ry, rz] = this.listener.right
      pan = distance > 0.001 ? clamp((dx * rx + dy * ry + dz * rz) / distance, -1, 1) * 0.75 : 0
      distanceGain = 1 / (1 + distance / HALF_GAIN_DISTANCE)
    }
    const now = this.ctx.currentTime
    if (rampTime > 0) {
      panner.pan.setTargetAtTime(pan, now, rampTime)
      gain.gain.setTargetAtTime(distanceGain, now, rampTime)
    } else {
      panner.pan.value = pan
      gain.gain.value = distanceGain
    }
  }

  /** Ingresso di un suono: tutto ciò che vi si collega esce posizionato, asciutto e riverberato. */
  private voice(position: Vec3 | undefined, reverb = 0.45, group: SoundGroup = 'effects'): AudioNode | null {
    const ctx = this.ctx
    if (!ctx || !this.ready) return null
    const input = ctx.createGain()
    const panner = ctx.createStereoPanner()
    const distance = ctx.createGain()
    input.connect(distance)
    distance.connect(panner)
    panner.connect(this.buses[group].dry)
    const send = ctx.createGain()
    // Più il suono è lontano, più se ne sente l'ambiente.
    const far = position ? Math.hypot(position[0] - this.listener.position[0], position[2] - this.listener.position[2]) : 0
    send.gain.value = reverb * (0.7 + clamp(far / 40, 0, 0.8))
    panner.connect(send)
    send.connect(this.buses[group].send)
    this.place(panner, distance, position)
    // I nodi si liberano da soli quando le sorgenti finiscono: nessun riferimento resta.
    return input
  }

  private env(param: AudioParam, at: number, peak: number, attack: number, decay: number): void {
    param.setValueAtTime(0.0001, at)
    param.exponentialRampToValueAtTime(Math.max(0.0001, peak), at + attack)
    param.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  }

  /** Rumore filtrato con un inviluppo percussivo. */
  private noiseBurst(out: AudioNode, at: number, options: { type: BiquadFilterType; freq: number; q?: number; gain: number; attack?: number; decay: number; sweepTo?: number }): void {
    const ctx = this.ctx!
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    source.playbackRate.value = jitter(0.1)
    const filter = ctx.createBiquadFilter()
    filter.type = options.type
    filter.frequency.setValueAtTime(options.freq, at)
    if (options.sweepTo) filter.frequency.exponentialRampToValueAtTime(options.sweepTo, at + (options.attack ?? 0.002) + options.decay)
    filter.Q.value = options.q ?? 0.8
    const gain = ctx.createGain()
    this.env(gain.gain, at, options.gain, options.attack ?? 0.002, options.decay)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(out)
    source.start(at, Math.random() * 1.5)
    source.stop(at + (options.attack ?? 0.002) + options.decay + 0.05)
  }

  /** Onda che scende di tono: il colpo sordo di un passo, il rimbombo di uno sparo. */
  private drop(out: AudioNode, at: number, from: number, to: number, gain: number, decay: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + decay * 0.6)
    const amp = ctx.createGain()
    this.env(amp.gain, at, gain, 0.003, decay)
    osc.connect(amp)
    amp.connect(out)
    osc.start(at)
    osc.stop(at + decay + 0.05)
  }

  /** Nota tenuta di un avvisatore. */
  private tone(out: AudioNode, at: number, frequency: number, gain: number, duration: number): void {
    const ctx = this.ctx!
    const osc = ctx.createOscillator()
    osc.frequency.value = frequency
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0.0001, at)
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.015)
    amp.gain.setValueAtTime(gain, at + duration * 0.6)
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    osc.connect(amp)
    amp.connect(out)
    osc.start(at)
    osc.stop(at + duration + 0.02)
  }

  /** Sintesi modale di un corpo d'acciaio colpito. */
  private ring(out: AudioNode, at: number, fundamental: number, gain: number, decay: number, brightness = 1): void {
    const ctx = this.ctx!
    PLATE_MODES.forEach((ratio, index) => {
      const freq = fundamental * ratio * jitter(0.015)
      if (freq > 9000) return
      const osc = ctx.createOscillator()
      osc.frequency.value = freq
      const amp = ctx.createGain()
      const partialGain = (gain / (1 + index * 0.9)) * (index > 3 ? brightness : 1)
      const partialDecay = decay / (1 + index * 0.45)
      this.env(amp.gain, at, partialGain, 0.001, partialDecay)
      osc.connect(amp)
      amp.connect(out)
      osc.start(at)
      osc.stop(at + partialDecay + 0.05)
    })
    // Il colpo vero e proprio: un clic brillante prima che la lamiera suoni.
    this.noiseBurst(out, at, { type: 'bandpass', freq: 3800 * brightness, q: 0.7, gain: gain * 0.9, decay: 0.03 })
  }

  /* ------------------------------------------------------------------------ */
  /* Suoni                                                                    */
  /* ------------------------------------------------------------------------ */

  /** Un colpo in partenza. `power` 0-1 dalla quantità di moto del proiettile. */
  shot(kind: WeaponClass, position: Vec3, power: number): void {
    const out = this.voice(position, 0.6)
    if (!out) return
    const at = this.ctx!.currentTime
    const p = clamp(power, 0, 1)
    // Registrati: i calibri pesanti col boato del cannone, i leggeri con lo sparo secco, sotto il colpo basso del mech.
    if (kind === 'ballistic' && this.has('cannon')) {
      if (p > 0.18 || !this.has('autocannon')) this.sample('cannon', out, at, 0.7 + p * 0.5, { rate: 1.15 - p * 0.3 })
      else this.sample('autocannon', out, at, 0.8, { rate: 1.05 - p * 0.3 })
      this.drop(out, at, 110 - p * 40, 38, 0.35 + p * 0.4, 0.3 + p * 0.5)
      return
    }
    if (kind === 'missile' && this.sample('missile', out, at, 0.8)) return
    if (kind === 'energy' && this.sample('laser', out, at, 0.7)) {
      this.drop(out, at, 70, 40, 0.3, 0.3)
      return
    }
    if (kind === 'ballistic') {
      this.noiseBurst(out, at, { type: 'highpass', freq: 1400, gain: 0.55 + p * 0.3, decay: 0.05 + p * 0.03 })
      this.noiseBurst(out, at, { type: 'lowpass', freq: 1100 - p * 500, gain: 0.7 + p * 0.5, decay: 0.16 + p * 0.25 })
      this.drop(out, at, 110 - p * 40, 38, 0.6 + p * 0.6, 0.3 + p * 0.5)
      // Otturatore e bossolo: il meccanismo dopo lo sparo.
      this.ring(out, at + 0.07, 1300 * jitter(0.1), 0.06, 0.08, 1.2)
    } else if (kind === 'missile') {
      this.drop(out, at, 90, 45, 0.5, 0.35)
      this.noiseBurst(out, at, { type: 'bandpass', freq: 380, sweepTo: 2400, q: 1.2, gain: 0.55, attack: 0.08, decay: 1.1 })
      this.noiseBurst(out, at + 0.05, { type: 'lowpass', freq: 600, gain: 0.35, attack: 0.05, decay: 0.9 })
    } else if (kind === 'energy') {
      const ctx = this.ctx!
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(2400, at)
      osc.frequency.exponentialRampToValueAtTime(140, at + 0.28)
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(3000, at)
      filter.frequency.exponentialRampToValueAtTime(400, at + 0.3)
      filter.Q.value = 3
      const amp = ctx.createGain()
      this.env(amp.gain, at, 0.35, 0.002, 0.32)
      osc.connect(filter)
      filter.connect(amp)
      amp.connect(out)
      osc.start(at)
      osc.stop(at + 0.4)
      // Scarica dei condensatori: crepitio e un colpo basso.
      this.noiseBurst(out, at, { type: 'highpass', freq: 5000, gain: 0.25, decay: 0.12 })
      this.drop(out, at, 70, 40, 0.45, 0.4)
    }
  }

  /** Qualcosa colpisce qualcosa. */
  impact(surface: ImpactSurface, position: Vec3, intensity: number): void {
    const out = this.voice(position, 0.55)
    if (!out) return
    const at = this.ctx!.currentTime
    const k = clamp(intensity, 0.2, 2)
    if ((surface === 'mech' || surface === 'blade' || surface === 'target') && this.sample('impact_metal', out, at, 0.35 + 0.25 * k)) {
      this.drop(out, at, 90, 40, 0.3 * k, 0.25)
      return
    }
    if (surface === 'floor' && this.sample('impact_concrete', out, at, 0.35 + 0.25 * k)) {
      // Un colpo leggero ogni tanto rimbalza e fischia via.
      if (k < 0.8 && Math.random() < 0.25) this.sample('ricochet', out, at + 0.03, 0.35)
      return
    }
    if (surface === 'target') {
      // Piastra d'acciaio del bersaglio: suona a lungo.
      this.ring(out, at, 190 * jitter(0.12), 0.32 * k, 1.6, 1)
      this.drop(out, at, 120, 50, 0.35 * k, 0.25)
    } else if (surface === 'mech' || surface === 'blade') {
      // Corazza spessa su una struttura piena: suona poco e in basso.
      this.ring(out, at, 120 * jitter(0.15), 0.3 * k, 0.55, 0.7)
      this.drop(out, at, 90, 40, 0.5 * k, 0.3)
      this.noiseBurst(out, at, { type: 'lowpass', freq: 2500, gain: 0.25 * k, decay: 0.12 })
    } else {
      // Cemento: tonfo e schegge.
      this.drop(out, at, 80, 35, 0.4 * k, 0.25)
      this.noiseBurst(out, at, { type: 'bandpass', freq: 1800, q: 0.6, gain: 0.3 * k, decay: 0.22 })
    }
  }

  /** Un piede che tocca terra. `tons` è la massa del mecha. */
  footstep(position: Vec3, tons: number): void {
    const out = this.voice(position, 0.5)
    if (!out) return
    const at = this.ctx!.currentTime
    const heavy = clamp(tons / 100, 0.15, 1)
    if (this.sample('step_mech', out, at, 0.55 + heavy * 0.4, { rate: 1.1 - heavy * 0.35 })) {
      // Il tonfo registrato, con sotto il servo e l'olio degli ammortizzatori di sempre.
      this.drop(out, at, 70 - heavy * 30, 26, 0.35 + heavy * 0.3, 0.3 + heavy * 0.3)
      this.servo(out, at - 0.05, 0.3 + heavy * 0.1, 260 - heavy * 90)
      return
    }
    this.drop(out, at, 85 - heavy * 35, 28 - heavy * 6, 0.55 + heavy * 0.5, 0.35 + heavy * 0.35)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 380, gain: 0.35 + heavy * 0.3, decay: 0.16 })
    // L'artiglio d'acciaio sulla piattaforma e l'olio nei pistoni.
    this.ring(out, at + 0.012, (260 - heavy * 120) * jitter(0.1), 0.08 + heavy * 0.05, 0.3, 0.6)
    this.noiseBurst(out, at + 0.04, { type: 'bandpass', freq: 4200, q: 1.5, gain: 0.05, attack: 0.02, decay: 0.18 })
    this.servo(out, at - 0.05, 0.3 + heavy * 0.1, 260 - heavy * 90)
    // Ammortizzatore: l'olio che passa nelle valvole e il fine corsa metallico.
    this.noiseBurst(out, at + 0.02, { type: 'bandpass', freq: 2600, sweepTo: 520, q: 1.1, gain: 0.1 + heavy * 0.06, attack: 0.01, decay: 0.28 })
    this.ring(out, at + 0.06, (420 - heavy * 150) * jitter(0.08), 0.05 + heavy * 0.03, 0.14, 1.1)
  }

  /**
   * Motori elettrici delle gambe in marcia: un ronzio continuo che sale di tono
   * con la velocità, sopra il fruscio del carter. `speed` in m/s; a zero tace.
   */
  setGait(speed: number, position: Vec3, tons: number): void {
    const ctx = this.ctx
    if (!ctx || !this.ready) return
    if (!this.gait) {
      if (speed < 0.05) return
      this.gait = this.createGait()
    }
    const gait = this.gait
    const now = ctx.currentTime
    const k = clamp(speed / 4.5, 0, 1)
    const heavy = clamp(tons / 100, 0.15, 1)
    const base = (170 - heavy * 60) * (0.75 + k * 0.6)
    gait.motor.frequency.setTargetAtTime(base, now, 0.25)
    gait.motor2.frequency.setTargetAtTime(base * 1.51, now, 0.25)
    gait.filter.frequency.setTargetAtTime(base * 4, now, 0.25)
    gait.gain.gain.setTargetAtTime(k > 0.01 ? 0.03 + k * 0.07 : 0.0001, now, 0.3)
    this.place(gait.panner, gait.distance, position, 0.05)
  }

  private createGait(): { gain: GainNode; distance: GainNode; panner: StereoPannerNode; motor: OscillatorNode; motor2: OscillatorNode; filter: BiquadFilterNode } {
    const ctx = this.ctx!
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    const distance = ctx.createGain()
    const panner = ctx.createStereoPanner()
    gain.connect(distance)
    distance.connect(panner)
    panner.connect(this.buses.effects.dry)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 2.5
    filter.connect(gain)
    const motor = ctx.createOscillator()
    motor.type = 'sawtooth'
    const motor2 = ctx.createOscillator()
    motor2.type = 'square'
    const second = ctx.createGain()
    second.gain.value = 0.35
    motor.connect(filter)
    motor2.connect(second)
    second.connect(filter)
    // Fruscio degli ingranaggi nel carter.
    const grind = ctx.createBufferSource()
    grind.buffer = this.noise
    grind.loop = true
    const grindFilter = ctx.createBiquadFilter()
    grindFilter.type = 'bandpass'
    grindFilter.frequency.value = 1700
    grindFilter.Q.value = 0.8
    const grindGain = ctx.createGain()
    grindGain.gain.value = 0.25
    grind.connect(grindFilter)
    grindFilter.connect(grindGain)
    grindGain.connect(gain)
    for (const source of [motor, motor2, grind]) source.start()
    return { gain, distance, panner, motor, motor2, filter }
  }

  /** Dentro o fuori dalla cabina. */
  setCabin(inside: boolean): void {
    if (inside === this.inside) return
    this.inside = inside
    if (this.ctx) this.cabin.frequency.setTargetAtTime(inside ? CABIN_CUTOFF : OPEN_CUTOFF, this.ctx.currentTime, 0.12)
  }

  /** Cicala della plancia: tre note corte, sopra ogni altro rumore. */
  alarm(): void {
    const ctx = this.ctx
    if (!ctx || !this.ready) return
    if (this.sample('alarm', this.buses.alarms.direct, ctx.currentTime, 0.25, { detune: 0 })) return
    for (let k = 0; k < 3; k += 1) {
      const at = ctx.currentTime + k * 0.19
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = k % 2 ? 880 : 1180
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(0.0001, at)
      amp.gain.exponentialRampToValueAtTime(0.05, at + 0.01)
      amp.gain.setValueAtTime(0.05, at + 0.1)
      amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.14)
      osc.connect(amp)
      amp.connect(this.buses.alarms.direct)
      osc.start(at)
      osc.stop(at + 0.16)
    }
  }

  /** Elicottero in volo in `position`; `null` quando se n'è andato. */
  setRotor(position: Vec3 | null): void {
    const ctx = this.ctx
    if (!ctx) return
    if (!position) {
      const rotor = this.rotor
      if (!rotor) return
      this.rotor = null
      rotor.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3)
      window.setTimeout(() => {
        for (const source of rotor.sources) source.stop()
        rotor.panner.disconnect()
      }, 2000)
      return
    }
    if (!this.ready) return
    this.rotor ??= this.createRotor()
    this.place(this.rotor.panner, this.rotor.distance, position, 0.08)
  }

  /**
   * Pattuglia di caccia in volo in `position`; `null` quando è uscita dal campo. `closing` va da −1
   * (si allontana) a 1 (viene addosso) e sposta il tono come fa l'effetto Doppler.
   */
  setJets(position: Vec3 | null, closing = 0): void {
    const ctx = this.ctx
    if (!ctx) return
    if (!position) {
      const jets = this.jets
      if (!jets) return
      this.jets = null
      jets.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.5)
      window.setTimeout(() => {
        for (const source of jets.sources) source.stop()
        jets.panner.disconnect()
      }, 3000)
      return
    }
    if (!this.ready) return
    this.jets ??= this.createJets()
    this.place(this.jets.panner, this.jets.distance, position, 0.06)
    const shift = 1 + clamp(closing, -1, 1) * 0.22
    this.jets.roar.frequency.setTargetAtTime(640 * shift, ctx.currentTime, 0.08)
    this.jets.tear.frequency.setTargetAtTime(2500 * shift, ctx.currentTime, 0.08)
    this.jets.whine.frequency.setTargetAtTime(3300 * shift, ctx.currentTime, 0.08)
  }

  /** Rombo dei postbruciatori (rumore grave), lo strappo dell'aria e il sibilo dei compressori. */
  private createJets(): NonNullable<SoundEngine['jets']> {
    const ctx = this.ctx!
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    gain.gain.setTargetAtTime(3.2, ctx.currentTime, 0.8)
    const distance = ctx.createGain()
    const panner = ctx.createStereoPanner()
    gain.connect(distance)
    distance.connect(panner)
    panner.connect(this.buses.ambient.dry)
    const send = ctx.createGain()
    send.gain.value = 0.5
    panner.connect(send)
    send.connect(this.buses.ambient.send)

    const low = ctx.createBufferSource()
    low.buffer = this.brown
    low.loop = true
    const roar = ctx.createBiquadFilter()
    roar.type = 'lowpass'
    roar.frequency.value = 640
    low.connect(roar)
    roar.connect(gain)

    const high = ctx.createBufferSource()
    high.buffer = this.noise
    high.loop = true
    const tear = ctx.createBiquadFilter()
    tear.type = 'bandpass'
    tear.frequency.value = 2500
    tear.Q.value = 0.7
    const tearGain = ctx.createGain()
    tearGain.gain.value = 0.16
    high.connect(tear)
    tear.connect(tearGain)
    tearGain.connect(gain)

    const whine = ctx.createOscillator()
    whine.frequency.value = 3300
    const whineGain = ctx.createGain()
    whineGain.gain.value = 0.006
    whine.connect(whineGain)
    whineGain.connect(gain)

    const sources: AudioScheduledSourceNode[] = [low, high, whine]
    for (const source of sources) source.start()
    return { gain, distance, panner, roar, tear, whine, sources }
  }

  /** Battito delle pale (rumore grave tagliato a ogni passaggio) e sibilo delle due turbine. */
  private createRotor(): NonNullable<SoundEngine['rotor']> {
    const ctx = this.ctx!
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    gain.gain.setTargetAtTime(1, ctx.currentTime, 0.6)
    const distance = ctx.createGain()
    const panner = ctx.createStereoPanner()
    gain.connect(distance)
    distance.connect(panner)
    panner.connect(this.buses.ambient.dry)

    // Registrato: il giro delle pale di un elicottero vero, in loop.
    const recorded = this.samples.get('rotor_loop')?.[0]
    if (recorded) {
      const loop = ctx.createBufferSource()
      loop.buffer = recorded
      loop.loop = true
      const level = ctx.createGain()
      level.gain.value = 0.9
      loop.connect(level)
      level.connect(gain)
      loop.start()
      return { gain, distance, panner, sources: [loop] }
    }

    const air = ctx.createBufferSource()
    air.buffer = this.brown
    air.loop = true
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 420
    const chop = ctx.createGain()
    chop.gain.value = 0.75
    air.connect(low)
    low.connect(chop)
    chop.connect(gain)
    const beat = ctx.createOscillator()
    beat.type = 'sawtooth'
    beat.frequency.value = BLADE_RATE
    const depth = ctx.createGain()
    depth.gain.value = 0.7
    beat.connect(depth)
    depth.connect(chop.gain)

    const thump = ctx.createOscillator()
    thump.type = 'triangle'
    thump.frequency.value = BLADE_RATE * 2
    const thumpGain = ctx.createGain()
    thumpGain.gain.value = 0.3
    thump.connect(thumpGain)
    thumpGain.connect(gain)

    const sources: AudioScheduledSourceNode[] = [air, beat, thump]
    for (const frequency of [1480, 1532]) {
      const turbine = ctx.createOscillator()
      turbine.frequency.value = frequency
      const level = ctx.createGain()
      level.gain.value = 0.014
      turbine.connect(level)
      level.connect(gain)
      sources.push(turbine)
    }
    for (const source of sources) source.start()
    return { gain, distance, panner, sources }
  }

  /** Il mech urta un ostacolo: un muro, un'auto, una barriera. `intensity` 0-1+. */
  crush(position: Vec3, intensity: number): void {
    const out = this.voice(position, 0.6)
    if (!out) return
    const at = this.ctx!.currentTime
    const k = clamp(intensity, 0.2, 1.5)
    this.drop(out, at, 70, 28, 0.6 * k, 0.5)
    this.ring(out, at, 110 * jitter(0.2), 0.2 * k, 0.6, 0.7)
    for (let i = 0; i < 6; i += 1) this.noiseBurst(out, at + i * 0.05 * jitter(0.5), { type: 'bandpass', freq: 900 + Math.random() * 1600, q: 0.7, gain: 0.18 * k, decay: 0.18 })
  }

  /** Esplosione: il botto, l'aria che si sposta e le schegge che ricadono. `power` 0-1+. */
  explosion(position: Vec3, power: number): void {
    const out = this.voice(position, 0.85)
    if (!out) return
    const at = this.ctx!.currentTime
    const p = clamp(power, 0.2, 2)
    const big = p > 0.55 && this.has('explosion_big')
    if (this.sample(big ? 'explosion_big' : 'explosion_small', out, at, 0.6 + p * 0.35, { rate: 1.1 - Math.min(0.3, p * 0.15) })) {
      // Il botto registrato più il rombo basso che le casse piccole non danno.
      this.drop(out, at, 70, 22, 0.5 * p, 1.2 + p * 0.5)
      return
    }
    this.drop(out, at, 75, 22, 0.9 * p, 1.4 + p * 0.6)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 1400, sweepTo: 180, gain: 0.85 * p, attack: 0.004, decay: 1.6 + p * 0.5 })
    this.noiseBurst(out, at, { type: 'highpass', freq: 3000, gain: 0.3 * p, decay: 0.12 })
    for (let i = 0; i < 8; i += 1) this.noiseBurst(out, at + 0.4 + Math.random() * 1.2, { type: 'bandpass', freq: 1200 + Math.random() * 2400, q: 1, gain: 0.06 * p, decay: 0.08 })
  }

  /** Un palazzo che cede: rombo lungo, travi che si spezzano, calcinacci per secondi. `size` 0-1+. */
  collapse(position: Vec3, size: number): void {
    const out = this.voice(position, 0.9)
    if (!out) return
    const at = this.ctx!.currentTime
    const s = clamp(size, 0.3, 1.5)
    this.drop(out, at, 50, 18, 1.1 * s, 3.5)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 500, gain: 0.9 * s, attack: 0.3, decay: 3.8 })
    for (let i = 0; i < 4; i += 1) this.ring(out, at + 0.2 + i * 0.35 * jitter(0.4), 60 + Math.random() * 60, 0.25 * s, 1.2, 0.5)
    for (let i = 0; i < 18; i += 1) this.noiseBurst(out, at + Math.random() * 3.5, { type: 'bandpass', freq: 500 + Math.random() * 2200, q: 0.8, gain: 0.12 * s, decay: 0.2 + Math.random() * 0.3 })
  }

  /** Un'arma sganciata che si stacca e colpisce l'asfalto. */
  clank(position: Vec3): void {
    const out = this.voice(position, 0.5)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('hatch_clank', out, at, 0.6) || this.sample('impact_metal', out, at, 0.5, { rate: 0.8 })) return
    this.noiseBurst(out, at, { type: 'highpass', freq: 2200, gain: 0.35, decay: 0.08 })
    this.ring(out, at + 0.45, 240 * jitter(0.1), 0.3, 0.9, 1)
    this.drop(out, at + 0.45, 90, 40, 0.5, 0.35)
    this.ring(out, at + 0.62, 260 * jitter(0.1), 0.15, 0.6, 1)
  }

  /** Metallo che fonde: sfrigolio che si spegne. */
  /** Schiocco di una scarica elettrica: un crepitio acuto e corto. */
  zap(position: Vec3): void {
    const out = this.voice(position, 0.12)
    if (!out) return
    const at = this.ctx!.currentTime
    for (let k = 0; k < 3; k += 1) {
      this.noiseBurst(out, at + k * 0.035 + Math.random() * 0.02, { type: 'highpass', freq: 4200, gain: 0.1, attack: 0.002, decay: 0.05 })
    }
  }

  /** Un gesto di lavoro in officina: martellata, scatti del cricchetto, arco della saldatrice. */
  work(kind: 'hammer' | 'ratchet' | 'weld', position: Vec3): void {
    const out = this.voice(position, 0.75)
    if (!out) return
    const at = this.ctx!.currentTime
    if (kind === 'hammer') {
      this.ring(out, at, 410 * jitter(0.06), 0.17, 0.5, 1)
      this.drop(out, at, 150, 70, 0.14, 0.08)
    } else if (kind === 'ratchet') {
      for (let k = 0; k < 5; k += 1) this.noiseBurst(out, at + k * 0.052, { type: 'bandpass', freq: 3400 * jitter(0.08), q: 3, gain: 0.12, decay: 0.018 })
    } else {
      // L'arco frigge: una base continua e schizzi fitti, di durata diversa ogni volta.
      this.noiseBurst(out, at, { type: 'highpass', freq: 3800, gain: 0.07, attack: 0.02, decay: 0.45 })
      for (let k = 0; k < 7; k += 1) this.noiseBurst(out, at + Math.random() * 0.4, { type: 'bandpass', freq: 2200 + Math.random() * 3600, q: 1.4, gain: 0.1, decay: 0.02 + Math.random() * 0.03 })
    }
  }

  /**
   * Un fiotto del lanciafiamme. Il getto ne spara molti al secondo: i fiotti, corti
   * e sovrapposti, fanno il rombo continuo, con lo scoppiettio del combustibile sopra.
   */
  flame(position: Vec3): void {
    const out = this.voice(position, 0.35)
    if (!out) return
    const at = this.ctx!.currentTime
    this.noiseBurst(out, at, { type: 'lowpass', freq: 520 * jitter(0.15), gain: 0.22, attack: 0.02, decay: 0.16 })
    this.noiseBurst(out, at, { type: 'bandpass', freq: 1300 * jitter(0.2), q: 0.8, gain: 0.08, attack: 0.03, decay: 0.12 })
    if (Math.random() < 0.35) this.noiseBurst(out, at + Math.random() * 0.06, { type: 'highpass', freq: 4200, gain: 0.07, decay: 0.015 })
  }

  /** La carica di espulsione di una granata a grappolo che si apre in aria. */
  pop(position: Vec3): void {
    const out = this.voice(position, 0.4)
    if (!out) return
    const at = this.ctx!.currentTime
    this.drop(out, at, 240, 90, 0.35, 0.12)
    this.noiseBurst(out, at, { type: 'bandpass', freq: 1700, q: 0.9, gain: 0.3, decay: 0.08 })
  }

  /** Un colpo che manca di poco: lo schiocco dell'aria e il sibilo che scende. */
  whiz(position: Vec3): void {
    const out = this.voice(position, 0.2)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('whiz', out, at, 0.6)) return
    this.noiseBurst(out, at, { type: 'highpass', freq: 3200, gain: 0.3, decay: 0.03 })
    this.noiseBurst(out, at + 0.01, { type: 'bandpass', freq: 2600, sweepTo: 520, q: 3.5, gain: 0.3, attack: 0.01, decay: 0.28 })
  }

  /** Salva di fumogeni: quattro tonfi sordi e il fischio della miscela. */
  smoke(position: Vec3): void {
    const out = this.voice(position, 0.4)
    if (!out) return
    const at = this.ctx!.currentTime
    for (let k = 0; k < 4; k += 1) this.drop(out, at + k * 0.06 * jitter(0.3), 190, 70, 0.35, 0.12)
    this.noiseBurst(out, at + 0.35, { type: 'bandpass', freq: 1500, q: 0.6, gain: 0.12, attack: 0.15, decay: 2.4 })
  }

  /** Conferma di bordo: il colpo è a segno, o l'ostile è fuori combattimento. Non passa dal vetro. */
  confirm(kill: boolean): void {
    if (!this.ready) return
    const at = this.ctx!.currentTime
    this.tone(this.buses.effects.direct, at, kill ? 620 : 1650, 0.035, kill ? 0.16 : 0.05)
    if (kill) this.tone(this.buses.effects.direct, at + 0.14, 930, 0.035, 0.22)
  }

  /** Sfiato di un martinetto che scarica la pressione, con lo scatto della valvola. */
  vent(position: Vec3): void {
    const out = this.voice(position, 0.35)
    if (!out) return
    const at = this.ctx!.currentTime
    this.ring(out, at, 780 * jitter(0.1), 0.035, 0.08, 1.2)
    this.noiseBurst(out, at + 0.02, { type: 'bandpass', freq: 5200, sweepTo: 1900, q: 0.7, gain: 0.13, attack: 0.03, decay: 0.75 })
  }

  hiss(position: Vec3): void {
    const out = this.voice(position, 0.3)
    if (!out) return
    const at = this.ctx!.currentTime
    this.noiseBurst(out, at, { type: 'highpass', freq: 3500, gain: 0.18, attack: 0.05, decay: 1.6 })
    this.noiseBurst(out, at, { type: 'bandpass', freq: 900, q: 2, gain: 0.08, attack: 0.1, decay: 1.2 })
  }

  /** Ronzio di un attuatore elettroidraulico che si muove. */
  private servo(out: AudioNode, at: number, duration: number, base: number): void {
    const ctx = this.ctx!
    const start = Math.max(at, ctx.currentTime)
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(base, start)
    osc.frequency.linearRampToValueAtTime(base * 1.9, start + duration * 0.6)
    osc.frequency.linearRampToValueAtTime(base * 1.4, start + duration)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = base * 3
    filter.Q.value = 4
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(0.05, start + duration * 0.25)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(filter)
    filter.connect(amp)
    amp.connect(out)
    osc.start(start)
    osc.stop(start + duration + 0.05)
  }

  /** Fendente di una lama: spostamento d'aria e servo della spalla. */
  swing(position: Vec3): void {
    const out = this.voice(position, 0.4)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('swing', out, at, 0.7)) return
    this.noiseBurst(out, at, { type: 'bandpass', freq: 300, sweepTo: 1500, q: 2, gain: 0.4, attack: 0.08, decay: 0.2 })
    this.servo(out, at, 0.3, 180)
  }

  /** Avvitatore pneumatico e aggancio: un modulo montato. */
  equip(position: Vec3): void {
    const out = this.voice(position, 0.45)
    if (!out) return
    const ctx = this.ctx!
    const at = ctx.currentTime
    // Rumore modulato a 40 Hz: il martellare dell'avvitatore a impulsi.
    const source = ctx.createBufferSource()
    source.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 2200
    filter.Q.value = 1.2
    const amp = ctx.createGain()
    amp.gain.value = 0
    const lfo = ctx.createOscillator()
    lfo.type = 'square'
    lfo.frequency.value = 38
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(0.0001, at)
    depth.gain.linearRampToValueAtTime(0.16, at + 0.04)
    depth.gain.setValueAtTime(0.16, at + 0.38)
    depth.gain.linearRampToValueAtTime(0.0001, at + 0.45)
    lfo.connect(depth)
    depth.connect(amp.gain)
    source.connect(filter)
    filter.connect(amp)
    amp.connect(out)
    source.start(at)
    source.stop(at + 0.5)
    lfo.start(at)
    lfo.stop(at + 0.5)
    this.ring(out, at + 0.5, 330 * jitter(0.1), 0.22, 0.7, 0.9)
    this.drop(out, at + 0.5, 110, 50, 0.3, 0.2)
    this.noiseBurst(out, at + 0.62, { type: 'highpass', freq: 3000, gain: 0.08, attack: 0.03, decay: 0.4 })
  }

  /** Il bersaglio cede e cade all'indietro. */
  targetDown(position: Vec3): void {
    const out = this.voice(position, 0.7)
    if (!out) return
    const at = this.ctx!.currentTime
    this.ring(out, at, 150, 0.45, 2.4, 0.9)
    this.noiseBurst(out, at + 0.55, { type: 'lowpass', freq: 1600, gain: 0.5, decay: 0.7 })
    this.drop(out, at + 0.55, 70, 30, 0.8, 0.6)
    this.ring(out, at + 0.58, 95, 0.3, 1.4, 0.6)
  }

  /** Un mecha che crolla a terra. */
  fall(position: Vec3, tons: number): void {
    const out = this.voice(position, 0.7)
    if (!out) return
    const at = this.ctx!.currentTime
    const heavy = clamp(tons / 100, 0.2, 1)
    this.drop(out, at, 60, 22, 1.2, 1.2)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 900, gain: 0.8, decay: 0.9 })
    this.ring(out, at + 0.03, 80 + (1 - heavy) * 60, 0.45, 1.6, 0.7)
    this.ring(out, at + 0.22, 140, 0.25, 0.9, 0.8)
    this.noiseBurst(out, at + 0.3, { type: 'bandpass', freq: 2500, gain: 0.2, attack: 0.05, decay: 1.2 })
  }

  /* ------------------------------------------------------------------------ */
  /* Il pilota a piedi                                                        */
  /* ------------------------------------------------------------------------ */

  /** Sparo di un'arma da fanteria: carabina, fucile a pompa o pistola. */
  infantryShot(weapon: 'carbine' | 'shotgun' | 'pistol', position: Vec3): void {
    const out = this.voice(position, 0.55)
    if (!out) return
    const at = this.ctx!.currentTime
    const role = weapon === 'carbine' ? 'rifle' : weapon
    if (this.sample(role, out, at, weapon === 'shotgun' ? 0.95 : 0.8)) return
    // Senza file: lo schiocco secco della carica e la coda nell'aria, più corti di quelli dei mech.
    const heavy = weapon === 'shotgun' ? 1 : weapon === 'carbine' ? 0.6 : 0.4
    this.noiseBurst(out, at, { type: 'highpass', freq: 1800, gain: 0.45 + heavy * 0.2, decay: 0.04 })
    this.noiseBurst(out, at, { type: 'lowpass', freq: 1600, gain: 0.35 + heavy * 0.3, decay: 0.09 + heavy * 0.1 })
    this.drop(out, at, 160, 60, 0.25 + heavy * 0.3, 0.12 + heavy * 0.1)
  }

  /** Un passo del pilota: scarponi sull'asfalto o sui detriti. */
  footstepFoot(position: Vec3, heavy = false): void {
    const out = this.voice(position, 0.25)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('step_boot', out, at, heavy ? 0.7 : 0.45)) {
      // Sotto lo scarpone i detriti dell'asfalto rotto.
      if (Math.random() < 0.5) this.sample('step_gravel', out, at, heavy ? 0.3 : 0.18, { rate: 1.3 })
      return
    }
    this.noiseBurst(out, at, { type: 'bandpass', freq: 900, q: 0.8, gain: heavy ? 0.22 : 0.12, decay: 0.06 })
    this.drop(out, at, 120, 60, heavy ? 0.2 : 0.1, 0.06)
  }

  /** Caricatore fuori e dentro, poi l'otturatore. */
  reload(position: Vec3): void {
    const out = this.voice(position, 0.2)
    if (!out) return
    const at = this.ctx!.currentTime
    const outOk = this.sample('reload_out', out, at, 0.6)
    const inOk = this.sample('reload_in', out, at + 0.7, 0.6)
    const cockOk = this.sample('cock', out, at + 1.2, 0.6)
    if (outOk || inOk || cockOk) return
    this.ring(out, at, 1800 * jitter(0.1), 0.05, 0.05, 1.3)
    this.ring(out, at + 0.7, 1400 * jitter(0.1), 0.06, 0.06, 1.3)
    this.noiseBurst(out, at + 1.2, { type: 'bandpass', freq: 2600, q: 2, gain: 0.12, decay: 0.05 })
  }

  /** Il cane che scatta a vuoto: caricatore finito. */
  dryFire(position: Vec3): void {
    const out = this.voice(position, 0.1)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('empty_click', out, at, 0.6)) return
    this.ring(out, at, 2400 * jitter(0.05), 0.05, 0.03, 1.4)
  }

  /** Si impugna un'altra arma o si infila una piastra. */
  equipFoot(position: Vec3, knife = false): void {
    const out = this.voice(position, 0.15)
    if (!out) return
    const at = this.ctx!.currentTime
    if (knife && this.sample('knife_draw', out, at, 0.6)) return
    if (this.sample('cock', out, at, 0.45, { rate: 1.1 })) return
    this.noiseBurst(out, at, { type: 'bandpass', freq: 1500, q: 1, gain: 0.08, decay: 0.12 })
  }

  /** Un colpo a mano: pugno, calcio dell'arma, coltello che entra. */
  punch(position: Vec3, knife = false): void {
    const out = this.voice(position, 0.2)
    if (!out) return
    const at = this.ctx!.currentTime
    if (knife && this.sample('knife_slash', out, at, 0.8)) return
    if (this.sample('punch', out, at, 0.8)) return
    this.drop(out, at, 140, 50, 0.45, 0.12)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 900, gain: 0.3, decay: 0.06 })
  }

  /** Il lancio di una granata: la sicura e lo slancio. */
  throwGrenade(position: Vec3): void {
    const out = this.voice(position, 0.2)
    if (!out) return
    const at = this.ctx!.currentTime
    if (!this.sample('grenade_pin', out, at, 0.5)) this.ring(out, at, 3000, 0.04, 0.04, 1.4)
    if (!this.sample('swing', out, at + 0.25, 0.5, { rate: 1.2 })) this.noiseBurst(out, at + 0.25, { type: 'bandpass', freq: 500, sweepTo: 1800, q: 2, gain: 0.2, attack: 0.05, decay: 0.15 })
  }

  /** Bende e cerotti: la carta che si strappa. */
  bandage(position: Vec3): void {
    const out = this.voice(position, 0.15)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('bandage', out, at, 0.6)) return
    for (let k = 0; k < 4; k += 1) this.noiseBurst(out, at + k * 0.09, { type: 'highpass', freq: 2500, gain: 0.07, attack: 0.02, decay: 0.07 })
  }

  /** Qualcosa raccolto da terra e messo nello zaino. */
  pickup(position: Vec3): void {
    const out = this.voice(position, 0.15)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('pickup', out, at, 0.6)) return
    this.noiseBurst(out, at, { type: 'bandpass', freq: 1200, q: 1, gain: 0.12, decay: 0.15 })
    this.ring(out, at + 0.12, 900, 0.04, 0.08, 1.2)
  }

  /** Un clic d'interfaccia: un oggetto scelto, o lo zaino che si apre (`open`) e si chiude (`close`). */
  uiClick(kind: 'click' | 'open' | 'close' = 'click'): void {
    if (!this.ready) return
    const at = this.ctx!.currentTime
    if (kind !== 'click' && this.sample(kind === 'open' ? 'ui_open' : 'ui_close', this.buses.effects.direct, at, 0.3, { detune: 0.02 })) return
    if (this.sample('ui_click', this.buses.effects.direct, at, 0.25, { detune: 0.02 })) return
    this.tone(this.buses.effects.direct, at, 1400, 0.02, 0.03)
  }

  /** Un uomo colpito. */
  grunt(position: Vec3): void {
    const out = this.voice(position, 0.2)
    if (!out) return
    const at = this.ctx!.currentTime
    // Niente versi sintetici: senza un file si sente solo il colpo sul corpo.
    if (this.sample('grunt', out, at, 0.6, { detune: 0.08 })) return
    this.drop(out, at, 110, 55, 0.2, 0.08)
  }

  /** Un corpo che cade a terra. */
  bodyFall(position: Vec3): void {
    const out = this.voice(position, 0.3)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('body_fall', out, at, 0.7)) return
    this.drop(out, at, 90, 40, 0.4, 0.25)
    this.noiseBurst(out, at, { type: 'lowpass', freq: 700, gain: 0.25, decay: 0.2 })
  }

  /** Mani e scarponi sui pioli: si sale su un mech. */
  climb(position: Vec3): void {
    const out = this.voice(position, 0.35)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('servo', out, at, 0.35)) return
    this.servo(out, at, 0.6, 220)
  }

  /** Il portello della cabina che si apre e si chiude. */
  hatch(position: Vec3): void {
    const out = this.voice(position, 0.45)
    if (!out) return
    const at = this.ctx!.currentTime
    if (this.sample('hatch_open', out, at, 0.8)) {
      this.sample('hatch_close', out, at + 0.9, 0.8)
      return
    }
    this.noiseBurst(out, at, { type: 'bandpass', freq: 4200, sweepTo: 1500, q: 0.7, gain: 0.12, attack: 0.02, decay: 0.5 })
    this.ring(out, at + 0.55, 210 * jitter(0.1), 0.3, 0.8, 0.9)
    this.drop(out, at + 0.55, 100, 45, 0.4, 0.25)
  }

  /* ------------------------------------------------------------------------ */
  /* Motore del mecha                                                         */
  /* ------------------------------------------------------------------------ */

  /**
   * Generatore del mecha in collaudo: al minimo un ronzio basso, a regime
   * una turbina che fischia sopra il rombo. Le transizioni durano come
   * l'avviamento di una turbina vera, un paio di secondi.
   */
  setEngine(level: EngineLevel, tons: number): void {
    if (!this.ctx || !this.ready) return
    if (level === this.engineLevel && (level === 'off' || this.engine)) return
    const ctx = this.ctx
    if (level !== 'off' && !this.engine) this.engine = this.createEngine(tons)
    const voice = this.engine
    if (!voice) {
      this.engineLevel = level
      return
    }
    const now = ctx.currentTime
    const heavy = clamp(tons / 100, 0.15, 1)
    const base = 46 - heavy * 14
    const target = level === 'running' ? 0.55 : level === 'idle' ? 0.22 : 0.0001
    voice.gain.gain.cancelScheduledValues(now)
    voice.gain.gain.setTargetAtTime(target, now, level === 'running' ? 0.6 : 0.8)
    const pitch = level === 'running' ? 1.6 : 1
    voice.low.frequency.setTargetAtTime(base * pitch, now, 0.9)
    voice.mid.frequency.setTargetAtTime(base * 2.01 * pitch, now, 0.9)
    voice.whine.frequency.setTargetAtTime((level === 'running' ? 1900 : 900) * (1.2 - heavy * 0.4), now, 1.2)
    this.placeEngine()

    if (level === 'running' && this.engineLevel !== 'running') {
      // Avviamento: lo scatto del motorino e la turbina che prende giri.
      const out = this.voice(this.enginePosition, 0.5)
      if (out) {
        this.ring(out, now, 210, 0.12, 0.4, 0.8)
        this.noiseBurst(out, now + 0.1, { type: 'bandpass', freq: 600, sweepTo: 2600, q: 0.9, gain: 0.2, attack: 0.6, decay: 0.8 })
      }
    }
    if (level === 'off') {
      const stopping = voice
      this.engine = null
      window.setTimeout(() => {
        for (const source of [stopping.low, stopping.mid, stopping.whine, stopping.rumble]) source.stop()
        stopping.panner.disconnect()
      }, 4000)
    }
    this.engineLevel = level
  }

  /** Giri del motore di un mezzo, 0-1: il tono segue subito, senza l'avviamento della turbina. */
  revEngine(share: number): void {
    if (!this.ctx || !this.engine) return
    const now = this.ctx.currentTime
    const base = 38 + clamp(share, 0, 1) * 74
    this.engine.low.frequency.setTargetAtTime(base, now, 0.12)
    this.engine.mid.frequency.setTargetAtTime(base * 2.01, now, 0.12)
    this.engine.whine.frequency.setTargetAtTime(700 + share * 900, now, 0.2)
  }

  private createEngine(tons: number): EngineVoice {
    const ctx = this.ctx!
    const gain = ctx.createGain()
    gain.gain.value = 0.0001
    const distance = ctx.createGain()
    const panner = ctx.createStereoPanner()
    gain.connect(distance)
    distance.connect(panner)
    panner.connect(this.buses.ambient.dry)
    const send = ctx.createGain()
    send.gain.value = 0.35
    panner.connect(send)
    send.connect(this.buses.ambient.send)

    const heavy = clamp(tons / 100, 0.15, 1)
    const low = ctx.createOscillator()
    low.type = 'sine'
    low.frequency.value = 46 - heavy * 14
    const lowGain = ctx.createGain()
    lowGain.gain.value = 0.7
    low.connect(lowGain)
    lowGain.connect(gain)

    const mid = ctx.createOscillator()
    mid.type = 'triangle'
    mid.frequency.value = (46 - heavy * 14) * 2.01
    const midGain = ctx.createGain()
    midGain.gain.value = 0.18
    mid.connect(midGain)
    midGain.connect(gain)

    const whine = ctx.createOscillator()
    whine.type = 'sine'
    whine.frequency.value = 900
    const whineGain = ctx.createGain()
    whineGain.gain.value = 0.025
    whine.connect(whineGain)
    whineGain.connect(gain)

    const rumble = ctx.createBufferSource()
    rumble.buffer = this.brown
    rumble.loop = true
    const rumbleFilter = ctx.createBiquadFilter()
    rumbleFilter.type = 'lowpass'
    rumbleFilter.frequency.value = 240
    const rumbleGain = ctx.createGain()
    rumbleGain.gain.value = 0.5
    rumble.connect(rumbleFilter)
    rumbleFilter.connect(rumbleGain)
    rumbleGain.connect(gain)

    for (const source of [low, mid, whine, rumble]) source.start()
    return { gain, distance, low, mid, whine, rumble, panner }
  }

  /* ------------------------------------------------------------------------ */
  /* Ambiente                                                                 */
  /* ------------------------------------------------------------------------ */

  /**
   * Il capannone non è mai muto: aria che muove nelle condotte, il ronzio
   * delle lampade e, ogni tanto, un colpo di chiave o una catena lontani.
   */
  private startAmbience(): void {
    const ctx = this.ctx!
    const room = ctx.createBufferSource()
    room.buffer = this.brown
    room.loop = true
    const roomFilter = ctx.createBiquadFilter()
    roomFilter.type = 'lowpass'
    roomFilter.frequency.value = 320
    const roomGain = ctx.createGain()
    roomGain.gain.value = 0.11
    room.connect(roomFilter)
    roomFilter.connect(roomGain)
    roomGain.connect(this.buses.ambient.direct)
    room.start()

    const air = ctx.createBufferSource()
    air.buffer = this.noise
    air.loop = true
    const airFilter = ctx.createBiquadFilter()
    airFilter.type = 'bandpass'
    airFilter.frequency.value = 900
    airFilter.Q.value = 0.5
    const airGain = ctx.createGain()
    airGain.gain.value = 0.008
    air.connect(airFilter)
    airFilter.connect(airGain)
    airGain.connect(this.buses.ambient.direct)
    air.start()

    const hum = ctx.createOscillator()
    hum.frequency.value = 100
    const humGain = ctx.createGain()
    humGain.gain.value = 0.006
    hum.connect(humGain)
    humGain.connect(this.buses.ambient.direct)
    hum.start()

    // La pioggia: fuori uno scroscio aperto, sotto il tetto di lamiera un brontolio più sordo.
    const rain = ctx.createBufferSource()
    rain.buffer = this.noise
    rain.loop = true
    rain.playbackRate.value = 0.83
    const rainFilter = ctx.createBiquadFilter()
    rainFilter.type = 'lowpass'
    const rainGain = ctx.createGain()
    rainGain.gain.value = 0
    rain.connect(rainFilter)
    rainFilter.connect(rainGain)
    rainGain.connect(this.buses.ambient.direct)
    rain.start()

    this.ambience = { reverb: this.reverbReturn, room: roomGain, air: airGain, airFilter, hum: humGain, rain: rainGain, rainFilter }
    this.applyPlace()
    this.scheduleDistantNoise()
  }

  /** Quanto piove, 0-1. */
  setRain(rain: number): void {
    if (Math.abs(rain - this.rain) < 0.02 && (rain > 0 || this.rain === 0)) return
    this.rain = rain
    this.applyPlace()
  }

  /**
   * Hangar o città. All'aperto il riverbero si accorcia a qualche eco dai
   * palazzi, il ronzio delle lampade sparisce e l'aria diventa vento.
   */
  setOutdoor(outdoor: boolean): void {
    if (outdoor === this.outdoor) return
    this.outdoor = outdoor
    this.applyPlace()
  }

  private applyPlace(): void {
    const ctx = this.ctx
    const ambience = this.ambience
    if (!ctx || !ambience) return
    const now = ctx.currentTime
    const outdoor = this.outdoor
    ambience.reverb.gain.setTargetAtTime(outdoor ? 0.2 : 0.55, now, 0.4)
    ambience.room.gain.setTargetAtTime(outdoor ? 0.05 : 0.11, now, 0.6)
    ambience.air.gain.setTargetAtTime(outdoor ? 0.03 : 0.008, now, 0.6)
    ambience.airFilter.frequency.setTargetAtTime(outdoor ? 420 : 900, now, 0.6)
    ambience.hum.gain.setTargetAtTime(outdoor ? 0 : 0.006, now, 0.3)
    ambience.rain.gain.setTargetAtTime(this.rain * (outdoor ? 0.045 : 0.06), now, 0.6)
    ambience.rainFilter.frequency.setTargetAtTime(outdoor ? 5200 : 620, now, 0.6)
  }

  /** Città: un'esplosione molto lontana, un muro che cede, una lamiera che sbatte nel vento. */
  private distantCity(): void {
    const angle = Math.random() * Math.PI * 2
    const position: Vec3 = [Math.cos(angle) * 120, 5, Math.sin(angle) * 120]
    const out = this.voice(position, 0.9, 'ambient')
    if (!out) return
    const at = this.ctx!.currentTime
    const pick = Math.random()
    if (pick < 0.45) {
      this.drop(out, at, 55, 24, 0.9, 1.8)
      this.noiseBurst(out, at, { type: 'lowpass', freq: 300, gain: 0.5, attack: 0.05, decay: 2.2 })
    } else if (pick < 0.75) {
      for (let k = 0; k < 5; k += 1) this.noiseBurst(out, at + k * 0.12 * jitter(0.4), { type: 'lowpass', freq: 900, gain: 0.18, decay: 0.3 })
    } else {
      this.ring(out, at, 70 * jitter(0.2), 0.2, 1.4, 0.6)
    }
  }

  private scheduleDistantNoise(): void {
    window.clearTimeout(this.ambienceTimer)
    this.ambienceTimer = window.setTimeout(() => {
      this.distantNoise()
      this.scheduleDistantNoise()
    }, 5000 + Math.random() * 9000)
  }

  /** Un rumore di lavoro dall'altra parte dell'hangar, o in città un colpo lontano. */
  private distantNoise(): void {
    if (this.outdoor) {
      this.distantCity()
      return
    }
    const side = Math.random() < 0.5 ? -1 : 1
    const position: Vec3 = [side * (24 + Math.random() * 6), 1, -20 + Math.random() * 30]
    const out = this.voice(position, 1.4, 'ambient')
    if (!out) return
    const at = this.ctx!.currentTime
    const pick = Math.random()
    if (pick < 0.4) {
      // Chiave inglese che cade sul cemento.
      this.ring(out, at, 900 * jitter(0.2), 0.12, 0.35, 1.2)
      this.ring(out, at + 0.18, 950 * jitter(0.2), 0.06, 0.25, 1.2)
    } else if (pick < 0.7) {
      // Catena del paranco.
      for (let k = 0; k < 6; k += 1) this.ring(out, at + k * 0.09 * jitter(0.3), 1400 * jitter(0.3), 0.04, 0.12, 1.3)
    } else if (pick < 0.76) {
      // Muletto in retromarcia, dall'altra parte del capannone.
      for (let k = 0; k < 4; k += 1) this.tone(out, at + k * 0.9, 1080, 0.03, 0.42)
    } else if (pick < 0.82) {
      // Altoparlante: le due note prima di un annuncio.
      this.tone(out, at, 659, 0.06, 0.9)
      this.tone(out, at + 0.5, 523, 0.06, 1.2)
    } else if (pick < 0.9) {
      // Sfiato pneumatico.
      this.noiseBurst(out, at, { type: 'highpass', freq: 2500, gain: 0.1, attack: 0.05, decay: 0.7 })
    } else {
      // Una lamiera spostata.
      this.ring(out, at, 75 * jitter(0.2), 0.18, 1.8, 0.6)
    }
  }
}

export const sound = new SoundEngine()
