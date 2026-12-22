import { Fragment, useRef } from 'react'
import { useModalFocus } from '@/lib/focus'
import { keyName, useSettingsStore, type PilotAction } from '@/store/useSettingsStore'
import { useHangarStore } from '@/store/useHangarStore'
import { CC_BY_NAME, CC_BY_URL, MODEL_CREDITS, SOUND_CREDITS, soundLicenseUrl, type SoundCredit } from '@/data/credits'
import { CloseIcon } from './icons'
import { KeyHint } from './primitives'

/** `keys` con due voci indica un intervallo (da… a…). */
const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['1', '6'], label: 'Seleziona una baia (6 è la Titan)' },
  { keys: ['O'], label: 'Schermata del mech o vista dell\'hangar' },
  { keys: ['S'], label: "Vista dell'intera stazione dall'alto: trascina per girare, rotella per zoomare, clic su una baia per aprirla" },
  { keys: ['D'], label: 'Scheda del mech selezionato' },
  { keys: ['T'], label: 'Parte in missione; sul campo chiede conferma per abbandonare' },
  { keys: ['Q'], label: 'Qualità grafica: auto, alta, bassa' },
  { keys: ['A'], label: 'Audio acceso o spento' },
  { keys: ['P'], label: 'Opzioni: partite, volume, tasti, gamepad' },
  { keys: ['H'], label: 'Apre o chiude la guida' },
  { keys: ['Esc'], label: 'Chiude guida e pannelli; in missione apre la pausa' }
]

/** Comandi del pilota in missione. */
export const pilotKeys = (key: Record<PilotAction, string>): Array<{ keys: string[]; label: string }> => [
  { keys: [key.forward, key.back], label: 'Avanti e indietro a velocità costante: al rilascio si ferma' },
  { keys: [key.strafeLeft, key.strafeRight], label: 'Di lato, a sinistra e a destra' },
  { keys: [key.left, key.right], label: 'Virata a mano' },
  { keys: ['Mouse'], label: 'Sguardo e mira: il busto si gira subito verso dove guardi' },
  { keys: [key.jump], label: 'Salto' },
  { keys: [key.lock, 'Destro'], label: "Aggancia l'ostile nel mirino, o lo rilascia: le armi lo seguono da sole" },
  { keys: ['Clic'], label: "Fuoco con l'arma selezionata" },
  { keys: ['1', '4'], label: "Seleziona un'arma, 0 tutte" },
  { keys: [key.fireAll], label: 'Fuoco con tutte le armi' },
  { keys: [key.view], label: 'Prima o terza persona' },
  { keys: [key.smoke], label: 'Fumogeni: nessuno vede attraverso la cortina' },
  { keys: [key.strike], label: "Salva della nave appoggio sull'ostile agganciato, a barra piena" },
  { keys: [key.eject], label: "Sgancia l'arma selezionata" },
  { keys: [key.repair], label: 'Tenuto, da fermi: riparazione in campo' }
]

/** Comandi del pilota sceso dal mech: salto, scatto e ricarica sono quelli nuovi. */
export const footKeys = (key: Record<PilotAction, string>): Array<{ keys: string[]; label: string }> => [
  { keys: [key.forward, key.back], label: 'Cammina: i muri e gli oggetti fermano, non si attraversano' },
  { keys: [key.jump], label: 'Salta: un metro e dieci, non in aria' },
  { keys: ['ShiftLeft'], label: 'Scatto: più veloce, consuma fiato' },
  { keys: [key.repair], label: "Ricarica: l'arma si inclina, si cambia il caricatore" },
  { keys: [key.smoke], label: 'Ti accucci' },
  { keys: [key.fireAll], label: 'Colpo corpo a corpo' }
]

