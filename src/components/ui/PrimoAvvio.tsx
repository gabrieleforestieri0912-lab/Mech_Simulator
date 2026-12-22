import { useEffect, useRef, useState } from 'react'
import { getPart } from '@/data/partsCatalog'
import { bloccato, type StatoLicenza } from '@/lib/licenza'
import { numeroPasso, prossimoPasso, type StatoGuida } from '@/lib/guida'
import { useBootStore } from '@/store/useBootStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useGuidaStore } from '@/store/useGuidaStore'
import { useHangarStore } from '@/store/useHangarStore'
import { useLicenzaStore } from '@/store/useLicenzaStore'
import { useSettingsStore } from '@/store/useSettingsStore'
import { useNomeDaChiedere } from './NomeHangar'

/* ============================================================================
 * Primo avvio guidato
 * Sei passi con una scheda piccola in basso a sinistra e un anello attorno al
 * controllo da usare. Nessun passo si aspetta un clic su «Avanti»: si segnano
 * da soli quando lo stato del simulatore mostra che l'azione è stata fatta.
 * La scheda e l'anello non prendono mai il puntatore, tranne «Salta».
 * ========================================================================== */

/** Ogni quanto si rimisura il bersaglio: la scena si muove e le schermate si cambiano sotto. */
const MISURA_MS = 200
const LARGHEZZA_SCHEDA = 288
const ALTEZZA_STIMATA = 168
const MARGINE = 12

/**
 * Dove sta la scheda, in px dal bordo sinistro e dal basso, secondo la schermata: in hangar sopra la fila delle baie,
 * in baia accanto alla colonna del mech e sopra la barra dei comandi, in campo nella fascia libera a sinistra, fra gli avvisi
 * in alto e gli strumenti di bordo in basso (`alto`: dal bordo superiore invece che dal basso).
 */
const POSIZIONI = {
  hangar: { sinistra: MARGINE, sotto: 104 },
  baia: { sinistra: 364, sotto: 84 },
  campo: { sinistra: 16, alto: 232 }
} as const satisfies Record<string, { sinistra: number; sotto?: number; alto?: number }>

interface Area {
  left: number
  top: number
  width: number
  height: number
}

const uguali = (a: Area | null, b: Area | null) => a === b || (a !== null && b !== null && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height)

const siSovrappongono = (a: Area, b: Area) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

/** La parte di un elemento che si vede davvero: tagliata dai pannelli che scorrono e dalla finestra. */
function areaVisibile(elemento: Element): Area | null {
  const r = elemento.getBoundingClientRect()
  let [sinistra, alto, destra, basso] = [r.left, r.top, r.right, r.bottom]
  for (let padre = elemento.parentElement; padre; padre = padre.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(padre)
    if (!/(auto|scroll|hidden|clip)/.test(`${overflowX}${overflowY}`)) continue
    const taglio = padre.getBoundingClientRect()
    ;[sinistra, alto, destra, basso] = [Math.max(sinistra, taglio.left), Math.max(alto, taglio.top), Math.min(destra, taglio.right), Math.min(basso, taglio.bottom)]
  }
  ;[sinistra, alto, destra, basso] = [Math.max(sinistra, 0), Math.max(alto, 0), Math.min(destra, window.innerWidth), Math.min(basso, window.innerHeight)]
  return destra - sinistra > 0 && basso - alto > 0 ? { left: Math.round(sinistra), top: Math.round(alto), width: Math.round(destra - sinistra), height: Math.round(basso - alto) } : null
}

/** Un tratto per ogni arma montata e per ogni arma in produzione: cambia quando se ne monta, cambia o smonta una. */
const armiMontate = (state: ReturnType<typeof useHangarStore.getState>) =>
  state.bays
    .map((baia) => `${baia.id}:${Object.entries(baia.loadout.weapons).filter(([, id]) => Boolean(id)).map(([attacco, id]) => `${attacco}=${id}`).sort().join(',')}`)
    .join('|')

const armiInProduzione = (state: ReturnType<typeof useCompanyStore.getState>) =>
  state.jobs
    .filter((lavoro) => lavoro.kind === 'production' && lavoro.install && lavoro.partId && getPart(lavoro.partId)?.category === 'weapon')
    .map((lavoro) => lavoro.id)
    .join(',')

/** Il percorso compare solo con l'hangar acceso, senza una schermata sopra e con la licenza a posto. */
function useVisibile(): boolean {
  const copertina = useBootStore((state) => state.stage !== 'ready')
  const avviato = useHangarStore((state) => state.booted)
  const guida = useHangarStore((state) => state.helpOpen || state.dossierOpen)
  const opzioni = useSettingsStore((state) => state.open)
  const rapporto = useCompanyStore((state) => state.debrief !== null || state.view !== null)
  const licenza = useLicenzaStore((state) => state.stato !== null && bloccato(state.stato as StatoLicenza))
  // Prima si dà il nome all'hangar, poi comincia il percorso.
  const nome = useNomeDaChiedere()
  const archivio = useGuidaStore((state) => !state.saltata && !state.completata)
  return archivio && avviato && !copertina && !guida && !opzioni && !rapporto && !licenza && !nome
}

