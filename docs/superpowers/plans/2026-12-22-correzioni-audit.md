# Correzioni dell'audit (prima ondata) — Piano di realizzazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chiudere le voci dell'audit che rendono il simulatore pronto per chi lo compra: dati salvati completi, salto dei quadrupedi credibile, ogni coppia telaio e gambe provata, errori spiegati invece dello schermo nero, impostazioni video e audio, primo avvio guidato, curva economica misurata, testi pubblici che dicono il vero.

**Architecture:** Si lavora sul codice esistente, voce per voce, con la prova Node del progetto (`npm test`, esbuild) come rete. Nessuna nuova dipendenza. Le modifiche dell'interfaccia usano i componenti e gli store zustand già presenti; il processo principale di Electron (`electron/main.ts`) riceve solo il registro degli errori e la ripresa dopo un crash del renderer.

**Tech Stack:** TypeScript, React 18, React Three Fiber, Rapier, zustand, Electron, test Node (`npm test`).

**Spec:** `docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md` (voci 1, 2, 3, 5, 6, 9, 11, 12; le altre voci sono fuori da questo piano).

**Fuori da questo piano:** firma degli installatori (4: certificati da acquistare, azione del proprietario), aggiornamenti dal repository privato (7), modelli con licenza da verificare (8: ricerca di autori e licenze, poi sostituzioni), pacchetto da 49 MB (10), prestazioni sulla GPU integrata (13), proiettili con stato di React (14), massa e inerzia in missione (15), gravità in unità da 3,3 m (16), traduzioni (17), accessibilità (18), ostili con sospensioni (19), contenuto (20).

## Global Constraints

