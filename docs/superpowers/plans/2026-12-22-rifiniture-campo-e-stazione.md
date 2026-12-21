# Rifiniture del campo e della stazione — Piano di realizzazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chiudere le richieste fatte dal proprietario dopo la prima ondata di correzioni: orologio con un solo «avanti di 12 ore», giro a 360° del Titan più grande, detriti non rettangolari, mech e piloti che non trapassano gli oggetti, salto del pilota con animazioni di corsa veloce e di ricarica, vista dell'intera stazione, pavimento e macchine della mappa più dettagliati, pilota più dettagliato, icona professionale da programma per le aziende.

**Architecture:** Si lavora sul codice esistente, richiesta per richiesta, con le prove Node (`npm test`) dove c'è logica e la verifica con Edge senza finestra e finto `window.aegis` dove c'è solo aspetto. Nessuna nuova dipendenza di esecuzione; per l'icona può servire uno strumento di sviluppo, da scrivere in `tools/`.

**Tech Stack:** TypeScript, React 18, React Three Fiber, Rapier, three.js, zustand, Electron, test Node.

**Spec:** le richieste del proprietario, riportate qui sopra nell'obiettivo; ogni compito traduce la sua in un criterio verificabile.

## Global Constraints

- Testi in italiano; il programma è un simulatore, mai «gioco».
- Nessuna azione verso l'esterno (tag, Release, push, acquisti).
- Le prove esistenti restano verdi; `npm run typecheck` pulito; una prova cambiata di proposito va nominata nel report.
- Nessuna nuova risorsa 3D o immagine copiata da altre opere: tutto ciò che si aggiunge è disegnato in codice o generato da script del repository, così non ci sono problemi di licenza.
- Le prestazioni non peggiorano: dopo le modifiche grafiche misurare con `__hangar.measure(1920, 1080, 8)` (vedi `docs/rendering-e-prestazioni.md`) panoramica e missione, in Edge senza finestra con la scheda video vera, e riportare i numeri prima e dopo; il costo di GPU in missione non sale oltre il 10%.
- La licenza (`src/lib/licenza.ts`, `electron/licenza.ts`, `tools/licenze/`) non si tocca.

## Review Focus

- Un salvataggio vecchio con la velocità del tempo salvata a un valore che non esiste più (per esempio ×10): si carica senza errori e usa la velocità normale.
- I nuovi ostacoli di collisione non devono bloccare i percorsi delle strade e dei punti di partenza e di rientro: ogni missione resta completabile (le prove di missione esistenti restano verdi).
- Il salto del pilota non deve permettere di uscire dalla mappa né di scavalcare i muri di confine.
- La telecamera a 360° e la vista della stazione non devono finire dentro le pareti né sotto il pavimento, a nessun angolo.
- Le animazioni sono disattivate o ridotte con «riduci il movimento» del sistema, dove l'app già lo legge.

---

### Task 1: Il tempo: un solo «avanti di 12 ore»

