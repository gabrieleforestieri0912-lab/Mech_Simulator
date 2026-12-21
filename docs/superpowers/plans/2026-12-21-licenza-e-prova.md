# Verifica del prodotto, licenza e prova — Piano di realizzazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un elenco ordinato di cosa manca e cosa è lento o impreciso, e il simulatore che dopo 7 giorni di prova chiede una chiave di licenza firmata, valida offline.

**Architecture:** La logica del tempo e dello stato della licenza è pura (`src/lib/licenza.ts`) e provata con test Node. Firma e verifica della chiave (Ed25519, `node:crypto`) e il file di stato stanno nel processo principale di Electron (`electron/licenza.ts`), che la finestra interroga con due messaggi (`licenza:stato`, `licenza:attiva`). Nel browser di sviluppo, dove `window.aegis` non esiste, il controllo non c'è.

**Tech Stack:** TypeScript, Electron (processo principale + preload), `node:crypto`, zustand, React, i test Node del progetto (`npm test`, esbuild).

**Spec:** `docs/superpowers/specs/2026-12-21-monetizzazione-design.md`

**Fuori da questo piano**, ognuno col suo piano dopo: la correzione dei punti dell'elenco (dipende dall'esito del compito 1), l'account e l'abbonamento per le stanze online, la pagina di acquisto e l'emissione automatica delle chiavi (serve il servizio di pagamento del proprietario), il repository privato e lo spostamento degli aggiornamenti. Il controllo online dei 30 giorni è pronto qui ma spento finché non c'è il server (`CONTROLLO_ONLINE_ATTIVO = false`).

## Global Constraints

- Prova: 7 giorni dal primo avvio, simulatore completo.
- Chiave attivata una volta; con il controllo online attivo vale 30 giorni senza rete.
- Nessun login per giocare da soli.
- Firma con chiave pubblica incorporata nel programma; la chiave privata non entra mai nel repository.
- Niente sistemi anti-pirateria invasivi; chi ha pagato non deve restare bloccato (server assente = mai bloccato).
- Niente vantaggi di gioco legati al pagamento.
- Testi in italiano, e mai «gioco» per il programma: è un simulatore.
- Ogni azione verso l'esterno (repository privato, licenza del repository, Release, conti di pagamento) solo dopo conferma esplicita: questo piano non ne fa nessuna.

## Review Focus

- L'orologio del computer portato indietro per allungare la prova: il tempo non torna mai indietro (si usa il più recente fra ora e ultimo avvio visto).
- Una chiave incollata con spazi, a capo, maiuscole/minuscole mescolate o caratteri invisibili: deve funzionare.
- Un file di licenza cancellato o corrotto: non deve far crashare l'avvio; la prova riparte da oggi (limite noto e accettato, vedi non-obiettivi del progetto) e una chiave già attivata va reinserita.
- Una chiave con il contenuto cambiato, o firmata da un'altra coppia di chiavi: rifiutata con un messaggio chiaro, senza lasciare il programma in uno stato a metà.
- I confini esatti: il giorno 7 della prova e il giorno 30 senza rete; e un server di controllo irraggiungibile che non blocca chi ha una chiave valida.

---

### Task 1: Verifica del prodotto

**Files:**
- Create: `docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md`

**Interfaces:**
- Produces: l'elenco che decide il piano successivo: ogni voce ha titolo, che cosa succede oggi, perché conta per chi lo compra, impatto (alto/medio/basso), costo (giorni), rischio.

- [ ] **Step 1: Misurare**

Eseguire e annotare nell'elenco: `npm test` (esito e durata); `npm run build` (dimensione del file JavaScript in `out/renderer/assets`); le prestazioni dell'hangar e di un poligono con `__hangar.measure` in Edge senza finestra, come descritto in `docs/rendering-e-prestazioni.md` (fps, millisecondi della scheda video e della CPU, chiamate di disegno, triangoli) con una sola riga per scheda video usata.

- [ ] **Step 2: Cercare le funzioni mancanti**

Leggere `README.md` (elenco delle funzioni), `docs/manuale-operativo.md`, `docs/troubleshooting.md`, i `TODO` e `FIXME` del codice (`grep -rn "TODO\|FIXME" src electron server/src`) e le sezioni «non ancora» o «limiti» dei documenti. Aggiungere le lacune che un giocatore incontra nei primi trenta minuti (tutorial, avviso di salvataggio, impostazioni video e audio, accessibilità, lingue).

- [ ] **Step 3: Cercare i punti deboli della simulazione**