const STEPS: Array<{ title: string; body: string }> = [
  {
    title: 'Scegli un mech',
    body: "Dall'hangar un clic su un mech, o sulla sua targhetta in basso, apre la sua schermata: lui da solo, il pilota accanto, a sinistra i valori, a destra armi, build, potenziamenti e missione. «Hangar» riporta alla vista d'insieme."
  },
  {
    title: 'Monta il mech',
    body: "Apri l'Arsenale e fai clic su un modulo per installarlo, oppure trascina un'arma su uno dei quattro hardpoint. Telaio, gambe, braccia e reattore determinano massa, potenza e stabilità."
  },
  {
    title: 'Fai crescere la squadra',
    body: 'Ogni mech ha un pilota: fa esperienza in missione e migliora danno, corazza, sensori e ricarica. I pezzi si potenziano fino al livello 6 in officina. Un drone di scorta ripara, spara o ricarica gli scudi, e la nave appoggio tira una salva quando hai messo a segno abbastanza colpi.'
  },
  {
    title: 'Controlla gli avvisi',
    body: 'Carico, energia, baricentro e rinculo si ricalcolano a ogni modifica. Un avviso critico indica una build che in campo può cedere o ribaltarsi.'
  },
  {
    title: 'Parti in missione',
    body: "Scegli poligono o scontro e quante munizioni caricare, poi premi T: gli elicotteri sganciano il mech nel quartiere. Le munizioni pesano e si ricaricano solo ai depositi."
  },
  {
    title: 'Pausa, abbandono e ritirata',
    body: "In missione Esc, o la finestra che perde il fuoco, apre il menu di pausa: da soli il mondo si ferma, in squadra la missione continua. Abbandonare chiede conferma e la quota non torna. A piedi con il mech fuori uso puoi scegliere Ritirata, che costa quanto un'espulsione, come cadere a piedi."
  },
  {
    title: 'Combatti in squadra',
    body: 'Nella scheda Missione ospita una stanza o entra con il codice di un altro pilota: fino a quattro mech nella stessa battaglia. Fuori combattimento segui i compagni con le frecce, e si rientra tutti insieme.'
  },
  {
    title: 'Mira da solo',
    body: 'Le armi puntano dove guardi, non sul nemico: il calcolatore di tiro corregge l\'alzo e il colpo va sul mirino se la linea è libera. I missili si dirigono sul punto mirato. Sotto il 15% di integrità il pilota viene espulso.'
  },
  {
    title: 'Guarda il cielo',
    body: 'Ogni tanto passa una pattuglia di tre caccia in fila. Se è alleata lascia i razzi sugli ostili; se è ostile la plancia ti avvisa e i razzi cadono dove sei in quel momento: muoviti.'
  }
]