export function PrimoAvvio() {
  const visibile = useVisibile()
  const fatti = useGuidaStore((state) => state.fatti)
  const scheda = useGuidaStore((state) => state.scheda)
  const vistaBaia = useHangarStore((state) => state.cameraMode === 'bay')
  const inCampo = useHangarStore((state) => state.bays.some((baia) => baia.testMode))
  const stazione = useHangarStore((state) => state.cameraMode === 'station')
  const montate = useHangarStore(armiMontate)
  const inProduzione = useCompanyStore(armiInProduzione)
  const armi = `${montate}#${inProduzione}`

  const passo = prossimoPasso(fatti)
  // Le armi di partenza si fissano quando comincia il loro passo, non prima.
  const [riferimento, setRiferimento] = useState<{ id: string | null; armi: string }>({ id: null, armi: '' })
  useEffect(() => {
    if (passo && riferimento.id !== passo.id) setRiferimento({ id: passo.id, armi })
  }, [passo, riferimento.id, armi])
  const armiIniziali = riferimento.id === passo?.id ? riferimento.armi : armi

  const stato: StatoGuida = { vistaBaia, armi, armiIniziali, scheda, inCampo }
  const fatto = visibile && passo !== null && riferimento.id === passo.id && passo.completatoQuando(stato)
  useEffect(() => {
    if (fatto && passo) useGuidaStore.getState().segna(passo.id)
  }, [fatto, passo])

  // La scheda si vede solo dove ha senso: non nella vista della stazione (nessun controllo da evidenziare) né in missione, sopra la cabina,
  // tranne il passo che invita a rientrare. I passi non si perdono: al rientro si riprende da quello giusto.
  const mostra = visibile && passo !== null && !stazione && (!inCampo || passo.id === 'rientro')

  const schedaRef = useRef<HTMLElement>(null)
  const [anello, setAnello] = useState<Area | null>(null)
  const [aDestra, setADestra] = useState(false)
  const posizione = inCampo ? 'campo' : vistaBaia ? 'baia' : 'hangar'
  const { sinistra, ...ancora } = POSIZIONI[posizione]
  const sotto = 'sotto' in ancora ? ancora.sotto : undefined
  const alto = 'alto' in ancora ? ancora.alto : undefined

  // Misura il controllo da evidenziare e sceglie il lato della scheda in modo che non lo copra.
  useEffect(() => {
    if (!mostra || !passo) {
      setAnello(null)
      return
    }
    let portato = false
    const misura = () => {
      const elemento = document.querySelector(passo.bersaglio)
      // Un controllo in un pannello che scorre, fuori vista, si porta in vista una volta sola per passo.
      if (elemento && !portato) {
        portato = true
        elemento.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
      const area = elemento ? areaVisibile(elemento) : null
      setAnello((corrente) => (uguali(corrente, area) ? corrente : area))
      if (!area) return
      const altezza = schedaRef.current?.offsetHeight || ALTEZZA_STIMATA
      const top = alto ?? window.innerHeight - (sotto ?? 0) - altezza
      const scoperto = { left: area.left - 8, top: area.top - 8, width: area.width + 16, height: area.height + 16 }
      const copreSinistra = siSovrappongono({ left: sinistra, top, width: LARGHEZZA_SCHEDA, height: altezza }, scoperto)
      const copreDestra = siSovrappongono({ left: window.innerWidth - MARGINE - LARGHEZZA_SCHEDA, top, width: LARGHEZZA_SCHEDA, height: altezza }, scoperto)
      setADestra(copreSinistra && !copreDestra)
    }
    misura()
    const timer = window.setInterval(misura, MISURA_MS)
    return () => window.clearInterval(timer)
  }, [mostra, passo, sinistra, sotto, alto])

  if (!mostra || !passo) return null
  const { numero, totale } = numeroPasso(passo)

  return (
    <>
      {anello ? (
        <div className="guida-anello" aria-hidden style={{ left: anello.left - 5, top: anello.top - 5, width: anello.width + 10, height: anello.height + 10 }} />
      ) : null}
      <aside ref={schedaRef} className="guida-scheda" style={{ ...(alto === undefined ? { bottom: sotto } : { top: alto }), ...(aDestra ? { right: MARGINE } : { left: sinistra }) }} aria-label="Percorso guidato" aria-live="polite">
        <p className="guida-passo">
          Passo {numero} di {totale}
        </p>
        <h2 className="guida-titolo">{passo.titolo}</h2>
        <p className="guida-testo">{passo.testo}</p>
        <button type="button" className="btn btn-quiet guida-salta" onClick={() => useGuidaStore.getState().salta()}>
          Salta il percorso
        </button>
      </aside>
    </>
  )
}
