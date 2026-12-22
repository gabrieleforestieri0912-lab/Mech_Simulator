# Audit completo: le parti mai guardate prima

22 dicembre 2026, versione 1.12.0 su `main` (`0dc06ac`). Cinque analisi in sola lettura: sicurezza di Electron e rilascio, stanze online, missioni e combattimento, interfaccia (con screenshot a 1920, 1366 e 1280 px), codice con salvataggi, audio ed economia. Non ripete i 20 punti di `2026-12-21-funzioni-e-simulazione.md`.

Come leggere: ogni voce dice cosa succede oggi, dove, e la correzione. «Verificato» = controllato di persona sul codice dopo le analisi; il resto viene dalla lettura del codice fatta dagli agenti, senza eseguire l'app, salvo dove è scritto. Costi in giornate di lavoro.

## 1. Da sistemare prima di vendere

### Promesse e soldi

1. **Il sito promette «Nessun abbonamento», il progetto prevede le stanze online a pagamento.** `sito/index.html:58, 239, 275` (verificato) contro `docs/superpowers/specs/2026-12-21-monetizzazione-design.md`. Chi compra oggi potrà contestare un abbonamento domani. Decisione del proprietario: stanze incluse per sempre per chi ha comprato, oppure scriverlo ora su sito, condizioni ed EULA. 0,5 g.
2. **Le stanze online si fermano presto sul piano gratuito di Cloudflare.** `src/net/mates.ts:28, 286`: 15 messaggi al secondo per pilota; stima circa 9 ore-stanza al giorno con 4 piloti per tutti i clienti insieme (listino da verificare). Piano a pagamento prima di vendere, o 10 Hz. 0,5 g.
3. **Indirizzo `workers.dev` fisso nell'app.** `src/store/useRoomStore.ts:13`: cambiarlo dopo lascia senza stanze le versioni installate. Dominio proprio prima della prima vendita. 0,5 g.
4. **Il Poligono paga quanto lo Scontro, senza nemici.** `src/field/missions.ts:23` (verificato: `reward: 1`). È il modo dominante di fare crediti e di salire di livello, e accorcia il percorso tarato su 30/90/180 missioni. Premio 0,25–0,35 o pieno solo la prima volta. 0,25 g.
5. **Crediti senza freno.** `src/lib/economy.ts:232`: circa 530.000 cr a missione, 18/49/97 M a fine percorso contro mech da 1–1,5 M; il tempo non costa nulla (niente stipendi né affitto, `useCompanyStore.ts:473`). Proposta da provare con `tools/economia/carriera.mjs`: premio da 55.000 a 12.000 cr per livello, costo fisso di 8.000 cr al giorno simulato, prova con un tetto ai crediti. 1–2 g.

### Dati di chi usa il simulatore