/** Guida: come si usa il banco, scorciatoie e controlli della camera. */
export function HelpOverlay() {
  const helpOpen = useHangarStore((state) => state.helpOpen)
  const toggleHelp = useHangarStore((state) => state.toggleHelp)
  const bindings = useSettingsStore((state) => state.bindings)
  const root = useRef<HTMLDivElement>(null)
  useModalFocus(root, helpOpen)
  if (!helpOpen) return null

  return (
    <div
      ref={root}
      className="absolute inset-0 z-[70] flex items-center justify-center bg-black/60 p-6"
      onClick={toggleHelp}
      role="presentation"
    >
      <section
        className="panel rise-in max-h-full w-[min(720px,100%)]"
        onClick={(event) => event.stopPropagation()}
        aria-modal="true"
        role="dialog"
        aria-label="Guida"
      >
        <header className="panel-head">
          <h2 className="panel-title">Guida</h2>
          <button type="button" className="btn btn-quiet" onClick={toggleHelp} aria-label="Chiudi la guida">
            <CloseIcon />
            <KeyHint>Esc</KeyHint>
          </button>
        </header>
        <div className="panel-body flex-1 overflow-y-auto">
          <ol className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className="num text-ui text-fg-3">{index + 1}</span>
                <div>
                  <h3 className="text-ui font-medium text-fg">{step.title}</h3>
                  <p className="mt-1 text-body text-fg-2">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-body text-fg-2">
            Le baie da 1 a 5 montano moduli standard. La baia Titan, sul fondo dell&apos;hangar, monta solo moduli Titan.
          </p>

          <div className="divider my-4" />

          <h3 className="label">Scorciatoie</h3>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {SHORTCUTS.map((shortcut) => (
              <div key={shortcut.label} className="flex min-h-8 items-center justify-between gap-3 py-1">
                <dt className="min-w-0 text-body text-fg-2">{shortcut.label}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-fg-3">
                  {shortcut.keys.map((key, index) => (
                    <Fragment key={key}>
                      {index > 0 ? <span aria-hidden>–</span> : null}
                      <KeyHint>{key}</KeyHint>
                    </Fragment>
                  ))}
                </dd>
              </div>
            ))}
          </dl>

          <h3 className="label mt-4">In missione</h3>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {pilotKeys(bindings).map((shortcut) => (
              <div key={shortcut.label} className="flex min-h-8 items-center justify-between gap-3 py-1">
                <dt className="min-w-0 text-body text-fg-2">{shortcut.label}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-fg-3">
                  {shortcut.keys.map((key, index) => (
                    <Fragment key={key}>
                      {index > 0 ? <span aria-hidden>{shortcut.keys[0] === '1' ? '–' : '·'}</span> : null}
                      <KeyHint>{keyName(key)}</KeyHint>
                    </Fragment>
                  ))}
                </dd>
              </div>
            ))}
          </dl>

          <h3 className="label mt-4">A piedi</h3>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {footKeys(bindings).map((shortcut) => (
              <div key={shortcut.label} className="flex min-h-8 items-center justify-between gap-3 py-1">
                <dt className="min-w-0 text-body text-fg-2">{shortcut.label}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-fg-3">
                  {shortcut.keys.map((key, index) => (
                    <Fragment key={key}>
                      {index > 0 ? <span aria-hidden>·</span> : null}
                      <KeyHint>{keyName(key)}</KeyHint>
                    </Fragment>
                  ))}
                </dd>
              </div>
            ))}
          </dl>

          <div className="divider my-4" />

          <h3 className="label">Camera</h3>
          <p className="mt-2 text-body text-fg-2">
            In panoramica la camera sta ferma davanti alla fila: trascina per girarti e vedere tutti e sei i mech. In una baia
            trascina per girare attorno al mech scelto. Niente zoom. In missione la guida il pilota.
          </p>

          <div className="divider my-4" />

          <h3 className="label">Crediti</h3>
          <p className="mt-2 text-body text-fg-2">
            Tutti i modelli 3D vengono da Sketchfab con licenza{' '}
            <a className="underline" href={CC_BY_URL} target="_blank" rel="noreferrer">
              {CC_BY_NAME}
            </a>{' '}
            e sono ridotti o tagliati per il simulatore (le modifiche sono in <span className="num">assets/models/CREDITS.md</span>). Titolo,
            autore e pagina d&apos;origine di ciascuno:
          </p>
          <ul className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {MODEL_CREDITS.flatMap((entry) => entry.credits).map((credit) => (
              <li key={credit.sourceUrl} className="text-body text-fg-2">
                <a className="underline" href={credit.sourceUrl} target="_blank" rel="noreferrer">
                  «{credit.title}»
                </a>{' '}
                di{' '}
                <a className="underline" href={credit.authorUrl} target="_blank" rel="noreferrer">
                  {credit.author}
                </a>{' '}
                <span className="text-fg-3">
                  ·{' '}
                  <a className="underline" href={CC_BY_URL} target="_blank" rel="noreferrer">
                    {CC_BY_NAME}
                  </a>{' '}
                  · {credit.use}
                </span>
              </li>
            ))}
          </ul>

          <h3 className="label mt-4">Suoni</h3>
          <p className="mt-2 text-body text-fg-2">
            Gli effetti sonori vengono da OpenGameArt, Freesound e Kenney, ritagliati e normalizzati per il simulatore. Quelli con licenza
            CC BY 3.0, che chiede l&apos;attribuzione, sono qui sotto; gli altri sono CC0 e stanno nell&apos;elenco ripiegabile.
          </p>
          <ul className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {SOUND_CREDITS.filter((credit) => credit.license !== 'CC0').map((credit) => (
              <SoundCreditItem key={credit.url} credit={credit} />
            ))}
          </ul>
          <details className="mt-3">
            <summary className="cursor-pointer text-body text-fg-2">Suoni in pubblico dominio (CC0)</summary>
            <ul className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {SOUND_CREDITS.filter((credit) => credit.license === 'CC0').map((credit) => (
                <SoundCreditItem key={credit.url} credit={credit} />
              ))}
            </ul>
          </details>
        </div>
      </section>
    </div>
  )
}

function SoundCreditItem({ credit }: { credit: SoundCredit }) {
  return (
    <li className="text-body text-fg-2">
      <a className="underline" href={credit.url} target="_blank" rel="noreferrer">
        «{credit.title}»
      </a>{' '}
      di {credit.author}{' '}
      <span className="text-fg-3">
        ·{' '}
        <a className="underline" href={soundLicenseUrl(credit)} target="_blank" rel="noreferrer">
          {credit.license}
        </a>
      </span>
    </li>
  )
}