Rileggere `src/sim/` (andatura, sospensioni, massa, balistica), `src/lib/economy.ts`, `src/field/` (danni, ostili, missioni) e i test in `tests/`. Annotare dove i valori sono scelti a occhio, dove un caso limite non è provato, dove un calcolo gira ogni fotogramma senza serbatoio.

- [ ] **Step 4: Ordinare e scrivere**

Scrivere il documento con le voci in ordine di importanza (impatto diviso costo), le dieci prime con una riga di come correggerle. Nessuna voce senza una misura o un riferimento a un file.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md
git commit -m "Verifica del prodotto: funzioni mancanti e punti deboli della simulazione"
```

### Task 2: Stato della licenza e prova (logica pura)

**Files:**
- Create: `src/lib/licenza.ts`
- Create: `tests/licenza.test.ts`
- Modify: `package.json` (aggiungere `tests/licenza.test.ts` all'elenco dello script `test` e il suo esegui-dopo-build, nello stesso modo degli altri)

**Interfaces:**
- Produces:
  - `GIORNI_PROVA = 7`, `GIORNI_SENZA_RETE = 30`, `CONTROLLO_ONLINE_ATTIVO = false`, `PAGINA_ACQUISTO = ''`
  - `interface DatiChiave { v: 1; id: string; rilasciata: number; email?: string }` (`rilasciata` in millisecondi)
  - `interface InputLicenza { ora: number; ultimoVisto: number; primoAvvio: number | null; chiave: DatiChiave | null; ultimoControllo: number | null; revocata: boolean; controlloAttivo: boolean }`
  - `type StatoLicenza = { tipo: 'prova'; giorniRimasti: number } | { tipo: 'scaduta' } | { tipo: 'attiva' } | { tipo: 'da-verificare' } | { tipo: 'revocata' }`
  - `function valutaLicenza(input: InputLicenza): StatoLicenza`
  - `function normalizzaChiave(testo: string): string`
  - `function bloccato(stato: StatoLicenza): boolean` (vero per `scaduta`, `da-verificare`, `revocata`)

- [ ] **Step 1: Scrivere i test** in `tests/licenza.test.ts` (stesso stile degli altri: `console.log('ok  …')`), con `GIORNO = 86_400_000`:
  - senza chiave e `primoAvvio` nullo: `valutaLicenza` dà `{ tipo: 'prova', giorniRimasti: 7 }`
  - senza chiave, 3 giorni dopo il primo avvio: `giorniRimasti` 4; a 6,5 giorni: 1; a esattamente 7 giorni: `scaduta`
  - orologio indietro: `ora` minore di `ultimoVisto` non allunga la prova (usa il più recente dei due)
  - con chiave e controllo spento: `attiva` anche dopo 400 giorni
  - con chiave e controllo acceso: `attiva` a 30 giorni dall'ultimo controllo (confine incluso), `da-verificare` a 30 giorni e 1 millisecondo; con `revocata` vero: `revocata`
  - `normalizzaChiave(' MECH-aB_c.dE-f \n\u200b')` è uguale a `MECH-aB_c.dE-f`: toglie spazi, a capo e caratteri invisibili, non tocca le lettere (le chiavi distinguono maiuscole e minuscole)
  - `bloccato` vero per `scaduta`, `da-verificare`, `revocata`; falso per `prova`, `attiva`

- [ ] **Step 2: Eseguire** `npm test` e vedere i nuovi test fallire (modulo mancante).

- [ ] **Step 3: Implementare** le funzioni sopra in `src/lib/licenza.ts`, senza importare nulla da Electron né da `node:`. `giorniRimasti` si arrotonda per eccesso.

- [ ] **Step 4: Eseguire** `npm test`: tutti verdi.

- [ ] **Step 5: Commit** `git add src/lib/licenza.ts tests/licenza.test.ts package.json && git commit -m "Licenza: stato, prova di 7 giorni e controllo dei 30 giorni"`

### Task 3: Chiavi firmate e strumento per emetterle

**Files:**
- Create: `electron/licenza.ts` (solo la parte di firma, in questo compito)
- Create: `tools/licenze/emetti.mjs`
- Create: `electron/chiavePubblica.ts`
- Modify: `.gitignore` (aggiungere `.licenze-segrete/`)
- Modify: `tests/licenza.test.ts`

**Interfaces:**
- Consumes: `DatiChiave`, `normalizzaChiave` dal Task 2.
- Produces:
  - `function firmaChiave(dati: DatiChiave, chiavePrivataPem: string): string` → testo `MECH-<base64url dei dati JSON>.<base64url della firma>`
  - `function verificaChiave(testo: string, chiavePubblicaPem: string): { ok: true; dati: DatiChiave } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }`
  - `export const CHIAVE_PUBBLICA_PEM: string` in `electron/chiavePubblica.ts` (valore vero scritto da `emetti.mjs --genera`)

- [ ] **Step 1: Scrivere i test** (con una coppia Ed25519 generata nel test da `generateKeyPairSync('ed25519')`, mai chiavi nel repository):
  - `verificaChiave(firmaChiave(dati, privata), pubblica)` restituisce `{ ok: true, dati }` con gli stessi dati
  - la stessa chiave con un carattere cambiato nei dati: `{ ok: false, motivo: 'firma' }`
  - firmata da un'altra coppia: `motivo: 'firma'`
  - testo senza `MECH-` o senza punto: `motivo: 'formato'`
  - dati con `v: 2`: `motivo: 'versione'`
  - la chiave incollata con a capo e spazi in mezzo, passata per `normalizzaChiave`, si verifica

- [ ] **Step 2: Eseguire** `npm test`: falliscono.

- [ ] **Step 3: Implementare** `firmaChiave` e `verificaChiave` con `sign(null, …)` e `verify(null, …)` di `node:crypto` (Ed25519), codifica `base64url`. `verificaChiave` non lancia mai: ogni errore diventa un `motivo`.

- [ ] **Step 4: Scrivere `tools/licenze/emetti.mjs`**: `node tools/licenze/emetti.mjs --genera` crea `.licenze-segrete/privata.pem` e scrive `electron/chiavePubblica.ts` con la pubblica; `node tools/licenze/emetti.mjs --id <id> [--email <email>]` stampa una chiave firmata con `.licenze-segrete/privata.pem`. Usa `firmaChiave` (importandola dal sorgente compilato con esbuild al volo, come fa `npm run compagni`). Rifiuta di sovrascrivere una privata esistente senza `--forza`.

- [ ] **Step 5: Eseguire** `npm test` (verde) e provare lo strumento: `node tools/licenze/emetti.mjs --genera` poi `--id prova-1`; la chiave stampata si verifica con un piccolo test a mano. **Non fare commit di `.licenze-segrete/`.**

- [ ] **Step 6: Commit** `git add electron/licenza.ts electron/chiavePubblica.ts tools/licenze/emetti.mjs .gitignore tests/licenza.test.ts && git commit -m "Licenza: chiavi firmate con Ed25519 e strumento per emetterle"`

### Task 4: File di stato e attivazione

**Files:**
- Modify: `electron/licenza.ts`
- Modify: `tests/licenza.test.ts`

**Interfaces:**
- Consumes: `valutaLicenza`, `normalizzaChiave`, `StatoLicenza`, `verificaChiave`, `CHIAVE_PUBBLICA_PEM`.
- Produces:
  - `interface FileLicenza { primoAvvio: number | null; ultimoVisto: number; chiave: string | null; ultimoControllo: number | null; revocata: boolean }`
  - `async function leggiFile(cartella: string): Promise<FileLicenza>` (mancante o corrotto: valori iniziali, senza lanciare)
  - `async function scriviFile(cartella: string, file: FileLicenza): Promise<void>` (scrive su un file temporaneo e lo rinomina)
  - `async function statoCorrente(cartella: string, ora: number, pubblica?: string): Promise<StatoLicenza>` (aggiorna `primoAvvio` al primo avvio e `ultimoVisto` a `max(ora, ultimoVisto)`)
  - `async function attivaChiave(cartella: string, testo: string, ora: number, pubblica?: string): Promise<{ ok: true; stato: StatoLicenza } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }>` (la chiave rifiutata non cambia nulla nel file)

- [ ] **Step 1: Scrivere i test** con una cartella temporanea (`mkdtemp`) e la coppia di chiavi del Task 3:
  - primo `statoCorrente`: `prova` con 7 giorni, e il file ora ha `primoAvvio`
  - dopo 8 giorni: `scaduta`; `attivaChiave` con una chiave valida: `attiva`, e un secondo `statoCorrente` resta `attiva`
  - `attivaChiave` con una chiave alterata: `{ ok: false }` e il file non cambia byte per byte
  - file corrotto (testo non JSON): `statoCorrente` non lancia e dà `prova` con 7 giorni
  - orologio indietro di 3 giorni dopo 5 di prova: i giorni rimasti restano 2, non 5

- [ ] **Step 2: Eseguire** `npm test`: falliscono.

- [ ] **Step 3: Implementare** le quattro funzioni. Il file si chiama `licenza.json` nella cartella indicata.

- [ ] **Step 4: Eseguire** `npm test`: verde.

- [ ] **Step 5: Commit** `git add electron/licenza.ts tests/licenza.test.ts && git commit -m "Licenza: file di stato e attivazione della chiave"`

### Task 5: Collegamento al programma e schermata

**Files:**
- Modify: `electron/main.ts` (due messaggi: `licenza:stato`, `licenza:attiva`, con la cartella `app.getPath('userData')`)
- Modify: `electron/preload.ts` (oggetto `licenza` con `stato()` e `attiva(testo)`)
- Modify: `src/vite-env.d.ts` (tipo `licenza` in `AegisHostInfo`)
- Create: `src/store/useLicenzaStore.ts`
- Create: `src/components/ui/LicenzaScreen.tsx`
- Modify: `src/App.tsx` (mostrare `LicenzaScreen` sopra tutto quando il simulatore è avviato e lo stato è bloccante)
- Modify: `src/components/ui/OptionsPanel.tsx` (riga «Licenza»: stato, giorni rimasti, campo per la chiave)
- Modify: `tests/licenza.test.ts`

**Interfaces:**
- Consumes: `StatoLicenza`, `bloccato`, `PAGINA_ACQUISTO` dal Task 2; `statoCorrente`, `attivaChiave` dal Task 4.
- Produces: `window.aegis.licenza.stato(): Promise<StatoLicenza>` e `attiva(testo: string): Promise<{ ok: true; stato: StatoLicenza } | { ok: false; motivo: 'formato' | 'firma' | 'versione' }>`; `useLicenzaStore` con `stato: StatoLicenza | null`, `carica(): Promise<void>`, `attiva(testo: string): Promise<string | null>` (`null` se riuscita, altrimenti il messaggio in italiano per il campo).

- [ ] **Step 1: Scrivere il test del negozio** in `tests/licenza.test.ts`, con un `window.aegis.licenza` finto: `carica()` mette `stato`; `attiva` con una risposta `{ ok: false, motivo: 'firma' }` restituisce un messaggio che contiene «chiave» e non cambia `stato`; con `{ ok: true, stato: { tipo: 'attiva' } }` restituisce `null` e `stato` diventa `attiva`. Senza `window.aegis` (anteprima nel browser) `carica()` lascia `stato` nullo e `bloccato` non scatta.

- [ ] **Step 2: Eseguire** `npm test`: fallisce.

- [ ] **Step 3: Implementare** il negozio e i messaggi in `main.ts` / `preload.ts` / `vite-env.d.ts`. La schermata è un pannello sopra la copertina (stile degli altri pannelli, classi esistenti `panel`, `btn`): titolo «La prova è finita» o «Serve la licenza», i giorni rimasti quando c'è ancora la prova, un campo di testo per incollare la chiave con il pulsante «Attiva», l'errore sotto il campo, e il pulsante «Acquista» solo se `PAGINA_ACQUISTO` non è vuota. In `prova` la schermata non compare: i giorni rimasti si leggono nelle Opzioni.

- [ ] **Step 4: Eseguire** `npm run typecheck` e `npm test`: verdi.

- [ ] **Step 5: Provare a mano** con una cartella dati di prova (`npx electron-vite dev -- --user-data-dir=<cartella vuota>`): all'avvio la prova è di 7 giorni; fermare il programma, mettere in `licenza.json` un `primoAvvio` di otto giorni fa, riavviare: compare la schermata; incollare una chiave emessa dallo strumento del Task 3 (con `electron/chiavePubblica.ts` generata dallo stesso `--genera`): la schermata sparisce e le Opzioni dicono «Licenza attiva».

- [ ] **Step 6: Commit** `git add electron src tests && git commit -m "Licenza: schermata, Opzioni e collegamento al programma"`

### Task 6: Documenti

**Files:**
- Modify: `CHANGELOG.md` (sezione `[Non pubblicato]`, voce «Aggiunto»)
- Modify: `docs/sviluppo.md` (come si emettono le chiavi e dove sta la privata)
- Modify: `docs/dati-e-catalogo.md` (sezione Salvataggi: il file `licenza.json`)

- [ ] **Step 1: Scrivere** le tre voci: cosa fa la prova e la chiave, i valori (7 e 30 giorni), che il controllo online è spento e perché, come emettere una chiave (`node tools/licenze/emetti.mjs --id …`) e che `.licenze-segrete/` non va mai nel repository né perso (senza la privata non si emettono più chiavi valide per quella pubblica).
- [ ] **Step 2: Eseguire** `npm test` e `npm run typecheck`.
- [ ] **Step 3: Commit** `git add CHANGELOG.md docs && git commit -m "Licenza: documenti"`