- Testi in italiano; il programma è un simulatore, mai «gioco» (nei testi e nei commenti nuovi).
- Nessuna azione verso l'esterno: niente tag, Release, push (il push finale lo fa il controllore dopo conferma), né acquisti.
- Le 193 prove esistenti restano verdi; `npm run typecheck` pulito. Una prova cambiata di proposito va nominata nel report.
- Nessun vantaggio legato al pagamento; la licenza (`src/lib/licenza.ts`, `electron/licenza.ts`, `tools/licenze/`) non si tocca.
- Le misure e i numeri nei documenti vengono da misure fatte nel compito, non da stime.
- Il comportamento della guida in missione (`direct`, voce 15 dell'audit) non cambia.

## Review Focus

- Un salvataggio vecchio, senza `crew` o senza i nuovi campi delle impostazioni: si carica con i valori di default, senza errori.
- Un errore dentro un componente 3D: non deve lasciare lo schermo nero; il rapporto copiato non contiene dati personali (solo versione, pagina, messaggio e traccia).
- Un salto dei quadrupedi ridotto non deve rendere impossibile superare gli ostacoli delle missioni.
- Le nuove impostazioni (volumi, FOV, ombre, asse verticale) hanno valori limite validi anche se il file salvato contiene numeri fuori scala.
- Il percorso guidato è saltabile in qualsiasi momento, non riparte dopo il completamento o il salto, e non copre i controlli veri.

---

### Task 1: L'equipaggio entra nella firma del salvataggio (voce 3)

**Files:**
- Modify: `src/lib/saves.ts` (`saveLive`, `backup`)
- Test: `tests/azienda.test.ts`

**Interfaces:**
- Consumes: `snapshot` e lo stato `crew` già letti da `src/lib/saves.ts`.
- Produces: nulla di nuovo; il comportamento cambia: un cambio dei soli piloti, potenziamenti o droni riscrive la copia su disco.

- [ ] **Step 1: scrivi la prova che fallisce** in `tests/azienda.test.ts`: con la finta cartella dei salvataggi che il file già usa per le prove di `saves`, cambia solo `crew` (un pilota in più o un potenziamento) e verifica che `saveLive` riscriva la copia, mentre due chiamate identiche non riscrivono; la stessa cosa per `backup`.
- [ ] **Step 2: esegui** `npm test` e verifica che la prova nuova fallisca.
- [ ] **Step 3: includi `crew`** nella firma con cui `saveLive` decide se riscrivere (oggi `hangar + company + builds`) e nel confronto di `backup` (oggi solo `company` e `hangar`), nello stesso modo in cui lo stato è già serializzato.
- [ ] **Step 4: esegui** `npm test`: tutto verde.
- [ ] **Step 5: commit** («Salvataggio: l'equipaggio entra nella firma della copia su disco»).

### Task 2: Salto dei quadrupedi credibile (voce 2)

**Files:**
- Modify: `src/sim/suspensionSolver.ts` (spinta del salto, riga con `JUMP_SPEED * Math.sqrt(rig.scale)` o la causa che si trova), eventualmente `src/sim/suspension.ts`
- Test: `tests/marcia.test.ts` (prova del salto, `run.jump`)
- Modify: `docs/fisica.md` (una frase sul salto, se descrive la taratura)

**Interfaces:**
- Produces: un tetto al salto: per ogni mech provato in `tests/marcia.test.ts`, `jump / altezza del modello` sta fra 0,6 (il minimo già controllato) e 2,2.

- [ ] **Step 1: misura.** Esegui la prova di marcia, stampa per ogni mech il salto in altezze del modello (oggi 1,55–1,85 per i bipedi, 6,02 ARACNIDE, 9,55 COLOSSO) e trova per misura quale termine spinge i quadrupedi (massa, molle dei quattro appoggi, energia all'atterraggio, scala del rig). Scrivi nel report la causa trovata, con i numeri prima e dopo.
- [ ] **Step 2: scrivi la prova che fallisce:** `jump / altezza ≤ 2,2` per ogni mech, oltre al minimo 0,6 già presente; fallisce per ARACNIDE e COLOSSO.
- [ ] **Step 3: correggi** la causa trovata con la modifica minima, senza cambiare il salto dei bipedi oltre il 5%.
- [ ] **Step 4: esegui** `npm test`: marcia, urti e rialzo restano verdi; se una soglia di un'altra prova si sposta per questa modifica, nominala nel report.
- [ ] **Step 5: commit** («Salto: i quadrupedi non superano 2,2 altezze del modello»).

### Task 3: Ogni coppia di telaio e gambe è provata (voce 6)

**Files:**
- Modify: `tests/marcia.test.ts` (oggi prova le coppie dello stesso modello e una su quattro delle altre; salta il PALADIN su gambe diverse)
- Modify: `src/data/partsCatalog.ts` o la regola di montaggio dell'arsenale, solo se serve vietare coppie che non reggono
- Modify: `src/components/ui/` (avviso nel montaggio), solo se si sceglie l'avviso

**Interfaces:**
- Produces: per ogni coppia telaio × gambe consentita dall'arsenale, una prova che sta in piedi da ferma per almeno 2 s simulati e non si ribalta; per ogni coppia che non regge, o il divieto di montaggio o un avviso critico prima del montaggio.

- [ ] **Step 1: elenca** tutte le coppie (telai × gambe) che l'arsenale permette di montare; scrivi nel report quante sono e quanto durerebbe la prova completa.
- [ ] **Step 2: scrivi la prova** che le percorre tutte (se supera 40 s sul computer di sviluppo, dividi in due file di prova e tienile entrambe nella catena di `npm test`); individua le coppie che cadono.
- [ ] **Step 3: per ogni coppia che cade** applica la regola più semplice: divieto di montaggio con motivo scritto (preferito), oppure avviso critico già previsto dal sistema degli avvisi; la prova controlla che quelle coppie siano vietate o avvisate, e che tutte le altre reggano.
- [ ] **Step 4: esegui** `npm test`: tutto verde, con la durata complessiva nel report.
- [ ] **Step 5: commit** («Marcia: provate tutte le coppie di telaio e gambe»).

### Task 4: Errori spiegati invece dello schermo nero (voce 5)

**Files:**
- Create: `src/components/ui/ErrorBoundary.tsx`, `src/lib/errorReport.ts` (testo del rapporto, puro)
- Modify: `src/main.tsx` o il punto d'ingresso del renderer (avvolge l'app; ascolta `window.onerror` e `unhandledrejection`), il componente `Canvas` principale (ascolto di `webglcontextlost` e `webglcontextrestored`), `electron/main.ts` (`render-process-gone`, registro su file), `electron/preload.ts` e `src/vite-env.d.ts` (un solo messaggio verso il processo principale per scrivere nel registro)
- Test: `tests/errori.test.ts` (nuovo, nella catena di `npm test`)

**Interfaces:**
- Produces: `buildErrorReport(input: { versione: string; messaggio: string; traccia?: string; pagina?: string }): string` in `src/lib/errorReport.ts` (testo italiano su più righe, senza percorsi personali: sostituisce il nome utente nei percorsi con `~`, taglia la traccia a 4.000 caratteri).
- Produces: nel processo principale, il registro `errori.log` nella cartella dati dell'app, con tetto di 512 KB (oltre, si riparte da un file nuovo tenendo l'ultimo) e una riga per evento con data ISO.

- [ ] **Step 1: scrivi la prova** per `buildErrorReport`: contiene versione e messaggio; un percorso `C:\Users\Mario\...` diventa `~\...`; la traccia lunga è tagliata; l'ingresso vuoto non lancia.
- [ ] **Step 2: implementa** `buildErrorReport` e verifica la prova.
- [ ] **Step 3: `ErrorBoundary`:** mostra «Qualcosa è andato storto» con il messaggio, «Riprova» (riesegue il rendering dell'app), «Copia il rapporto» (appunti, con `buildErrorReport`), e non tocca i salvataggi; avvolgilo attorno all'app. `window.onerror` e `unhandledrejection` scrivono nel registro (tramite il messaggio verso il processo principale, se `window.aegis` esiste) e mostrano un avviso non bloccante (toast) una volta ogni 10 s al massimo.
- [ ] **Step 4: WebGL.** Su `webglcontextlost` annulla l'evento predefinito (così il browser può ripristinare) e mostra una banda «La grafica si è interrotta, ripristino in corso…»; su `webglcontextrestored` la toglie. Se non torna entro 8 s, mostra «Riavvia il simulatore» con il pulsante di ricarica.
- [ ] **Step 5: processo principale:** su `render-process-gone` scrivi nel registro il motivo e ricarica la finestra una volta (al secondo crash entro 60 s mostra la finestra con la pagina di errore invece di ricaricare in ciclo); aggiungi il messaggio `errori:scrivi` (solo stringhe, massimo 4.000 caratteri) e mostra in Opzioni, nella scheda già esistente di assistenza o la più vicina, il percorso del registro e «Apri la cartella» solo se esiste già un meccanismo simile; altrimenti basta scrivere il percorso nella documentazione.
- [ ] **Step 6: verifica** con Edge senza finestra e il finto `window.aegis` (come per la schermata della licenza): fai lanciare un errore da un componente di prova e confronta che compaia la schermata dell'errore e che «Riprova» riporti l'app; documenta come hai simulato `webglcontextlost` (`WEBGL_lose_context`).
- [ ] **Step 7: `docs/troubleshooting.md`:** una sezione con il percorso del registro e come mandare il rapporto. Esegui `npm test` e `npm run typecheck`; commit («Errori: schermata di spiegazione, registro e ripresa dopo il crash»).

### Task 5: Curva economica misurata (voce 11)

**Files:**
- Create: `tools/economia/carriera.mjs` (simula una carriera con le regole vere e stampa giorni e missioni per traguardo), `tests/economia.test.ts`
- Modify: `src/lib/economy.ts` (costanti), `docs/dati-e-catalogo.md` (tabella dei traguardi)

**Interfaces:**
- Produces: un obiettivo scritto nel codice come costante: `OBIETTIVO_ORE_LIVELLO_3 = 2` (ore di uso per arrivare al livello 3), `OBIETTIVO_ORE_TITAN = 12` (ore per la licenza Titan), con la prova che la carriera simulata li rispetta con una tolleranza del 25%.

- [ ] **Step 1: misura.** Scrivi lo script (usa `useCompanyStore` in Node come le prove di `tests/azienda.test.ts`): un giocatore ipotetico fa una missione dopo l'altra al livello più alto che si può permettere, compra solo quel che serve per il livello successivo; stampa per ogni traguardo (livello 2, 3, 4, licenza Titan) missioni, giorni di gioco e ore stimate (usa la durata media di una missione dal codice delle missioni). Riporta la tabella nel report.
- [ ] **Step 2: scrivi la prova** che fallisce se i traguardi escono dalle tolleranze degli obiettivi.
- [ ] **Step 3: taratura.** Se i numeri sono già dentro le tolleranze, non cambiare nulla e scrivilo; altrimenti correggi le costanti di `src/lib/economy.ts` con il minimo spostamento (non cambiare `START_CREDITS` oltre il 25%) e spiega ogni modifica nel report.
- [ ] **Step 4:** aggiungi a `docs/dati-e-catalogo.md` la tabella dei traguardi misurati. Esegui `npm test`; commit («Economia: curva misurata e obiettivi fissati in una prova»).

### Task 6: Impostazioni video, audio e comandi (voce 9)

**Files:**
- Modify: `src/store/useSettingsStore.ts`, `src/store/useAudioStore.ts`, `src/components/ui/OptionsPanel.tsx`, `src/components/3d/field/FieldCamera.tsx` (`COCKPIT_FOV` e asse verticale), il punto in cui si accendono le ombre della scena, `electron/main.ts` e `electron/preload.ts` (schermo intero), `src/App.tsx` (tasto `F11`)
- Test: `tests/impostazioni.test.ts` (nuovo, nella catena di `npm test`)

**Interfaces:**
- Produces: nello store, `fov: number` (da 60 a 110, default il valore attuale di `COCKPIT_FOV`), `shadows: boolean` (default `true`), `invertY: boolean` (default `false`), `volumes: { effects: number; ambient: number; alarms: number }` (ciascuno da 0 a 1, default uguali al volume attuale), con una funzione pura `clampSettings(raw: unknown)` che porta qualunque valore letto dal file nei limiti e usa i default per i campi mancanti.
- Produces: un messaggio `finestra:schermo-intero` (alterna) dal renderer al processo principale; `F11` lo invia.

- [ ] **Step 1: scrivi le prove** per `clampSettings`: valori fuori scala vengono portati al limite; campi mancanti (salvataggio vecchio) prendono i default; input non oggetto o `null` dà tutti i default; i tre volumi sono indipendenti.
- [ ] **Step 2: implementa** i campi, la funzione, la lettura e scrittura nello store (stessa chiave di archiviazione già usata, nessuna migrazione che rompa i dati esistenti).
- [ ] **Step 3: collega** `fov` a `FieldCamera.tsx`, `invertY` all'asse verticale del mouse e dello stick, `shadows` alle luci/rendering delle ombre, i tre volumi ai gruppi di suoni già distinti nel codice audio (se oggi non esiste distinzione, introduci i tre gruppi nei punti in cui i suoni vengono riprodotti, con il volume generale che moltiplica ancora tutti).
- [ ] **Step 4: interfaccia.** Nella scheda «Video, audio e comandi» aggiungi: interruttore «Schermo intero (F11)», cursore «Campo visivo», interruttore «Ombre», tre cursori di volume, interruttore «Asse verticale invertito»; stessi stili e `aria-label` degli altri controlli.
- [ ] **Step 5: verifica** con Edge senza finestra: i controlli compaiono, i valori persistono dopo il ricaricamento, `F11` non fa nulla senza `window.aegis`. Esegui `npm test` e `npm run typecheck`; commit («Opzioni: schermo intero, campo visivo, ombre, tre volumi, asse invertito»).

### Task 7: Primo avvio guidato (voce 12)

**Files:**
- Create: `src/components/ui/PrimoAvvio.tsx`, `src/store/useGuidaStore.ts`, `src/lib/guida.ts` (passi, puro)
- Modify: `src/App.tsx` (monta la guida), `src/components/ui/OptionsPanel.tsx` (riga «Percorso guidato» con «Rivedi»)
- Test: `tests/guida.test.ts` (nuovo, nella catena di `npm test`)

**Interfaces:**
- Produces: in `src/lib/guida.ts`, `PASSI_GUIDA: readonly PassoGuida[]` con 6 passi (`id`, `titolo`, `testo`, `bersaglio` = selettore `data-guida` dell'elemento da evidenziare, `completatoQuando(stato)` puro) nell'ordine: 1 aprire una baia dalla panoramica; 2 montare un'arma; 3 leggere un avviso del mech; 4 aprire il pannello di una missione; 5 partire al poligono; 6 rientrare in hangar. `prossimoPasso(fatti: readonly string[]): PassoGuida | null`.
- Produces: nello store, `{ fatti: string[], saltata: boolean, completata: boolean }`, archiviato in `localStorage` con chiave propria e riletto con valori sicuri se il file è rovinato; `salta()`, `riavvia()`, `segna(id)`.

- [ ] **Step 1: leggi** `src/components/ui/HelpOverlay.tsx`, `HangarHub.tsx`, le baie e il flusso del poligono; decidi per ogni passo l'elemento reale da evidenziare e aggiungi l'attributo `data-guida="<id>"` a quegli elementi (nessun cambio di comportamento).
- [ ] **Step 2: scrivi le prove** per `guida.ts` e lo store: l'ordine dei passi; `prossimoPasso` salta quelli fatti; `salta()` e `completata` non riavviano da soli dopo il ricaricamento; archivio rovinato dà lo stato di default; `riavvia()` azzera.
- [ ] **Step 3: implementa** lo store e `PrimoAvvio`: una scheda piccola, in basso a sinistra, che non copre i controlli evidenziati (anello attorno al bersaglio con `pointer-events: none`), con titolo, testo, «Salta il percorso» e l'indicazione «Passo N di 6»; compare solo se `!saltata && !completata`, solo dopo la copertina e solo quando la licenza non blocca; i passi si segnano da soli quando lo stato del simulatore lo mostra (usa gli store esistenti, senza duplicare logica).
- [ ] **Step 4: Opzioni:** riga «Percorso guidato» con «Rivedi dall'inizio».
- [ ] **Step 5: verifica** con Edge senza finestra: al primo avvio compare il passo 1, «Salta» lo chiude e dopo il ricaricamento non riappare, «Rivedi» lo riporta; un passo si segna da solo quando si compie l'azione. Documenta cosa hai potuto provare e cosa no. Esegui `npm test` e `npm run typecheck`; commit («Primo avvio: percorso guidato di sei passi»).

### Task 8: Testi pubblici che dicono il vero (voce 1)

**Files:**
- Modify: `README.md` (requisiti, numero di missioni, ribaltamento in missione), `docs/rendering-e-prestazioni.md` (misure della panoramica), `docs/manuale-operativo.md`, `CHANGELOG.md`, `docs/dati-e-catalogo.md`, e ogni altro punto che ripeta quei numeri

**Interfaces:**
- Consumes: le misure già in `docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md` §1 e §2 voce 1.
- Produces: testi coerenti con le misure e con le nuove funzioni dei compiti 1–7.

- [ ] **Step 1: cerca** con `grep` ogni frase da correggere: «60 fps su una GPU integrata», «Due missioni», 123 draw call e 202.000 triangoli, il ribaltamento in missione, e le funzioni che i compiti 4, 6 e 7 hanno aggiunto (errori e registro, schermo intero e nuove impostazioni, percorso guidato).
- [ ] **Step 2: riscrivi** i requisiti: «60 fps con una scheda video dedicata; con una integrata la risoluzione scende per restare fluidi, tra 40 e 55 fps nelle scene più pesanti», le quattro modalità, 168 draw call e 626.000 triangoli nella panoramica; togli il ribaltamento in missione (in hangar resta).
- [ ] **Step 3: aggiorna** `CHANGELOG.md` nella sezione `[Non pubblicato]` (una voce per compito, densa come le altre) e il manuale delle impostazioni e della guida.
- [ ] **Step 4: verifica** con `grep` che nessuna delle frasi vecchie resti e che nessun testo nuovo dica «gioco» per il programma. Esegui `npm test`; commit («Testi: requisiti e funzioni allineati alle misure»).