**Files:**
- Modify: i controlli del tempo (cerca `ResourceBar`, `useCompanyClock`, `src/lib/economy.ts`, lo store dell'azienda `useCompanyStore.ts`, e dove compaiono i moltiplicatori di velocità), `README.md`, `docs/manuale-operativo.md`
- Test: `tests/azienda.test.ts`

**Interfaces:**
- Produces: nello store dell'azienda, un'azione `advanceHours(12)` (nome a scelta se già ne esiste una equivalente) che porta il tempo avanti di 12 ore simulate applicando le stesse regole di un avanzamento normale (scadenze di lavori e prestiti, interessi), e la velocità normale come unica velocità dell'orologio (`speed` rimossa o fissata a 1); nessun moltiplicatore di velocità nell'interfaccia.

- [ ] **Step 1: trova** dove vivono i moltiplicatori e il pulsante di avanzamento attuale; scrivi nel report cosa c'è oggi.
- [ ] **Step 2: scrivi le prove:** `advanceHours(12)` fa avanzare l'orologio di 12 ore, fa scadere un lavoro che scade entro 12 ore e non uno che scade dopo, matura gli interessi dello stesso tempo, e due chiamate di fila avanzano di 24 ore; il tempo normale scorre alla velocità normale; un salvataggio con velocità salvata diversa da 1 si carica con velocità 1 senza errori.
- [ ] **Step 3: implementa** l'azione, togli i moltiplicatori dall'interfaccia e dallo store (con la migrazione dei salvataggi), lascia un solo pulsante «Avanti di 12 ore» con `aria-label`; il tasto di scelta rapida che cambiava velocità, se esiste, o viene tolto o richiama l'avanzamento di 12 ore (decidi, e dillo nel report).
- [ ] **Step 4: verifica** con Edge senza finestra che il pulsante c'è, che nessun moltiplicatore compare e che premendolo l'orario avanza di 12 ore. `npm test`, `npm run typecheck`, commit.

### Task 2: Giro a 360° del Titan più grande

**Files:**
- Modify: la telecamera dell'hangar e della baia aperta (cerca `OrbitControls`, `minPolarAngle`, `maxDistance`, `bayCamera`, `HangarScene.tsx`, `src/components/3d/`), eventualmente i limiti per classe nel catalogo
- Test: una prova pura sui limiti, se si estrae la funzione

**Interfaces:**
- Produces: per ogni mech, compreso il Titan più grande (LEVIATHAN o COLOSSO, il più grande per ingombro), un percorso della telecamera che permette il giro completo di 360° a una distanza che inquadra tutto il mech, senza entrare nelle pareti o nel pavimento: la distanza minima e massima e l'altezza si ricavano dall'ingombro del mech (`rig`), non da numeri fissi.

- [ ] **Step 1: riproduci** il problema: apri la baia del Titan più grande in Edge senza finestra (come il resto delle verifiche) e prova a girare a 360°; scrivi nel report dove la telecamera si ferma o attraversa le pareti e perché (limite angolare, distanza, baia troppo stretta, pareti, soffitto).
- [ ] **Step 2: correggi** con limiti derivati dall'ingombro del mech e, se la baia è troppo stretta, rendi trasparenti o nascondi le pareti e il soffitto tra la telecamera e il mech mentre si gira (non spostare il mech).
- [ ] **Step 3: verifica** per ogni mech del catalogo, con un controllo automatico: 12 posizioni a passi di 30° attorno al mech alla distanza scelta, la telecamera non è dentro un solido e il mech sta tutto nell'inquadratura (angolo di visione e distanza). Riporta gli screenshot di due angoli del Titan più grande.
- [ ] **Step 4: `npm test`, `npm run typecheck`, commit.**

### Task 3: Detriti non rettangolari

**Files:**
- Modify: `src/field/effects.ts` (detriti), il componente che li disegna (`FieldEffects.tsx` o `Debris*`), eventualmente `src/field/destruction.ts`
- Test: `tests/` della parte pura (forma e numero dei frammenti), se serve

**Interfaces:**
- Produces: frammenti irregolari (almeno 6 forme diverse: schegge, lastre spezzate, tubi spezzati, pezzi di lamiera piegata) generati in codice, con colori e materiali coerenti con ciò che si rompe (cemento, metallo, vetro), che ruotano e rimbalzano, nello stesso serbatoio fisso di oggi (nessuna creazione di oggetti per colpo).

- [ ] **Step 1: misura** com'è oggi (geometria, numero massimo, materiale) e dove vengono creati i detriti; riporta i numeri prima.
- [ ] **Step 2: genera** le geometrie irregolari una volta sola (deformazione deterministica di forme di base, seme fisso), usa `InstancedMesh` per forma se oggi non lo è, tieni lo stesso massimo di detriti.
- [ ] **Step 3: verifica** a vista (screenshot di una demolizione) e con la misura di CPU e GPU in uno scontro: non peggiorano oltre il limite dei vincoli. `npm test`, `npm run typecheck`, commit.

### Task 4: Mech e piloti non trapassano gli oggetti

**Files:**
- Modify: `src/field/fieldMap.ts` (ostacoli e collisioni), `src/components/3d/field/FieldMap.tsx`, il movimento del pilota a piedi (`OnFoot.tsx`, `src/field/pilotKit.ts`) e del mech in missione (collisioni di `PhysicsMecha`)
- Test: `tests/` sulle collisioni della mappa (nuovo file, nella catena di `npm test`)

**Interfaces:**
- Produces: per ogni oggetto visibile e solido della mappa (edifici, muri, container, serbatoi, tralicci, veicoli fermi, alberi grandi) un solido di collisione corrispondente, e una prova che per ogni oggetto un pilota a piedi e un mech di prova che camminano verso di esso si fermano prima di entrarci (distanza di penetrazione ≤ 5% dell'ingombro).

- [ ] **Step 1: elenca** gli oggetti disegnati e quelli con collisione per entrambe le mappe (`district`, `industrial`); individua quelli visibili senza collisione, e dove si può passare attraverso (anche le sovrapposizioni fra oggetti). Riporta l'elenco.
- [ ] **Step 2: scrivi la prova** che, per ogni oggetto solido elencato, cammina un pilota (e un mech leggero) verso di esso da quattro lati e controlla la penetrazione; fallisce per gli oggetti senza collisione.
- [ ] **Step 3: aggiungi** le collisioni mancanti derivandole dalla stessa descrizione da cui si disegnano gli oggetti (una sola sorgente: se oggi hanno due liste diverse, falle derivare dalla stessa), senza bloccare le strade e i punti di partenza, rientro e obiettivo di ogni missione.
- [ ] **Step 4: esegui** le prove di missione esistenti (devono restare verdi) e una prova che da ogni punto di partenza si raggiunge l'obiettivo di ogni modalità sulle due mappe (percorso libero). `npm test`, `npm run typecheck`, commit.

### Task 5: Salto del pilota e animazioni di corsa veloce e di ricarica

**Files:**
- Modify: `src/components/3d/field/OnFoot.tsx`, `src/field/pilotKit.ts`, `src/components/3d/field/pilotRig.ts`, i comandi (cerca dove si legge `Space` o il tasto di salto), `docs/manuale-operativo.md`, `src/components/ui/HelpOverlay.tsx`
- Test: `tests/` per la parte pura (fisica del salto, stato della ricarica)

**Interfaces:**
- Produces: il pilota a piedi salta con il tasto di salto (`Space`, se non è già assegnato ad altro a piedi), con altezza di circa 1,1 m (in unità di scena, `WORLD_SCALE` in `src/lib/scale.ts`), gravità propria del pilota, atterraggio sul terreno e sugli oggetti solidi, nessun salto in aria; animazioni: corsa veloce (sprint, con il tasto che già esiste per correre o `Shift` se manca) con andatura più inclinata e passo più veloce, e ricarica dell'arma (braccia, caricatore) la cui durata coincide con il tempo di ricarica del gioco.

- [ ] **Step 1: trova** perché il salto non funziona oggi (comando mancante, bloccato dallo stato, assente) e come funzionano le animazioni del pilota (`pilotRig.ts`); riporta.
- [ ] **Step 2: scrivi le prove** della parte pura: il salto sale e ricade in un tempo e un'altezza attesi, non si ripete in aria, rispetta il soffitto/ostacoli sopra; la ricarica ha durata uguale al tempo di ricarica e termina nello stato «pronto».
- [ ] **Step 3: implementa** salto, corsa veloce e ricarica con le animazioni nel rig del pilota (procedurali, senza nuovi file di animazione), ridotte con «riduci il movimento» dove l'app già lo legge; aggiorna la guida (`H`) e il manuale con i tasti.
- [ ] **Step 4: verifica** con Edge senza finestra e il finto `window.aegis`: portare il pilota a piedi (usa il flusso già usato nelle verifiche precedenti o un aiuto di sviluppo non lasciato nel prodotto), saltare, correre, ricaricare, con screenshot. `npm test`, `npm run typecheck`, commit.

### Task 6: Vista dell'intera stazione

**Files:**
- Modify: `src/components/3d/HangarScene.tsx` e la telecamera della panoramica, i pannelli (`HangarHub.tsx`/`TopBar.tsx` per il comando di vista), `docs/manuale-operativo.md`

**Interfaces:**
- Produces: una vista «Stazione» (pulsante nella barra superiore e tasto, indicato nella guida) che inquadra l'intera stazione dall'alto in diagonale con giro libero e zoom, con limiti che non entrano nel pavimento, e dalla quale un clic su una baia la apre; la panoramica dell'hangar resta com'è.

- [ ] **Step 1: capisci** cosa comprende oggi la scena oltre all'hangar (stazione, capannone, esterni) e cosa vede la panoramica; riporta i confini.
- [ ] **Step 2: implementa** la vista con limiti derivati dai confini della stazione e senza peggiorare il costo della scena (non aggiungere draw call oltre il 10% della panoramica; riporta la misura).
- [ ] **Step 3: verifica** con Edge senza finestra: la vista c'è, mostra tutta la stazione, un clic su una baia la apre, e si torna alla panoramica. Screenshot. `npm test`, `npm run typecheck`, commit.

### Task 7: Pavimento, macchine della mappa e pilota più dettagliati

**Files:**
- Modify: `src/components/3d/field/FieldMap.tsx` (pavimento e macchine/veicoli), `src/components/3d/field/Units.tsx`, `src/components/3d/field/pilotRig.ts` e il modello del pilota, i materiali condivisi

**Interfaces:**
- Produces: pavimento della mappa con texture generate in codice (asfalto con crepe e segni, cemento con giunti, macchie e linee di marcatura; nessuna immagine copiata), veicoli con più parti riconoscibili (cabina, ruote con battistrada, fari, carico), e un pilota con più dettagli (casco con visiera, tuta con cuciture e protezioni, guanti, stivali, zaino/respiratore, strisce di riconoscimento), tutto entro il vincolo di prestazioni.

- [ ] **Step 1: misura** le prestazioni prima (draw call, triangoli, GPU in missione sulle due schede video se disponibili) e descrivi lo stato attuale di pavimento, veicoli e pilota.
- [ ] **Step 2: pavimento:** texture di dettaglio generate con un canvas o un generatore deterministico, con ripetizione che non si nota, e mappa delle normali semplice; tieni il costo basso (un solo materiale per tipo di superficie).
- [ ] **Step 3: veicoli e pilota:** aggiungi parti con geometrie semplici raggruppate e istanziate dove ci sono più copie; per il pilota usa lo stesso rig e solo più parti.
- [ ] **Step 4: verifica** a vista (screenshot prima e dopo di pavimento, un veicolo, il pilota da vicino) e con le misure: il vincolo di prestazioni vale. `npm test`, `npm run typecheck`, commit.

### Task 8: Icona professionale per un programma aziendale

**Files:**
- Create: `tools/icona/genera.mjs` (disegna l'icona in SVG e la rasterizza in tutte le misure), `build/icon.svg`
- Modify: `build/icon.png` (1024×1024), `build/icon.ico` e `build/icon.icns` se la configurazione di `electron-builder` li usa o li può usare, `package.json` (percorsi), la favicon o l'icona della finestra se esistono

**Interfaces:**
- Produces: un'icona sobria e professionale da programma gestionale per aziende, non da videogioco: un emblema geometrico (silhouette stilizzata di un mech o di una chiave a scatto dentro un esagono o un quadrato arrotondato) in due colori più un neutro, senza effetti lucidi, leggibile a 16×16, con fondo pieno a bordi arrotondati secondo le convenzioni di Windows e macOS; generata da uno script del repository (nessuna immagine copiata).

- [ ] **Step 1: guarda** l'icona attuale (`build/icon.png`) e come la usa `electron-builder` (`package.json`) e la finestra; proponi nel report due bozze (SVG) e scegli quella più leggibile a 16 e 32 px, mostrando gli screenshot delle due a 16, 32, 256, 1024.
- [ ] **Step 2: scrivi** lo script che rasterizza l'SVG scelto nelle misure necessarie (usa una libreria già presente nel repository, p.es. `sharp` o ciò che `electron-builder` porta; se serve una dipendenza di sviluppo nuova, scegli una piccola e dichiarala nel report) e produce `icon.png`, e `.ico` con le misure 16/24/32/48/64/128/256 se si può senza nuove dipendenze pesanti; `.icns` non si genera su Windows: se `electron-builder` lo ricava da `icon.png`, lascia così.
- [ ] **Step 3: verifica** che la costruzione dei pacchetti (`npm run build`, senza `dist`) non si rompa e che i percorsi in `package.json` esistano; non lanciare la creazione dell'installatore se dura più di 5 minuti.
- [ ] **Step 4: documenta** in `docs/sviluppo.md` come rigenerare l'icona. `npm test`, `npm run typecheck`, commit.
