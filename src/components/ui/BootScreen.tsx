import { useEffect, useMemo, useState } from 'react'
import type { AppUpdate } from '@/vite-env'
import { useHangarStore } from '@/store/useHangarStore'
import { loadingLabel, useBootStore, type BootReason } from '@/store/useBootStore'
import { useFieldStore } from '@/field/fieldState'
import { MAPS, missionOf } from '@/field/missions'
import collaudo from '@/assets/caricamento/collaudo.webp'
import district from '@/assets/caricamento/district.webp'
import hangar from '@/assets/caricamento/hangar.webp'
import industrial from '@/assets/caricamento/industrial.webp'

const FADE_TIME = 400

// Già in memoria quando servono: la copertina sale in meno di due decimi di secondo.
for (const src of [collaudo, district, industrial]) new Image().src = src

const CONSIGLI: Record<'hangar' | 'campo', string[]> = {
  hangar: [
    'Ogni pezzo pesa: con un carico oltre il limite il mech è più lento e meno stabile.',
    "Un'arma sganciata in missione resta sul campo: al rientro va sostituita.",
    'Nel Catalogo mech puoi vendere i tuoi ad altre aziende.'
  ],
  campo: [
    'Il colpo cade con la distanza: sui bersagli lontani alza il tiro e correggi per il vento.',
    'Il numero accanto al mirino è la distanza del punto mirato. Se è molto corto, davanti c\'è un ostacolo.',
    "Le armi scaldano: smetti di sparare per una decina di secondi e tornano fredde.",
    'Nei depositi, i riquadri gialli della mappa, si ricaricano munizioni, carburante e ricambi.',
    'Con V passi dalla cabina alla vista esterna.'
  ]
}

/** Dove si sta andando: immagine, titolo e una riga sotto. */
function destinazione(reason: BootReason) {
  if (reason !== 'enter') return { foto: hangar, titolo: reason === 'boot' ? 'Mech Simulator' : 'Hangar', luogo: reason === 'boot' ? 'Hangar' : 'Rientro alla base', consigli: CONSIGLI.hangar }
  const { mode, map } = useFieldStore.getState()
  const { bays, activeBay } = useHangarStore.getState()
  const place = MAPS[map].label
  return {
    foto: mode === 'range' ? collaudo : map === 'industrial' ? industrial : district,
    titolo: missionOf(mode).label,
    luogo: `${bays[activeBay - 1].loadout.callsign}, ${place.toLowerCase()}`,
    consigli: CONSIGLI.campo
  }
}

/**
 * Schermata di caricamento, all'avvio e a ogni passaggio fra hangar e campo.
 * Mostra dove si sta andando e copre la scena mentre `SceneWarmup` carica i modelli, compila la grafica e
 * aspetta che i fotogrammi siano regolari; mostra a che punto è. Se all'avvio
 * c'è una versione nuova la propone qui, prima di entrare: in hangar resta
 * comunque il pulsante in alto.
 */
export function BootScreen() {
  const setBooted = useHangarStore((state) => state.setBooted)
  const reason = useBootStore((state) => state.reason)
  const stage = useBootStore((state) => state.stage)
  const progress = useBootStore((state) => state.progress)
  const since = useBootStore((state) => state.since)
  // Una volta per passaggio: mentre si carica né la meta né il consiglio cambiano.
  const { foto, titolo, luogo, consiglio } = useMemo(() => {
    const { consigli, ...meta } = destinazione(reason)
    return { ...meta, consiglio: consigli[Math.floor(since) % consigli.length] }
  }, [reason, since])
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [phase, setPhase] = useState<'cover' | 'fading' | 'gone'>('cover')

  useEffect(() => {
    void window.aegis?.update.get().then(setUpdate)
    return window.aegis?.update.onChange(setUpdate)
  }, [])

  const ready = stage === 'ready'
  const waitingOnUpdate = ready && reason === 'boot' && update !== null && !dismissed

  // Un nuovo passaggio, anche mentre la copertina di prima sta ancora sfumando.
  if (!ready && phase !== 'cover') setPhase('cover')

  useEffect(() => {
    if (!ready || waitingOnUpdate || phase !== 'cover') return
    setBooted(true)
    setPhase('fading')
  }, [ready, waitingOnUpdate, phase, setBooted])

  // A dissolvenza finita la copertina si smonta.
  useEffect(() => {
    if (phase !== 'fading') return
    const remove = window.setTimeout(() => setPhase('gone'), FADE_TIME)
    return () => window.clearTimeout(remove)
  }, [phase])

  if (phase === 'gone') return null
  const percent = Math.round(progress * 100)

  return (
    <div
      className={`absolute inset-0 z-[80] bg-surface-page transition-opacity duration-[400ms] ease-out ${
        phase === 'fading' ? 'pointer-events-none opacity-0' : 'opacity-100'
      } ${reason === 'boot' ? '' : 'cover-in'}`}
      data-cover
    >
      <img src={foto} alt="" decoding="sync" className="absolute inset-0 h-full w-full object-cover" />
      <div className="loading-shade absolute inset-0" />

      {waitingOnUpdate && update ? (
        <div className="panel absolute left-1/2 top-1/2 w-[420px] -translate-x-1/2 -translate-y-1/2 p-5 text-center">
          <p className="text-fg">C'è una versione nuova: {update.version}</p>
          <p className="mt-1 text-body text-fg-2">
            {update.ready ? 'È già scaricata: si installa riavviando il simulatore. Le partite restano.' : 'Si scarica dalla pagina di Mech Simulator.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void window.aegis?.update.apply()}>
              {update.ready ? 'Aggiorna ora' : 'Apri la pagina'}
            </button>
            <button type="button" className="btn" onClick={() => setDismissed(true)}>
              Più tardi
            </button>
          </div>
        </div>
      ) : (
        <div className="absolute inset-x-16 bottom-14">
          <p className="text-[44px] font-semibold leading-none text-fg">{titolo}</p>
          <p className="mt-3 text-figure text-fg-2">{luogo}</p>
          <p className="mb-6 mt-8 max-w-[62ch] text-ui text-fg-2">{consiglio}</p>
          <div className="h-1 w-full overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label="Caricamento" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            {/* Si sposta invece di allargarsi: lo muove la scheda video, anche mentre la pagina è occupata a montare la scena. */}
            <div className="h-full rounded-full bg-accent transition-transform duration-700 ease-out" style={{ transform: `translateX(${percent - 100}%)` }} />
          </div>
          <p className="mt-3 flex justify-between text-body text-fg-2">
            <span>{loadingLabel(reason, stage)}</span>
            <span className="num">{percent}%</span>
          </p>
        </div>
      )}
    </div>
  )
}
