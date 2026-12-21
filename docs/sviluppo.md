# Sviluppo

Guida per chi modifica il progetto: setup, convenzioni, debug, packaging e checklist di verifica.

## 1. Setup

```bash
npm install
npm run dev
```

`electron-vite` avvia in parallelo:
- build/watch del processo main (`electron/main.ts`);
- build/watch del preload (`electron/preload.ts`);
- dev server Vite per il renderer (`src/`).

La finestra si apre automaticamente. Il renderer supporta HMR; le modifiche a main/preload richiedono il riavvio dell'app.

### Struttura della configurazione

| File | Ruolo |
| --- | --- |
| `electron.vite.config.ts` | entry main/preload, root renderer `src/`, alias `@ → src`, plugin React |
| `tsconfig.node.json` | typecheck di `electron/` e della config |
| `tsconfig.web.json` | typecheck di `src/`, strict, JSX react-jsx, alias `@/*` |
| `tailwind.config.js` | font (IBM Plex Sans e Mono, Saira Stencil One per le sigle), scala tipografica, colori (`surface`, `fg`, `line`, un solo `accent` giallo, `ok` / `warn` / `crit`), raggi |
| `postcss.config.js` | Tailwind + autoprefixer |
| `src/index.css` | design system e classi componente (`panel`, `btn`, `seg`, `bay-tab`, `part-card`, `kbd`, …) |

## 2. Script e verifica

| Comando | Quando usarlo |
| --- | --- |
| `npm run typecheck` | dopo ogni modifica TypeScript |
| `npm test` | dopo ogni modifica a magazzino, officina, consegne, licenze o danni, e dopo modifiche a masse, sospensioni o catalogo |
| `npm run dist` | per creare l'installer |
| `npm run build` | prima di un commit/rilascio; include il typecheck |
| `npm run dev` | sviluppo con HMR |
| `npm start` | smoke test della build di produzione |
| `npm run relay` | server dei collaboratori in locale, sulla porta 8787 (la prima volta: `npm --prefix server install`) |
| `npm run compagni -- K7M-4QX 3` | fa entrare nella tua stanza da uno a tre compagni finti, che camminano e sparano; con `--ritardo 150` la rete va a scatti |
| `npm --prefix server run typecheck` | dopo ogni modifica a `server/` o a `src/net/protocol.ts` |

