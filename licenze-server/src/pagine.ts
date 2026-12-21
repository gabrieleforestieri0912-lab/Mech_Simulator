/** Pagine HTML e testo dell'email, in italiano, con stile incorporato e nessuna risorsa esterna. */

export const passaggiAttivazione = ['Apri Mech Simulator.', 'Vai in Opzioni, poi Licenza.', 'Incolla la chiave nel campo e premi Attiva.'] as const

export function proteggi(testo: string): string {
  return testo.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** Indirizzo `https:` ben formato, oppure `null`: un valore di configurazione sbagliato non diventa mai un link strano. */
export function indirizzoHttps(valore: string | undefined): string | null {
  if (!valore || valore.trim() === '') return null
  try {
    const url = new URL(valore.trim())
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

const STILE = `
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#0e1116;color:#e7ebf0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:640px;background:#161b22;border:1px solid #2a323d;border-radius:12px;padding:32px}
h1{margin:0 0 8px;font-size:1.6rem;line-height:1.2}
p{margin:12px 0}
.piccolo{color:#9aa6b2;font-size:.9rem}
ol{margin:12px 0;padding-left:1.3rem}
li{margin:4px 0}
textarea{display:block;width:100%;min-height:9.5rem;resize:vertical;padding:12px;border-radius:8px;border:1px solid #3a4452;background:#0b0e13;color:#f2f5f8;font:13px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;word-break:break-all}
.azioni{display:flex;flex-wrap:wrap;gap:12px;margin:14px 0}
.pulsante{display:inline-block;padding:10px 18px;border-radius:8px;border:1px solid #4d8fd6;background:#1f5fa8;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.pulsante.secondario{background:transparent;border-color:#3a4452;color:#e7ebf0}
.avviso{border-left:3px solid #d6a14d;padding:4px 14px;margin:20px 0 0;background:#1d1a14}
a{color:#7db4ee}
`

function documento(titolo: string, corpo: string): string {
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${proteggi(titolo)}</title>
<style>${STILE}</style>
</head>
<body>
<main>
${corpo}
</main>
</body>
</html>
`
}

const rigaAssistenza = (assistenza: string | null): string =>
  assistenza ? `<p class="piccolo">Se qualcosa non funziona scrivi a <a href="mailto:${proteggi(assistenza)}">${proteggi(assistenza)}</a>: ti rispondiamo con la chiave giusta.</p>` : ''

export function paginaChiave(opzioni: { chiave: string; scarica: string | null; assistenza: string | null; nonce: string }): string {
  const { chiave, scarica, assistenza, nonce } = opzioni
  const passaggi = passaggiAttivazione.map((p) => `<li>${proteggi(p)}</li>`).join('')
  const corpo = `<h1>Grazie per l'acquisto</h1>
<p>Questa è la tua chiave di licenza di Mech Simulator.</p>
<textarea id="chiave" readonly spellcheck="false" aria-label="Chiave di licenza">${proteggi(chiave)}</textarea>
<div class="azioni">
<button type="button" class="pulsante" id="copia">Copia la chiave</button>
${scarica ? `<a class="pulsante secondario" href="${proteggi(scarica)}" rel="noopener noreferrer">Scarica Mech Simulator</a>` : ''}
</div>
<p>Per attivarla:</p>
<ol>${passaggi}</ol>
<p>L'attivazione funziona anche senza collegamento a internet.</p>
<div class="avviso"><p><strong>Conserva questa chiave.</strong> Salvala in un posto sicuro, per esempio in un gestore di password: ti serve se reinstalli il simulatore o cambi computer. Puoi ricaricare questa pagina quando vuoi per rivederla. Non condividerla.</p></div>
${rigaAssistenza(assistenza)}
<script nonce="${nonce}">
(function(){
var area=document.getElementById('chiave'),tasto=document.getElementById('copia');
area.addEventListener('focus',function(){area.select()});
tasto.addEventListener('click',function(){
area.focus();area.select();
var fatto=function(){tasto.textContent='Copiata'};
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(area.value).then(fatto,function(){try{document.execCommand('copy')&&fatto()}catch(e){}})}
else{try{document.execCommand('copy')&&fatto()}catch(e){}}
});
})();
</script>`
  return documento('La tua chiave di licenza - Mech Simulator', corpo)
}

export function paginaMessaggio(titolo: string, paragrafi: readonly string[], assistenza: string | null): string {
  const corpo = `<h1>${proteggi(titolo)}</h1>\n${paragrafi.map((p) => `<p>${proteggi(p)}</p>`).join('\n')}\n${rigaAssistenza(assistenza)}`
  return documento(`${titolo} - Mech Simulator`, corpo)
}

export const paginaIniziale = (): string => paginaMessaggio('Servizio licenze di Mech Simulator', ['Questo indirizzo consegna le chiavi di licenza dopo un acquisto. Qui non c\'è nient\'altro da vedere.'], null)

/** Testo semplice dell'email con la copia della chiave. */
export function testoEmail(chiave: string, scarica: string | null, assistenza: string | null): string {
  const righe = [
    'Grazie per aver acquistato Mech Simulator.',
    '',
    'Questa è la tua chiave di licenza:',
    '',
    chiave,
    '',
    'Per attivarla:',
    ...passaggiAttivazione.map((p, i) => `${i + 1}. ${p}`),
    '',
    "L'attivazione funziona anche senza collegamento a internet. Conserva questa email: la chiave ti serve se reinstalli il simulatore o cambi computer. Non condividerla.",
  ]
  if (scarica) righe.push('', `Scarica il simulatore: ${scarica}`)
  if (assistenza) righe.push('', `Per qualsiasi problema scrivi a ${assistenza}.`)
  return righe.join('\n')
}
