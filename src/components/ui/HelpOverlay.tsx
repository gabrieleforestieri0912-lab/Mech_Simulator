import { useHangarStore } from '@/store/useHangarStore'
import { KeyHint } from './primitives'

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['1', '5'], label: 'Seleziona la baia in primo piano' },
  { keys: ['O'], label: 'Alterna vista baia / panoramica' },
  { keys: ['T'], label: 'Avvia o termina il collaudo fisico' },
  { keys: ['F'], label: 'Ciclo di fuoco su tutti gli hardpoint' },
  { keys: ['S'], label: 'Stress test cinematico sul telaio' },
  { keys: ['M'], label: 'Attiva o spegne il gait procedurale' },
  { keys: ['R'], label: 'Sostituisce il bersaglio corazzato' },
  { keys: ['Q'], label: 'Cicla la qualità grafica (auto / alta / bassa)' },
  { keys: ['H'], label: 'Apre o chiude questa guida' },
  { keys: ['Esc'], label: 'Chiude guida e notifiche' }
]

const STEPS: Array<{ index: string; title: string; body: string }> = [
  {
    index: '01',
    title: 'Componi il mecha',
    body: 'Scegli un modulo dall\'arsenale e cliccalo, oppure trascinalo su uno dei quattro hardpoint. Telaio, gambe, braccia e reattore definiscono massa, potenza e stabilità.'
  },
  {
    index: '02',
    title: 'Leggi la diagnostica',
    body: 'Carico, bilancio energetico, baricentro e rinculo vengono ricalcolati a ogni modifica. Gli avvisi critici preannunciano un collasso durante il test.'
  },
  {
    index: '03',
    title: 'Avvia il collaudo',
    body: 'Premi T: la baia si chiude con barriere olografiche e la fisica Rapier prende il controllo. Una build instabile può davvero ribaltarsi.'
  },
  {
    index: '04',
    title: 'Fuoco e stress',
    body: 'Con F ogni arma spara verso il bersaglio: il rinculo è applicato al telaio e agli arti. Con S vengono simulati impatti violenti sul tronco.'
  }
]

/** Guida operativa a schermo intero. */
export function HelpOverlay() {
  const helpOpen = useHangarStore((state) => state.helpOpen)
  const toggleHelp = useHangarStore((state) => state.toggleHelp)
  if (!helpOpen) return null

  return (
    <div
      className="absolute inset-0 z-[70] flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
      onClick={toggleHelp}
      role="presentation"
    >
      <section
        className="panel animate-rise max-h-[88vh] w-[min(820px,94vw)] overflow-y-auto"
        onClick={(event) => event.stopPropagation()}
        aria-modal="true"
        role="dialog"
        aria-label="Guida comandi"
      >
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Manuale operativo // Mechbay</h2>
            <p className="panel-sub">Procedure di assemblaggio e collaudo</p>
          </div>
          <button type="button" className="btn btn-ghost px-2.5" onClick={toggleHelp} aria-label="Chiudi guida">
            ✕ <KeyHint>Esc</KeyHint>
          </button>
        </header>
        <div className="panel-body">
          <div className="grid gap-2 sm:grid-cols-2">
            {STEPS.map((step) => (
              <article key={step.index} className="border border-slate-500/14 bg-black/25 p-3">
                <div className="flex items-center gap-2">
                  <span className="font-tech text-[18px] leading-none text-holo/70">{step.index}</span>
                  <h3 className="font-display text-[13px] font-semibold uppercase tracking-[0.1em] text-slate-100">{step.title}</h3>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400/85">{step.body}</p>
              </article>
            ))}
          </div>

          <h3 className="section-label mt-4">Scorciatoie da tastiera</h3>
          <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {SHORTCUTS.map((shortcut) => (
              <div key={shortcut.label} className="flex items-center justify-between gap-2 border border-slate-500/10 bg-black/25 px-2 py-1.5">
                <span className="text-[10.5px] text-slate-300/85">{shortcut.label}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {shortcut.keys.map((key) => (
                    <KeyHint key={key}>{key}</KeyHint>
                  ))}
                </span>
              </div>
            ))}
          </div>

          <h3 className="section-label mt-4">Controlli camera</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400/85">
            Trascina con il tasto sinistro per orbitare, usa la rotella per zoomare e il tasto destro per traslare.
            La camera segue automaticamente la baia attiva e inquadra il bersaglio durante il collaudo.
          </p>
        </div>
      </section>
    </div>
  )
}