6. **«Nuova partita» conserva l'equipaggio.** `src/lib/saves.ts:160-166` (verificato): azzera hangar, azienda e build, non `useCrewStore`: piloti, esperienza, livelli dei pezzi, droni e nave appoggio passano nella partita nuova. 0,25 g con la prova.
7. **Una partita illeggibile viene sovrascritta.** `useCompanyStore.ts:811-835`, `saves.ts:28`: con JSON corrotto lo store parte dai valori iniziali e il tick li riscrive sopra; il ripristino da file scatta solo se la chiave manca, e le cinque copie automatiche ruotano via in cinque avvii. Validare all'avvio, mettere da parte la chiave rotta, ripristinare dal file e dirlo. 1 g.
8. **Nessuna migrazione dei salvataggi.** `useCompanyStore.ts:813`, `useHangarStore.ts:513`: `version: 1` senza `migrate`: al primo cambio di versione zustand scarta lo stato. `useCrewStore` non ha versione. Aggiungere `version` e `migrate` ovunque e unione campo per campo. 1 g.
9. **Salvataggi su disco meno robusti della licenza.** `electron/main.ts:89-104`: niente riprova sul rename (l'antivirus), `.tmp` a nome fisso, un file illeggibile fa fallire tutto l'elenco, errori di salvataggio muti (`OptionsPanel.tsx:381-383`). Riusare `rinominaConRiprova`, leggere file per file, avvisare. 0,5–1 g.

### Missioni: difetti che il cliente incontra

10. **Il pilota automatico non si azzera fra una missione e l'altra.** `src/field/autopilot.ts:257` (verificato: `const course = newCourse()` a livello di modulo, mai riassegnato): un passo laterale in corso o un percorso vecchio passano nella missione successiva. Azzerare all'avvio della missione. 0,25 g. Difetto introdotto il 22 dicembre.
11. **Nessuna pausa vera.** `HangarScene.tsx:72`: Esc libera solo il mouse e il combattimento continua; si ferma solo con Opzioni o Guida, e non è scritto da nessuna parte. Menu di pausa su Esc, perdita del focus e del puntatore. 1 g.
12. **`T` abbandona la missione con un tasto solo.** `src/App.tsx:105` (verificato), accanto a `R`: la quota di 12.000 cr è persa, nessuna conferma (in squadra ne servono due). Conferma nel menu di pausa. 0,25 g.
13. **Morire a piedi costa meno che espellersi.** `FieldDirector.tsx:274-287`: la morte a piedi è «interrotta», senza bocciatura né recupero. Esito «pilota caduto» con conseguenze almeno pari. 1 g.
14. **A piedi con il mech fuori uso la missione resta aperta.** `FieldDirector.tsx:278-286`: carabina da 9 danni contro migliaia di punti. «Ritirata» con esito chiaro e un'arma anticarro a piedi. 1 g.
15. **I danni degli alleati finiscono al pilota.** `ProjectileSystem.tsx:143`, `damage.ts:192`: gonfiano «Danni inflitti», l'esperienza e le conferme di abbattimento. 0,25 g.
16. **Con un Titan gli ostili sono bersagli.** `enemyRoster.ts:17-27`: escono solo dalle baie 1–5 (corazza 5.100–10.700) contro i 34.600 del Titan, con premio ×2,5; fra le armi Titan la Thresher fa 3.410 danni al secondo (1,5 s per abbattere un ostile medio). Ostili pesanti o più ondate in base al livello. 2 g.
17. **Scoppi attraverso i muri; in Incursione i colpi nemici demoliscono gli obiettivi.** `damage.ts:226`; `ProjectileSystem.tsx` (~494). 0,5 g + 0,25 g.

### Interfaccia

18. **Finestra minima più alta di molti portatili.** `electron/main.ts:131-132` (verificato: 1280 × 760): a 1366 × 768 e a 1920 × 1080 con scala 150% il fondo, con «Al combattimento», finisce sotto la barra delle applicazioni (dedotto, non provato in Electron). Minimo circa 640 e adattamento all'area di lavoro. 0,5 g.
19. **Spese e azioni distruttive con un clic.** `CompanyPanel.tsx:316, 384, 441`, `CrewPanels.tsx:196`, `BuildPanel.tsx:163`: un clic su «Ordina per Baia 03» toglie 722.000 cr e smonterà il mech in baia; l'avviso sparisce in 3,8 s (provato a schermo). Conferma in due passi come per i salvataggi. 0,5 g.
20. **I pannelli non trattengono la tastiera.** `CompanyPanel.tsx:43`: con l'azienda aperta, Tab resta sulla barra dietro. Trappola di focus e sfondo inerte. 0,5 g.

### Sicurezza e rilascio

21. **Menu e strumenti di sviluppo attivi nell'app venduta.** `electron/main.ts:144-171` (verificato: nessun `setApplicationMenu`, nessun `devTools: false`): `Ctrl+R` ricarica e perde la missione, `Ctrl+Shift+I` apre gli strumenti. Menu tolto nel pacchetto e strumenti solo in sviluppo. 0,25 g. Finora lasciato per scelta («niente anti-pirateria invasiva»): qui il motivo è la robustezza, non la pirateria.
22. **La CI non gira su push e richieste di unione.** `.github/workflows/release.yml` (verificato: solo `v*` e `ci/**`). Il 22 dicembre un `main` con una prova rotta è finito su origin per questo. Workflow `ci.yml` con tipi, prove (anche quelle del server) e build. 0,25 g.
23. **Aggiornamenti di Windows senza verifica dell'editore.** `electron/updates.ts:49-59`: senza firma resta solo l'sha512 preso dalla stessa Release: chi ruba il token pubblica codice per tutti i clienti. Certificato (già previsto); intanto 2FA e token con scadenza. Azione del proprietario.
24. **Metadati da «gioco» e nome interno vecchio.** `package.json` (verificato): categorie `simulation-games` e `Game`, `homepage` verso il repository che diventerà privato, nome `aegis-mechbay` (è la cartella dati che il cliente vede). Cambiare il nome costa meno prima delle vendite: serve la migrazione dei dati. 0,5 g.
25. **Pacchetti di macOS e Linux pubblicati senza mai avviarli.** Vendere all'inizio solo Windows, o provarli. Decisione del proprietario.

## 2. Da fare dopo, in ordine di rapporto valore/costo

### Robustezza tecnica
- `sandbox: true` (`main.ts:146`, verificato `false`), Content-Security-Policy, rifiuto dei permessi web, fusibili di Electron (`runAsNode`, `inspect`, integrità dell'asar). 1,5 g in tutto.
- macOS: `Cmd+Q` non esce (`main.ts:187-195`, dedotto). 0,25 g.
- Errori dell'aggiornamento scritti in `errori.log` (`updates.ts:53`). 1 ora.
- `build.files` limitato a `out/main`, `out/preload`, `out/renderer`; `esbuild` dichiarato; `tsconfig` per le prove; ESLint con le regole sulle promesse e sugli hook. 1,5 g.
- Renderer non minificato (35,5 MB: 29,3 di modelli, 5,65 di codice, 0,6 di suoni): `minify: true`, poi modelli fuori dal JS e caricati all'ingresso in missione. 0,25 g + 1,5 g.
- Azienda riscritta in `localStorage` quattro volte al secondo (`ResourceBar.tsx:16`): scrittura raggruppata. 0,25 g.
- Audio: tetto alle voci contemporanee e sospensione a finestra ridotta (`audio/engine.ts:325-343`). 0,25 g.
- Blocco senza uscita: crediti sotto zero e tutti i mech da riparare (`useCompanyStore.ts:428, 884`): riparazione d'emergenza a credito. 0,25 g.
- Prestiti: se non si paga, i materiali restano e il debito sparisce (`useCompanyStore.ts:395-412`). 0,5 g.

### Online
- Nessuna riconnessione: 10 s di silenzio e si è fuori; se cade chi ospita la stanza chiude per tutti (`useRoomStore.ts:84-105`). Posto riservato per 30–60 s. 3–4 g.
- Chi non ospita perde la quota se cade la linea (`FieldDirector.tsx:209-212`). 0,5 g.
- Nessuna espulsione né blocco degli ingressi (`server/src/room.ts:53-66`). 1 g.
- Versione richiesta identica fra i piloti (`room.ts:22`): costante di protocollo separata. 0,5 g.
- Chi ospita applica le richieste senza limiti (fino a 200 colpi da 20.000 danni per pacchetto, `battle.ts:178-191`): tetti per arma. 1 g.
- `worker.ts` senza prove e fuori dalla CI; nessuna visibilità sul server. 2,5 g.
- Informativa sulla privacy incompleta per le stanze (Cloudflare, base giuridica, conservazione). 1 g più la revisione legale.
- Per mettere le stanze dietro un abbonamento manca tutto: archivio degli account, accesso con link via email, token verificato all'apertura del collegamento, webhook di Stripe per rinnovi e disdette, pannello dell'account. 8–12 g.

### Missioni e avversari
- Gli ostili non anticipano il bersaglio e non hanno tempo di reazione (`Enemies.tsx:341`); conoscono sempre la posizione del pilota, non usano coperture né si coordinano (`Enemies.tsx:140, 237`). 1 g + 4–6 g.
- I reparti sparano ai muri (`units.ts:95`); la difficoltà non tocca soldati e carri (`units.ts:49, 189`). 0,75 g.
- Missioni sempre uguali a parità di mech (`enemyRoster.ts:26-35`): seme e ingressi mescolati. 0,5 g.
- Rapporto di missione povero: non dice chi ha abbattuto il pilota, perché non c'è paga, né il netto (`MissionDebrief.tsx:120`). 1 g.
- La durata delle missioni è registrata ma l'economia assume 4 minuti (`economy.ts:54`): misurarla dallo storico e ritarare. 0,5 g.
- Armi: nelle standard il divario è contenuto (da 129 a 325 danni al secondo sostenuti); Rovo, Grandine e Vortice sono deboli sul sostenuto. Tabella completa nel rapporto dell'analisi.

### Interfaccia
- Tre navigazioni diverse per l'azienda (riquadri 8 voci, barra 5, schede 10). 0,5 g.
- Testi troncati dove si sceglie («KODIAK-3 COLOS…», specifiche dell'arsenale). 0,5 g.
- Sotto 1440 px spariscono marchio e scorciatoie; il contatore degli fps è sempre in vista. 0,5 g.
- Lessico e formati: «mech» e «mecha» (86 contro 19), «cr» e «crediti», «8416» ma «10.797» (`src/lib/format.ts:4`), «00:25» e «0:30». Glossario e un solo formattatore. 0,5 g.
- Azioni bloccate senza dire perché («Ordina», «Ingaggia», «Chiedi il prestito»). 0,5 g.
- Testo in missione da 10–11 px; scala dell'interfaccia assente. 1 g.
- Gamepad solo in missione e non rimappabile; tasti a piedi e dell'hangar non rimappabili. 2 g.
- Guida in un unico muro di testo. 0,5 g.

### Codice
- `strict` attivo, zero `any`, zero TODO: la base è pulita. Con `noUncheckedIndexedAccess` escono circa 740 errori; 20 simboli morti; tre cicli di import; `useCompanyStore` (983 righe) mescola tempo, mercato, prestiti, officina e missioni.

## 3. Cosa aggiungere per un programma migliore

Ordinate per quanto migliorano il prodotto rispetto al costo.

1. **Menu di pausa** con Riprendi, Opzioni, Ricomincia, Ritirata (1 g).
2. **Briefing prima di partire**: ostili previsti, paga, quota, avvisi che annullano il premio (1 g).
3. **Rapporto di missione completo**: causa della sconfitta, danni per arma, netto, voto (1 g).
4. **Conferma unica per le spese** con costo, saldo dopo e consegna (0,5 g).
5. **Registro delle notifiche e prossima scadenza in barra** (`LogPanel.tsx` esiste già), con «Avanza fino al prossimo evento» (0,5–1 g).
6. **Obiettivi secondari pagati a parte** (tempo, precisione, palazzi intatti) e **seme di missione** con ingressi, meteo e rinforzi variabili (2 g).
7. **Cassa e flussi**: entrate, uscite, debiti in scadenza, riepilogo di fine giornata, esportazione in CSV. È ciò che dà il tono da programma gestionale (2–3 g).
8. **Salvataggi con nome, data, ore d'uso e crediti**, più di cinque copie automatiche, «Apri la cartella» (1 g).
9. **Pagina «Informazioni»**: versione, licenza, «Controlla aggiornamenti» con note di versione, «Crea pacchetto di assistenza» (1 g).
10. **Scala dell'interfaccia 90–150%** (1 g).
11. **Catena di contratti** (campagna breve) e nuovi obiettivi sulle mappe esistenti: scorta, difesa, recupero di un pilota (4–6 g).
12. **Archetipi di ostile** (esploratore, artiglieria, scudo, comandante) e avversari che usano le coperture (5–8 g).
13. **Online**: rientro dopo una caduta, espulsione, indicatore di ritardo, segnali rapidi sulla mappa, invito con collegamento (5–7 g).
14. **Suoni d'interfaccia** per acquisti, avvisi e collaudo certificato (0,5 g).
15. **Vendita di materiali e moduli in eccesso**, dopo aver sistemato i premi (1 g).

## 4. Controllato senza trovare problemi

`contextIsolation` attivo e `nodeIntegration` spento; istanza singola; identificativi dei salvataggi validati (nessun percorso arbitrario); aperture esterne solo `https`; `npm audit --omit=dev` a zero; Electron 45.8.1 (ultima 45.8.2). I messaggi di rete sono ricostruiti campo per campo: nessun modo trovato per far cadere un altro client con un pacchetto malformato; i piloti non vedono l'indirizzo IP degli altri; da soli l'app non apre connessioni. Registro delle missioni limitato a 200 e collaudi a 40: la quota di 5 MB non è a rischio. La disinstallazione conserva i dati. Contrasto del testo secondario circa 4,8–5:1 (calcolato).

## 5. Cosa non è stato fatto

Nessuna analisi ha eseguito l'app in Electron: solo il renderer in Edge senza finestra per l'interfaccia. Non sono stati misurati i collider a finestra, la vista Stazione, i detriti nuovi, la memoria delle texture, lo smaltimento delle geometrie e il costo in millisecondi delle scritture in `localStorage`. Diversi screenshot dell'interfaccia sono stati salvati ma non guardati (droni, nave, licenze, storico, stazione). macOS e Linux non sono stati provati. La quota di Cloudflare è una stima sul listino, non una misura.
