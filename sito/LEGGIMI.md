# Sito di Mech Simulator

Sito di vendita statico: una pagina di presentazione (`index.html`) e quattro pagine legali in **bozza** (`termini.html`, `licenza-eula.html`, `privacy.html`, `rimborsi.html`). Solo HTML, CSS e due piccoli script: nessuna compilazione, nessun font o file esterno, nessun cookie né tracciamento. Si apre anche da un doppio clic su `index.html`.

## Cosa si compila

### 1. `config.js` (le quattro impostazioni)

| Costante | Cosa mettere | Finché è vuota |
| --- | --- | --- |
| `LINK_ACQUISTO` | Il link di pagamento Stripe (Payment Link), che deve cominciare con `https://` | «Acquista» resta spento e dice «in arrivo» |
| `LINK_DOWNLOAD` | La pagina di download, per esempio `https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest` | «Prova gratis» e «Vai al download» restano spenti |
| `EMAIL_ASSISTENZA` | L'indirizzo per assistenza, rimborsi e privacy | Compare «indirizzo in arrivo» |
| `PREZZO` | Il prezzo IVA inclusa, per esempio `39 €` | Compare «Prezzo in arrivo» |

Un valore che non è valido (un indirizzo senza `https://`, un'email senza `@`) viene ignorato, e il pulsante resta spento.

### 2. I segnaposto «DA COMPILARE» nelle pagine

Si cercano con `DA COMPILARE`: nel piè di pagina di ogni pagina (dati del venditore) e nelle bozze (tempi di risposta e di rimborso, fornitori, foro competente, date, conservazione dei dati). Sono evidenziati in giallo. Ogni punto da decidere nelle bozze ha anche una nota «Da confermare».

```bash
grep -rn "DA COMPILARE" sito/
```

## Come pubblicarlo

### GitHub Pages dal repository pubblico delle Release

1. Nel repository `gabrieleforestieri0912-lab/mech-simulator-releases` copia **il contenuto** della cartella `sito/` (non la cartella stessa, e non questo `LEGGIMI.md`) nella cartella `docs/` oppure nella radice.
2. Su GitHub: *Settings → Pages → Build and deployment → Deploy from a branch*, scegli il ramo `main` e la cartella `/docs` (o `/ (root)`).
3. Dopo un minuto il sito è su `https://gabrieleforestieri0912-lab.github.io/mech-simulator-releases/`. I collegamenti sono relativi, quindi funziona anche sotto un sotto-percorso.
4. Per usare un dominio tuo: *Settings → Pages → Custom domain*, e spunta *Enforce HTTPS*.

### Cloudflare Pages

*Workers e Pages → Pages → Collega a Git* (o *Carica gli asset*), senza comando di build, con cartella di output `sito`. Anche qui puoi aggiungere un dominio.

Attenzione: se il repository pubblico contiene anche i file `docs/` di un altro uso, tieni il sito in una cartella dedicata, per non mischiare.

## Prima di pubblicare

- [ ] Dati del venditore compilati (ragione sociale o nome, indirizzo, partita IVA, email) nel piè di pagina di tutte le pagine e nei punti «DA COMPILARE».
- [ ] `config.js` compilato: `LINK_ACQUISTO`, `LINK_DOWNLOAD`, `EMAIL_ASSISTENZA`, `PREZZO`.
- [ ] Stripe: Payment Link con il prezzo uguale a `PREZZO`; **impostazioni fiscali** (Stripe Tax o IVA inclusa nel prezzo, paesi di vendita, raccolta dei dati di fatturazione e della partita IVA per le aziende).
- [ ] Stripe: la casella di **consenso all'esecuzione immediata** con perdita del diritto di recesso, mostrata nella pagina di pagamento prima del pulsante (testo uguale alla clausola di `termini.html`, punto 6). Se la lasci fuori, il testo sul recesso va cambiato.
- [ ] Come arriva la chiave dopo il pagamento (pagina di conferma, e se anche email): il testo del sito dice «subito dopo il pagamento, nella pagina di conferma». Allinea sito, `privacy.html` (punto 4) e la realtà.
- [ ] **Prova di acquisto in modalità test di Stripe** (carta di prova `4242 4242 4242 4242`): si paga, compare la chiave, la chiave si incolla nel simulatore e lo sblocca, il rimborso di prova funziona.
- [ ] Revisione delle bozze legali da parte di un professionista (avvocato o consulente). Tutti i punti «Da confermare» risolti.
- [ ] Decisioni del titolare riportate in modo coerente nelle pagine: uso personale o aziendale e numero di dispositivi (condizioni e licenza), aggiornamenti, rimborso entro 14 giorni, foro competente.
- [ ] Licenze di modelli 3D e suoni verificate per l'uso commerciale, e le attribuzioni pubblicate dove dice `licenza-eula.html`, punto 6.
- [ ] Tolti i banner «BOZZA: da far rivedere a un professionista prima della pubblicazione» (riga `<p class="bozza" ...>` in ognuna delle quattro pagine legali) e le note «Da confermare» (`<p class="nota-titolare">`).
- [ ] I file del download esistono nella Release (`Mech-Simulator-Setup.exe`, `Mech-Simulator-Portable.exe`, i due `.dmg`, `Mech-Simulator.AppImage`) e `LINK_DOWNLOAD` porta lì.
- [ ] Aperto il sito dal telefono e dal computer, e provati i collegamenti.

## Cosa il sito dice e da dove viene

Le funzioni, i requisiti e le misure di prestazione vengono da `README.md`, `docs/manuale-operativo.md` e `docs/rendering-e-prestazioni.md`; la licenza da `docs/sviluppo.md` (§ 8) e `docs/dati-e-catalogo.md`; la privacy dal codice (`electron/updates.ts`, `src/store/useRoomStore.ts`) e da `docs/troubleshooting.md`. Se le funzioni o i numeri cambiano nel programma, aggiorna anche il sito. Le tre immagini in `img/` sono schermate vere del programma; per sostituirle, tienile sotto i 250 KB.

Il sito dice, in modo onesto e verificabile nel codice, che **la chiave non è legata a un computer** e che **gli installatori non sono ancora firmati**. Se firmerai gli installatori, aggiorna la sezione «Requisiti» e la domanda relativa nelle FAQ.