Non ci sono ESLint né Prettier. La qualità è garantita da:
- TypeScript `strict`;
- typecheck separato per main/preload e renderer;
- build di produzione;
- smoke test manuale (o via CDP) delle funzioni critiche;
- misura degli fps e del costo del fotogramma (vedi [rendering-e-prestazioni.md](rendering-e-prestazioni.md#7-come-si-misura)).

## 3. Convenzioni di codice

- **TypeScript strict**, nessun `any` non giustificato.
- **Alias `@/`** per tutti gli import interni al renderer.
- **Commenti in italiano**, identificatori in inglese. I commenti spiegano *perché*, non *cosa*.
- **Funzioni pure** per la logica di dominio (`computeBuildStats`, `bayLocalToWorld`, formatter).
- **Zustand** per lo stato condiviso; niente prop drilling oltre il necessario.
- **Componenti R3F** piccoli e con responsabilità chiara: scena, modello, parte, FX.
- **Asset binari solo per i modelli**: texture e decal sono procedurali; i mech, i veicoli e il resto vengono da `src/assets/models` (autori e licenze in `CREDITS.md`). Nuovi mech si preparano con `tools/modelli` (vedi il suo README).
- **Nessuna dipendenza nuova** senza motivo: il bundle è già pesante (Three + Rapier).
- **Interfaccia sobria**: superfici grigie, un solo accento giallo, niente bagliori né gradienti. I colori `ok` / `warn` / `crit` indicano solo uno stato.
- **Scena a 60 fps**: prima di aggiungere una luce, un effetto o un materiale nuovo leggi [rendering-e-prestazioni.md](rendering-e-prestazioni.md) e misura prima e dopo.

### Pattern utili

**Selettori mirati** per evitare render inutili. Nella scena 3D è una regola, non una finezza: un mecha sono centinaia di elementi e un selettore troppo largo li fa ridisegnare a ogni colpo.

```ts
const testMode = useHangarStore((s) => s.bays[s.activeBay - 1]?.testMode ?? false)

// iscrizione con confronto: il modello ignora lo stato del bersaglio
const bay = useStoreWithEqualityFn(useHangarStore, (s) => s.bays[bayId - 1], sameMech)
```

**Calcolo derivato memoizzato**:

```ts
const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
```

**Event bus** per FX e proiettili:

```ts
fireBus.emit(projectile) // ProjectileEvent: origine, velocità, danno, baia di origine
```

**Damping frame-rate independent**:

```ts
damp(current, target, lambda, delta) // lerp esponenziale
```

## 4. Dove mettere le mani

| Vuoi cambiare… | File |
| --- | --- |
| layout HUD / schede dock | `src/App.tsx` |
| stile, colori, tipografia | `tailwind.config.js`, `src/index.css` |
| catalogo moduli | `src/data/partsCatalog.ts` |
| loadout iniziali | `src/data/defaultBays.ts` |
| posizioni, classi e corsie delle baie | `src/data/bays.ts` |
| formule di stabilità | `src/lib/stats.ts` |
| geometria del mecha (anche, piedi, mount) | `src/sim/rig.ts` |
| masse e collider | `src/sim/massModel.ts` |
| sospensioni, attrito, andatura | `src/sim/suspension.ts`, `src/sim/suspensionSolver.ts` |
| rinculo, raffiche, mira | `src/sim/ballistics.ts` |
| corpi rigidi, giunti, stress test | `src/components/3d/mecha/` |
| proiettili | `src/components/3d/ProjectileSystem.tsx` |
| terreno e piattaforme | `src/components/3d/TestRange.tsx` |
| camera | `src/components/3d/CameraRig.tsx` |
| luci, ombre, mappa d'ambiente | `Lighting.tsx` |
| mappa della missione, depositi, bersagli | `src/field/fieldMap.ts`, `FieldMap.tsx`, `city/cityGeometry.ts` |
| regole della missione (sgancio, vento, espulsione, rifornimento) | `src/field/fieldState.ts`, `FieldDirector.tsx` |
| danni per zona e guasti delle armi | `src/field/damage.ts`, `mecha/useFireControl.ts` |
| comandi del pilota, gamepad e camera in missione | `FieldCamera.tsx`, `useSettingsStore.ts` |
| missioni, difficoltà, mappe | `src/field/missions.ts`, `fieldMap.ts` |
| partite salvate | `src/lib/saves.ts`, `ui/OptionsPanel.tsx`, `electron/main.ts` |
| errori spiegati, registro `errori.log`, ripresa dopo un crash | `ui/ErrorBoundary.tsx`, `src/lib/errorReport.ts` (testo, puro), `src/lib/erroriFinestra.ts`, `store/useGraficaStore.ts` (grafica persa), `electron/registro.ts`, `electron/ripresa.ts`, `electron/main.ts` |
| plancia | `ui/FieldHud.tsx` |
| mech ostili | `field/Enemies.tsx`, `field/enemyRoster.ts` |
| marcia comandata (accelerazione, virata) | `src/sim/suspensionSolver.ts` |
| recupero, riparazione, rottamazione | `src/lib/repair.ts`, `useCompanyStore.ts`, `CompanyPanel.tsx` |
| catalogo mech | `src/data/mechCatalog.ts` |
| elettronica di bordo | `ELECTRONICS_PARTS` in `partsCatalog.ts`, `parts/ElectronicsModel.tsx`, effetti in `FieldDirector`, `FieldCamera`, `useFireControl`, `Enemies` |
| anteprime 3D e immagini dei materiali | `src/components/thumbs/` |
| texture delle facciate | `getFacadeTextures` in `src/field/fieldMap.ts` |
| scheda del mecha | `MechDossier.tsx`, `src/lib/combat.ts`, `src/lib/production.ts`, `src/data/mechProfiles.ts` |
| azienda, tempo, prestiti | `src/store/useCompanyStore.ts`, `src/lib/economy.ts`, `ResourceBar.tsx`, `CompanyPanel.tsx` |
| attacchi delle armi e segnale di divieto | `parts/MountInterface.tsx`, `DisarmedHologram.tsx` |
| vernice consumata, lamiera, cemento, sporco | `src/lib/surfaces.ts` |
| suoni | `src/audio/engine.ts`, `SoundBridge.tsx`, `useAudioStore.ts` |
| risoluzione adattiva, qualità | `HangarScene.tsx`, `useQualityStore.ts` |
| capannone e segnaletica | `HangarEnvironment.tsx`, `staticGeometry.ts` |
| fusione delle mesh | `StaticBatch.tsx` |
| materiali e livree | `materials.ts`, `src/lib/palette.ts` |
| piattaforme e numeri di baia | `BayPlatform.tsx` |
| geometria dei pezzi | `src/components/3d/parts/` |
| persistenza e azioni | `src/store/useHangarStore.ts` |
| testi e scorciatoie | componenti `ui/`, `HelpOverlay.tsx` |

## 5. Debug

### DevTools
In sviluppo `Ctrl+Shift+I` apre i DevTools del renderer. In produzione il menu è nascosto; per una build di debug si può usare il remote debugging.

### Remote debugging via CDP

```bash
npm run build
.\node_modules\electron\dist\electron.exe . --remote-debugging-port=9222
```

Poi:

```bash
curl http://127.0.0.1:9222/json/list
```

Da un client WebSocket (Node, browser, Playwright) si possono valutare espressioni, leggere il DOM e catturare screenshot:

```js
const list = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const page = list.find((entry) => entry.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
```

È lo stesso metodo usato per gli smoke test del progetto: clic sui tab, `KeyboardEvent` per le scorciatoie, lettura del testo del DOM, `Page.captureScreenshot`.

> **Nota:** un'app occlusa rende a ~1 FPS. Per misurare gli FPS porta la finestra in primo piano (in PowerShell: `SetForegroundWindow`, oppure clic manuale).

In sviluppo si può fare lo stesso senza build: `npx electron-vite dev --remoteDebuggingPort 9222`.

### Due copie dell'app, per i collaboratori

L'app ammette una copia sola per cartella dati: per provare una stanza su un computer servono due cartelle. Con `npm run relay` attivo e la build fatta:

```bash
npx electron . --user-data-dir=C:/percorso/a
npx electron . --user-data-dir=C:/percorso/b
```

In sviluppo l'app cerca il server su `ws://localhost:8787`, nella build usa quello pubblico (`PUBLIC_RELAY` in `useRoomStore.ts`). Un altro indirizzo si impone con `VITE_RELAY_URL` al momento della build: per provare la build con il server locale, `VITE_RELAY_URL=ws://localhost:8787 npm run build`.

### Il server pubblico dei collaboratori

Sta su Cloudflare Workers, piano gratuito, con il nome `mech-simulator-relay`. Serve l'accesso: `npx --prefix server wrangler login`.

| Comando | Cosa fa |
| --- | --- |
| `npm --prefix server run deploy` | pubblica la versione corrente. **Le stanze aperte si possono chiudere**: va fatto quando non c'è nessuno collegato |
| `npx --prefix server wrangler rollback --name mech-simulator-relay` | torna alla versione di prima |
| `npx --prefix server wrangler tail mech-simulator-relay` | mostra gli errori in diretta; i registri permanenti sono spenti |
| `npx --prefix server wrangler delete --name mech-simulator-relay` | lo toglie da Internet |

Misurato alla pubblicazione, il 2026-12-21, da un solo computer in Italia: circa 30-45 ms da un pilota all'altro, con pause isolate di qualche decimo di secondo e una di 2,3 secondi. Il limite d'ingresso di Cloudflare è approssimato: chiedendo trenta stanze di fila ne sono passate più di venti, non cinque. Chi volesse esaurire la quota gratuita può quindi riuscirci; il server allora si ferma fino a mezzanotte UTC, senza costi.

### Sonda del fotogramma

In `npm run dev` la console del renderer espone `__hangar`:

```js
await __hangar.measure()   // { gpuMs, cpuMs, drawCalls, triangles } a 1920×1080
__hangar.sound            // il motore audio: si può collegare un AnalyserNode a sound.master per misurarne l'uscita
__hangar.state             // stato di R3F: gl, scene, camera
__hangar.field             // stato per passo della missione: input, sguardo, mech del pilota, ostili, vento
__hangar.fieldStore        // modo, carico di munizioni e fase della missione
__hangar.company           // store dell'azienda (crediti, usura, lavori)
__hangar.hangar            // store dell'hangar
__hangar.damagePlayer      // infligge un colpo al pilota: per provare espulsione e recupero
```

Per guidare una missione da fuori basta scrivere in `__hangar.field.input` (`forward`, `turn`, `trigger`, `fireAll`) e in `__hangar.field.look` (`yaw`, `pitch`). Usa questi oggetti e non `import('/store/…')` dalla console: Vite aggiunge `?t=` agli import dei moduli modificati e un import a mano può caricare una seconda copia dello store, con un orologio suo.

### Ricarica a caldo e scena 3D

La ricarica a caldo smonta e rimonta gli effetti dei componenti senza ricostruire la scena. Chi possiede risorse della GPU (geometrie, texture) non deve liberarle nella pulizia di un effetto se possono essere ancora a schermo: `StaticBatch` le libera un giro dopo, e solo se nessuno le ha riprese. Se dopo una modifica un mecha sparisce, ricarica la finestra (`Ctrl+R`) e guarda lì.

### Cose utili da ispezionare

```js
// stato completo
JSON.parse(localStorage.getItem('aegis-hangar-state-v1'))

// build salvate
JSON.parse(localStorage.getItem('aegis.mechbay.builds.v1') ?? '{}')

// qualità
localStorage.getItem('aegis.mechbay.quality.v1')

// renderer WebGL
document.querySelector('canvas').getContext('webgl2')
  .getParameter(ext.UNMASKED_RENDERER_WEBGL)
```

## 6. Aggiungere una funzionalità

### Esempio: nuovo tasto/scorciatoia

1. Aggiungi il caso in `useKeyboardShortcuts` (`src/App.tsx`).
2. Aggiungi l'azione allo store se non esiste.
3. Aggiorna `HelpOverlay`.
4. Verifica che il focus su input testuali continui a bloccare la scorciatoia.

### Esempio: nuova statistica

1. Campo in `BuildStats` (`src/types/mecha.ts`).
2. Calcolo in `computeBuildStats` (`src/lib/stats.ts`).
3. Eventuale warning con severità.
4. Visualizzazione in `BuildPanel`/`TestPanel`.
5. Se influenza la fisica, usalo nel modulo di `src/sim` che gli compete.

### Esempio: nuova arma

1. Oggetto in `WEAPON_PARTS` (o `TITAN_WEAPONS`, con `mechClass: 'titan'`) con `visual` esistente (`rail`, `gatling`, `missile`, `plasma`, `blade`, `cannon`, `laser`, `mortar`).
2. Verifica danno, cadenza, massa del proiettile e velocità alla volata rispetto alle altre armi: il rinculo ne deriva.
3. Prova equipaggiamento su spalla e mano.
4. Prova una volata: il bersaglio deve perdere HP in modo plausibile.

### Esempio: nuovo tipo di gamba

1. Estendi `LegType` in `types/mecha.ts`.
2. Aggiungi il modello in `LegsModel.tsx`.
3. Aggiungi geometria e pad in `src/sim/rig.ts`, masse e collider in `src/sim/massModel.ts`, schiacciamento nominale in `src/sim/suspension.ts`.
4. Verifica spawn, stabilità, recinto e stress test.

## 7. Packaging

```bash
npm run dist
```

Fa la build e crea con electron-builder i pacchetti del sistema su cui gira; la configurazione è nel campo `build` di `package.json`. Su Windows `release/Mech-Simulator-Setup.exe` (installer) e `release/Mech-Simulator-Portable.exe` (si avvia senza installare); su macOS `release/Mech-Simulator-mac-arm64.dmg` e `-x64.dmg`, con firma locale (ad hoc: `mac.identity` è `-`); su Linux `release/Mech-Simulator.AppImage`. I pacchetti di un sistema si costruiscono solo su quel sistema: per tutti e tre c'è il flusso di pubblicazione. `release/win-unpacked/` contiene l'app già pronta, per provarla senza installarla. Nel pacchetto entra solo `out/`: le librerie sono già dentro il bundle del renderer.

- **Pubblicare una versione**: aggiorna `version` in `package.json` (`npm version 1.2.0 --no-git-tag-version`) e il changelog, fai il commit, poi `git tag v1.2.0` e `git push origin v1.2.0`. Il flusso `.github/workflows/release.yml` prova e costruisce su Windows, macOS e Linux, poi allega tutto a una sola Release. Prima di taggare una versione vedi [Prima di taggare una versione](#prima-di-taggare-una-versione): il flusso si ferma se la chiave pubblica o la pagina di acquisto sono ancora vuote (`node tools/licenze/controlla-rilascio.mjs`). Per provarlo senza pubblicare basta inviare un ramo che comincia per `ci/`: costruisce i tre pacchetti e si ferma lì. I nomi dei file non cambiano, così i collegamenti `releases/latest/download/…` portano sempre all'ultima.
- **Icona**: il disegno è `build/icon.svg` (monogramma M in un esagono, blu notte, neutro e ambra: nessuna immagine copiata). `npx electron tools/icona/genera.mjs` lo rasterizza con Electron, senza librerie in più, e riscrive `build/icon.png` (1024 × 1024, da cui electron-builder ricava `.icns` per macOS e le icone Linux) e `build/icon.ico` (16, 24, 32, 48, 64, 128 e 256 px, usato da Windows per l'installatore, il portatile e la barra delle applicazioni). Per cambiare l'icona si modifica l'SVG e si rilancia il comando; per provare una bozza senza toccare `build/`: `npx electron tools/icona/genera.mjs bozza.svg cartella/`, che salva anche `icon-16.png`, `icon-32.png` e `icon-256.png` per confrontarle.
- **Firma**: senza certificato electron-builder la salta e Windows mostra l'avviso di SmartScreen. Non è un virus: è la mancanza di un editore verificato, e dal codice non si può togliere. Un certificato fatto in casa non serve, perché Windows non lo riconosce. Le strade, a dicembre 2026:
  - **Microsoft Store**: registrazione gratuita per i privati, firma Microsoft, nessun avviso. Serve un account sviluppatore personale e un pacchetto MSIX (destinazione `appx` di electron-builder, con i dati che dà il Partner Center).
  - **SignPath Foundation**: firma gratuita per progetti open source come questo, previa domanda. L'editore mostrato è la fondazione. Con un certificato nuovo l'avviso può restare finché i download non costruiscono reputazione.
  - **Certificato comprato** da un'autorità riconosciuta: si mettono `CSC_LINK` (il `.pfx` in base64) e `CSC_KEY_PASSWORD` fra i *secret* del repository e il flusso firma da solo. Vale la stessa riserva sulla reputazione.
  - Azure Artifact Signing per i privati è aperto solo in USA e Canada.

  In locale bastano le stesse due variabili nell'ambiente prima di `npm run dist`. Non metterle mai nel repository.
- **Aggiornamenti automatici**: `electron/updates.ts`, con `electron-updater`. Il simulatore installato legge `latest.yml` dall'ultima Release: se nella Release manca quel file nessuno riceve l'aggiornamento, perciò il flusso lo allega insieme a `Mech-Simulator-Setup.exe.blockmap` (serve a scaricare solo le parti cambiate). `electron-updater` sta fra le `devDependencies` perché finisce dentro `out/main`. `appId` in `package.json` e il nome in `setAppUserModelId` devono restare uguali, o Windows non mostra le notifiche. In sviluppo il controllo è spento. L'AppImage si aggiorna allo stesso modo leggendo `latest-linux.yml`. Su macOS l'aggiornamento automatico chiede un'app firmata con un certificato Apple Developer: senza, il simulatore avvisa e apre la pagina di download, come la versione portatile.

## 8. Licenza (prova e chiavi)

Il simulatore si prova 7 giorni dal primo avvio (`GIORNI_PROVA`), poi chiede una chiave di licenza. La chiave è un testo `MECH-<dati>.<firma>`: i dati (`id`, data di rilascio, email facoltativa) sono in base64url e leggibili da chiunque, la firma è Ed25519. Il programma la verifica da solo con la chiave pubblica incorporata in `electron/chiavePubblica.ts`: serve l'app, non la rete. La logica del tempo è in `src/lib/licenza.ts` (pura, provata da `tests/licenza.test.ts`); firma, verifica e file di stato in `electron/licenza.ts`; la finestra li interroga con i messaggi `licenza:stato` e `licenza:attiva` (`electron/main.ts`, `electron/preload.ts`). A prova finita `LicenzaScreen` copre il simulatore, le scorciatoie si fermano e `requestMission` rifiuta la partenza; in Opzioni → *Partite* c'è la riga *Licenza* (solo nell'app, non nell'anteprima del browser; il blocco si applica alla partenza, quindi una missione già iniziata non viene fermata). Nel browser di sviluppo (`window.aegis` assente) il controllo non esiste. In sviluppo (`npm run dev`, `npm start`: app non impacchettata) la licenza è finta: `licenza:stato` risponde sempre «prova, 7 giorni» senza leggere né scrivere `licenza.json`, quindi la copia di sviluppo non si blocca mai e non serve cancellare nulla (neanche per le misure di fps). Per provare la licenza vera da sviluppo si avvia con la variabile `MECH_LICENZA=1` (PowerShell: `$env:MECH_LICENZA='1'; npm run dev`): allora valgono prova, chiavi e blocco, con il file nella cartella dei dati `aegis-mechbay`, che si cancella per ricominciare. Nelle build impacchettate vale sempre la logica vera. Il testo della chiave che la finestra manda al processo principale è limitato a `LUNGHEZZA_MASSIMA_CHIAVE` (4096) caratteri: oltre, la risposta è `formato` senza leggere il file. Mentre la schermata di blocco è sopra, l'orologio simulato dell'azienda non avanza.

### Prima della prima uscita: la coppia di chiavi

```bash
node tools/licenze/emetti.mjs --genera
```

Crea `.licenze-segrete/privata.pem` e riscrive `electron/chiavePubblica.ts` con la chiave pubblica. **Va fatto una volta, prima della prima Release, e il file `electron/chiavePubblica.ts` va registrato nel repository**: finché contiene il segnaposto vuoto nessuna chiave risulta valida, e un'app costruita così non si sblocca più dopo la prova. Se `privata.pem` esiste già lo strumento si rifiuta; `--forza` la sostituisce e rende non valide tutte le chiavi già emesse.

**Subito dopo, prima di emettere qualsiasi chiave, fai una copia offline di `.licenze-segrete/privata.pem`** (supporto fuori dal computer o gestore di password): è l'unico esemplare, e se si perde le chiavi già vendute restano valide ma non se ne possono emettere altre.

### Prima di taggare una versione

Genera la coppia (sopra), registra `electron/chiavePubblica.ts` e imposta `PAGINA_ACQUISTO` in `src/lib/licenza.ts`; il rilascio si ferma altrimenti. Il flusso `.github/workflows/release.yml` lancia, sulle etichette `v*`, `node tools/licenze/controlla-rilascio.mjs`, che fallisce con un messaggio se `CHIAVE_PUBBLICA_PEM` o `PAGINA_ACQUISTO` sono vuote: un'app costruita così, spinta dall'aggiornamento automatico a tutti gli installati, dopo 7 giorni li bloccherebbe senza via d'uscita. Lo stesso comando si può lanciare a mano prima di taggare (esce con 0 e una riga se va bene, con 1 e l'elenco dei problemi altrimenti).

### Emettere una chiave

```bash
node tools/licenze/emetti.mjs --id cliente-0001 --email nome@esempio.it
```

Stampa la chiave da consegnare (`--email` è facoltativa; `--id` è l'etichetta con cui la riconosci). Lo strumento compila `electron/licenza.ts` al volo, quindi serve `npm install`; prima di stampare riverifica la chiave e avverte se la pubblica in `electron/chiavePubblica.ts` non corrisponde alla privata che ha firmato, perché il programma la rifiuterebbe. In quel caso **non stampa la chiave ed esce con errore**; `--forza` la stampa comunque dopo l'avviso.

### La chiave privata

`.licenze-segrete/privata.pem` **non va mai nel repository** (la cartella è in `.gitignore`) **né condivisa**: chi la ha emette licenze. Non va nemmeno persa: senza di lei non si possono emettere altre chiavi valide per quella pubblica, e rifare la coppia rende non valide le chiavi già vendute. Tienine una copia fuori dal computer (un supporto offline o un gestore di password).

### Provare con una coppia usa e getta

`--genera` riscrive `electron/chiavePubblica.ts` anche con `--cartella`. **Prima registra (commit) la chiave pubblica vera**: altrimenti il `git checkout --` finale riporta il segnaposto vuoto e la chiave pubblica vera si perde. Non fare mai la prova con lavoro sulla chiave vera non registrato. Per provare senza toccare la coppia vera:

```bash
node tools/licenze/emetti.mjs --genera --cartella C:/temp/prova-licenze
node tools/licenze/emetti.mjs --id prova --cartella C:/temp/prova-licenze
# ...avvia l'app con MECH_LICENZA=1 (npm run dev), incolla la chiave e prova...
git checkout -- electron/chiavePubblica.ts
```

L'ultimo comando rimette la chiave pubblica registrata nel repository: il segnaposto vuoto prima della coppia vera, poi quella vera. Non registrare mai il file con la chiave usa e getta. Finita la prova cancella anche il `licenza.json` usa e getta dalla cartella dei dati dell'app (contiene la chiave attivata con la coppia di prova), e non costruire mai una Release prima di aver ripristinato il file. Per vedere la schermata di prova finita (sempre con `MECH_LICENZA=1`) basta ritoccare `primoAvvio` in `licenza.json` (millisecondi, più vecchio di 7 giorni) ed eventualmente cancellare `chiave`; per ricominciare la prova si cancella il file. Dove sta e cosa contiene: [dati-e-catalogo.md](dati-e-catalogo.md#licenza--licenzajson).

### Il controllo online è spento

`CONTROLLO_ONLINE_ATTIVO` in `src/lib/licenza.ts` è `false`. Acceso, una chiave varrebbe `GIORNI_SENZA_RETE` (30) giorni dall'ultimo controllo riuscito e poi darebbe lo stato `da-verificare`. Non va acceso finché non c'è un server che faccia quel controllo: oggi nulla aggiorna `ultimoControllo` dopo l'attivazione e nulla imposta `revocata`, quindi chi ha pagato si ritroverebbe bloccato da un server che non c'è. Tenerlo spento significa che una chiave valida non scade e non si può revocare. I 30 giorni si contano con l'ora vera del computer, non con la più alta mai vista: un solo avvio con l'orologio molto avanti non lascia bloccato chi ha pagato (provato in `tests/licenza.test.ts`); in cambio, chi riporta indietro l'orologio guadagna tempo senza rete, finché non si collega. `PAGINA_ACQUISTO` è vuota: finché lo è, la schermata non mostra il pulsante *Acquista*.

### Limiti noti

- Cancellando `licenza.json` la prova riparte da oggi, e una chiave già attivata va reinserita: il file non è protetto, è un limite accettato.
- Un solo avvio con l'orologio molto avanti scrive `ultimoVisto` nel futuro; il tempo non torna indietro, quindi la prova scade per sempre (con una chiave attivata lo stato resta *attiva*, il controllo online essendo spento). Si rimedia cancellando il file.
- Lo stato si legge solo all'avvio: una prova che scade mentre il simulatore è aperto non lo ferma; il blocco arriva al prossimo avvio.
- La licenza è del file, non del computer: la stessa chiave si incolla su quanti computer si vuole. Niente blocchi invasivi, per scelta.

## 9. Checklist prima di un commit

```bash
npm run typecheck
npm run build
```

Poi, in app:

- [ ] boot completato senza errori in console;
- [ ] l'app si apre in panoramica; cambio baia `1`–`6`, Titan compresa;
- [ ] equipaggiamento con clic e drag & drop;
- [ ] ricerca e categorie dell'Arsenale;
- [ ] diagnostica aggiornata (carico, potenza, baricentro);
- [ ] salva/carica/reset;
- [ ] avvio test, fuoco, stress, reset target, stop test;
- [ ] cambio baia durante il test → interruzione pulita;
- [ ] vista panoramica e ritorno;
- [ ] collaudo: la scena passa alla città e torna all'hangar al termine, gli altri mecha ricompaiono;
- [ ] produzione di un modulo dall'arsenale: materiali e crediti scendono, *Avanti di 12 ore* (premuto quanto serve) lo completa e lo monta;
- [ ] mecha senza armi: compare il segnale rosso di divieto, sparisce montando un'arma;
- [ ] qualità auto / alta / bassa;
- [ ] guida `H` e chiusura `Esc`;
- [ ] nessuna eccezione in console;
- [ ] 60 fps in panoramica, in baia e durante il fuoco, a finestra visibile.

## 10. Roadmap tecnica

Idee coerenti con l'architettura attuale, in ordine di rapporto valore/costo:

1. **Altri test automatici** (oggi in `tests/`) per `computeBuildStats`, `bayLocalToWorld` e classificazione GPU.
2. **Proiettili fisici opzionali**: corpi Rapier a massa ridotta per urti con pareti e bersaglio.
3. **Suoni di allarme** per le build critiche.
4. **Firma del codice** e pacchetti per macOS e Linux.
5. **Localizzazione** IT/EN con un dizionario centralizzato.
6. **Accessibilità**: focus visibile, navigazione da tastiera completa, riduzione del motion.
7. **Modalità sfida**: budget di costo/massa e obiettivi di collaudo.

## 11. Licenza del repository e contributi

Licenza MIT (vedi [LICENSE](../LICENSE)). Prima di una PR: typecheck, build e checklist sopra. Vedi [CONTRIBUTING.md](../CONTRIBUTING.md).
