import { useId, useState, type FormEvent } from 'react'
import { EMAIL_RICHIESTE, LIMITI, POSTAZIONI_MASSIME, leggiRichiesta, type EsitoRichiesta } from '@/lib/richiesta'

const ESITO: Record<EsitoRichiesta, string> = {
  inviata: 'Richiesta inviata. La chiave di licenza arriva via email: incollala nel campo qui sopra.',
  posta: 'La richiesta è pronta nel tuo programma di posta: premi Invia da lì. La chiave di licenza arriva via email.',
  errore: `Non riesco a mandare la richiesta. Scrivi a ${EMAIL_RICHIESTE} con nome, azienda e numero di postazioni.`
}

/** Modulo per chiedere la licenza senza uscire dal programma. Sta nella schermata della licenza e nelle Opzioni. */
export function RichiestaForm() {
  const id = useId()
  const [invio, setInvio] = useState(false)
  const [esito, setEsito] = useState<EsitoRichiesta | null>(null)
  const [errore, setErrore] = useState<string | null>(null)

  const invia = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (invio) return
    const richiesta = leggiRichiesta(Object.fromEntries(new FormData(event.currentTarget)))
    setEsito(null)
    setErrore(richiesta ? null : 'Servono il nome e un indirizzo email valido.')
    if (!richiesta) return
    setInvio(true)
    setEsito((await window.aegis?.licenza.richiedi(richiesta).catch(() => 'errore' as const)) ?? 'errore')
    setInvio(false)
  }

  return (
    <form className="space-y-2" onSubmit={(event) => void invia(event)} noValidate aria-label="Richiesta di licenza">
      <div className="grid grid-cols-2 gap-2">
        <input className="field w-full" name="nome" maxLength={LIMITI.nome} autoComplete="name" placeholder="Nome e cognome" aria-label="Nome e cognome" required />
        <input className="field w-full" name="azienda" maxLength={LIMITI.azienda} autoComplete="organization" placeholder="Azienda (facoltativa)" aria-label="Azienda, facoltativa" />
        <input className="field w-full" name="email" type="email" maxLength={LIMITI.email} autoComplete="email" placeholder="Email a cui mandare la chiave" aria-label="Email a cui mandare la chiave" required />
        <label className="flex items-center gap-2 text-label text-fg-2" htmlFor={`${id}-postazioni`}>
          <span className="shrink-0">Computer</span>
          <input id={`${id}-postazioni`} className="field num w-full" name="postazioni" type="number" min={1} max={POSTAZIONI_MASSIME} defaultValue={1} />
        </label>
      </div>
      <textarea className="field block h-auto w-full resize-none py-2" name="messaggio" rows={2} maxLength={LIMITI.messaggio} placeholder="Messaggio (facoltativo)" aria-label="Messaggio, facoltativo" />
      {errore ? (
        <p className="text-label text-crit" role="alert">
          {errore}
        </p>
      ) : null}
      {esito ? (
        <p className={`text-label ${esito === 'errore' ? 'text-crit' : 'text-ok'}`} role="status">
          {ESITO[esito]}
        </p>
      ) : null}
      <button type="submit" className="btn" disabled={invio}>
        {invio ? 'Invio…' : 'Richiedi la licenza'}
      </button>
    </form>
  )
}
