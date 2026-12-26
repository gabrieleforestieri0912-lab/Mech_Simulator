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

**Controllo automatico** (`.github/workflows/ci.yml`): a ogni push su `main` e a ogni richiesta di unione, su Windows, esegue `npm ci`, `npm run typecheck`, `npm test`, `npx electron-vite build` e il controllo dei tipi di `server/` e `licenze-server/`. Un push nuovo sullo stesso ramo ferma quello vecchio. Non pubblica nulla: i pacchetti restano di `release.yml`.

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
| mappa della missione, depositi, bersagli | `src/field/fieldMap.ts`, `FieldMap.tsx`, `kit.ts`; modelli in `tools/modelli/blender/arredi.py` |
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
| capannone e segnaletica | `tools/modelli/blender/hangar.py`, `HangarEnvironment.tsx`, `hangarModel.ts` |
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

1. Oggetto in `WEAPON_PARTS` (o `TITAN_WEAPONS`, con `mechClass: 'titan'`) con un `kit` (castello, canna, bocca, alimentazione, ottica: `WeaponKit` in `src/types/mecha.ts`).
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

Fa la build, rigenera `THIRD-PARTY-NOTICES.txt` e crea con electron-builder i pacchetti del sistema su cui gira; la configurazione è nel campo `build` di `package.json`, più `tools/rilascio/electron-builder.config.cjs`, che vi aggiunge la firma quando nell'ambiente ci sono i segreti giusti (vedi [Firma del codice](#firma-del-codice)). Su Windows `release/Mech-Simulator-Setup.exe` (installer) e `release/Mech-Simulator-Portable.exe` (si avvia senza installare); su macOS `release/Mech-Simulator-mac-arm64.dmg` e `-x64.dmg`, con firma locale (ad hoc) se manca il certificato Apple; su Linux `release/Mech-Simulator.AppImage`. I pacchetti di un sistema si costruiscono solo su quel sistema: per tutti e tre c'è il flusso di pubblicazione. `release/win-unpacked/` contiene l'app già pronta, per provarla senza installarla. Nel pacchetto entrano solo `out/main`, `out/preload` e `out/renderer` (non i file delle prove): le librerie sono già dentro il bundle del renderer. Accanto all'app, in `resources/`, finiscono `LICENSE.txt` e `THIRD-PARTY-NOTICES.txt`.

- **Icona**: il disegno è `build/icon.svg` (monogramma M in un esagono, blu notte, neutro e ambra: nessuna immagine copiata). `npx electron tools/icona/genera.mjs` lo rasterizza con Electron, senza librerie in più, e riscrive `build/icon.png` (1024 × 1024, da cui electron-builder ricava `.icns` per macOS e le icone Linux) e `build/icon.ico` (16, 24, 32, 48, 64, 128 e 256 px, usato da Windows per l'installatore, il portatile e la barra delle applicazioni). Per cambiare l'icona si modifica l'SVG e si rilancia il comando; per provare una bozza senza toccare `build/`: `npx electron tools/icona/genera.mjs bozza.svg cartella/`, che salva anche `icon-16.png`, `icon-32.png` e `icon-256.png` per confrontarle.
- **Componenti di terzi**: `node tools/licenze-terze/genera.mjs` (anche `npm run licenze-terze`, e dentro `npm run dist`) riscrive `THIRD-PARTY-NOTICES.txt` leggendo da `node_modules` le licenze delle dipendenze di produzione e di `electron-updater` (che finisce in `out/main`) con tutte le loro dipendenze, più i crediti di `src/assets/models/CREDITS.md` e `src/assets/sounds/CREDITS.md`. Lavora solo sui file del disco, senza rete, e l'uscita è sempre la stessa a parità di dipendenze: il file si registra nel repository. Se una dipendenza nuova non dichiara la licenza lo strumento esce con errore: la si controlla a mano e, se serve, si aggiunge a `LICENZE_A_MANO` nello script (oggi solo `@react-three/rapier`, il cui `package.json` non la dichiara: il repository del progetto è MIT, da ricontrollare).

### Cosa cambia nell'app impacchettata

La finestra ha `sandbox: true`, isolamento del contesto e nessun Node nella pagina. Le regole stanno in `electron/guscio.ts` (provate da `tests/guscio.test.ts`).

| Cosa | Con `npm run dev` / `npm start` | Nel pacchetto |
| --- | --- | --- |
| Menu dell'applicazione | quello di Electron | nessuno; su macOS solo il menu dell'app e «Modifica» (Cmd+Q, copia, incolla) |
| Strumenti di sviluppo | sì | no (`devTools: false`) |
| Ricarica e zoom (`F5`, `Ctrl/Cmd` + `R`, `+`, `-`, `0`) | sì | bloccati: una ricarica farebbe perdere la missione. `F11` resta |
| Content-Security-Policy | tolta dal server di sviluppo (`npm run dev`) | quella di `src/index.html` |

Valgono sempre, anche in sviluppo:

- **Permessi web** negati tutti, tranne aggancio del puntatore, schermo intero e «copia» (`PERMESSI_AMMESSI`).
- **Canali IPC**: rispondono solo al riquadro principale della finestra, alla pagina dell'app (`electron/mittente.ts`; il controllo avvolge `ipcMain.handle` in `main.ts`, quindi un canale nuovo lo eredita).
- **Collegamenti esterni**: si aprono solo i siti di `HOST_ESTERNI`. Un collegamento a un sito nuovo va aggiunto lì, o il clic non fa nulla.
- **Politica dei contenuti**: un server, un carattere o un worker da un indirizzo nuovo va aggiunto alla politica in `src/index.html`. In particolare il server delle stanze: cambiando `PUBLIC_RELAY` (o costruendo con `VITE_RELAY_URL`) va cambiato anche `connect-src`.
- **Errori dell'aggiornamento**: in `errori.log`, righe `[aggiornamenti]`.

### Pubblicare le versioni e gli aggiornamenti

**Chi sta dove.** Tre cose diverse, tre posti:

| Cosa | Dove | Visibilità |
| --- | --- | --- |
| Il codice | `gabrieleforestieri0912-lab/Mech_Simulator` | pubblico oggi, privato più avanti |
| Gli installatori e il file degli aggiornamenti (`latest.yml`) | `gabrieleforestieri0912-lab/mech-simulator-releases` (solo Release e un README) | sempre pubblico |
| Il sito e le chiavi | altrove (`sito/`, `licenze-server/`) | non qui |

Il simulatore installato legge gli aggiornamenti da un solo indirizzo, scritto dentro l'installatore al momento della costruzione (`resources/app-update.yml`, ricavato da `build.publish` in `package.json`), e con un repository pubblico non gli serve alcun token. `DOWNLOAD_PAGE` in `electron/updates.ts` è la pagina che aprono le versioni che avvisano soltanto (portatile, macOS, Linux senza AppImage); deve coincidere con `build.publish`, e `node tools/rilascio/controlla-rilascio.mjs` (lanciato dal flusso sulle etichette `v*`) lo verifica.

**Il problema della transizione.** I simulatori installati fino alla 1.11.0 hanno scritto dentro di sé l'indirizzo del repository del codice: leggono sempre l'ultima Release di *quel* repository, e solo quella. Se il codice diventasse privato, o se le Release nuove comparissero solo nel repository dei pacchetti, nessuno di loro vedrebbe più alcun aggiornamento. La soluzione è passare da una versione ponte, la **1.12.0**:

1. la 1.12.0 si pubblica su **entrambi** i repository, con gli stessi file. Quella nel repository del codice (ancora pubblico) è l'unica che i simulatori fino alla 1.11.0 possono vedere: la trovano, la scaricano e la installano;
2. la 1.12.0 contiene `build.publish` puntato al repository dei pacchetti: da quel momento cerca gli aggiornamenti là;
3. dalla 1.12.1 in poi si pubblica **solo** nel repository dei pacchetti;
4. passato il tempo perché gli utenti abbiano ricevuto la 1.12.0 (**almeno 2–4 settimane**: il simulatore controlla all'avvio e ogni 4 ore, ma chi non lo apre in quel periodo resta indietro) il titolare può rendere privato il repository del codice. Chi è ancora sulla 1.11.0 o precedente smette di ricevere aggiornamenti senza errori visibili, e deve scaricare a mano la versione nuova dal repository dei pacchetti: scrivilo nel sito e nel README di quel repository.

Il flusso `.github/workflows/release.yml` fa tutto questo da solo sulle etichette `v*`: il job `release` pubblica nel repository dei pacchetti (ogni versione), il job `transizione` pubblica anche in questo repository **solo se l'etichetta è `v1.12.0`**. Il job `transizione` è un blocco a parte, con il proprio `GITHUB_TOKEN`: dopo la transizione si cancella dal file.

#### Creare il segreto `RELEASES_TOKEN` (una volta)

Il `GITHUB_TOKEN` di un flusso scrive solo nel repository in cui gira: per pubblicare nel repository dei pacchetti serve un token personale a grana fine, creato dal titolare dell'account.

1. GitHub → foto del profilo → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*.
2. *Token name*: `mech-simulator-releases (flusso di rilascio)`. *Resource owner*: `gabrieleforestieri0912-lab`. *Expiration*: la più lunga che accetti (massimo un anno): segna la scadenza in calendario, perché alla scadenza il flusso si ferma con l'errore «Manca il segreto RELEASES_TOKEN» o con un 401.
3. *Repository access* → **Only select repositories** → solo `mech-simulator-releases`. Mai «All repositories».
4. *Permissions* → *Repository permissions* → **Contents: Read and write**. Nient'altro (*Metadata: Read-only* viene aggiunto da solo).
5. *Generate token* e copia subito il valore (si vede una volta sola).
6. Nel repository del codice: *Settings* → *Secrets and variables* → *Actions* → *New repository secret*, nome esatto **`RELEASES_TOKEN`**, incolla il valore. Da riga di comando: `gh secret set RELEASES_TOKEN --repo gabrieleforestieri0912-lab/Mech_Simulator` (chiede il valore, che non resta nella cronologia della shell).

Il token non va mai nel repository né in un messaggio. Se si perde o trapela: *Settings* → *Developer settings* → *Fine-grained tokens* → *Revoke*, ne crei uno nuovo e rifai il punto 6.

#### Gli altri segreti del flusso (tutti facoltativi)

Ogni segreto assente vuol dire «quella firma non c'è»: il flusso non si rompe mai. I nomi, in *Settings → Secrets and variables → Actions*:

| Segreto | A cosa serve |
| --- | --- |
| `RELEASES_TOKEN` | **obbligatorio per pubblicare**: scrive nel repository dei pacchetti |
| `CSC_LINK`, `CSC_KEY_PASSWORD` | certificato di firma di Windows (`.pfx` in base64 e la sua password) |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`, `AZURE_SIGNING_PUBLISHER` | firma di Windows con Azure Artifact Signing (alternativa al `.pfx`; se ci sono tutti e sette vince lei) |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | certificato «Developer ID Application» di Apple (`.p12` in base64 e la sua password) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | notarizzazione di macOS (servono tutti e tre, oltre al certificato) |

I segreti del certificato Mac hanno il prefisso `MAC_` perché `CSC_LINK` e `CSC_KEY_PASSWORD` sono già quelli di Windows e i due certificati sono file diversi; il flusso li passa a electron-builder con i nomi giusti.

#### Prima di taggare la 1.12.0

Sul ramo `main`, con tutto già unito:

1. `LICENSE`: contiene il nome del titolare del copyright (il controllo di rilascio si ferma se torna `[DA COMPILARE]`).
2. Chiave pubblica e pagina di acquisto: vedi [Prima di taggare una versione](#prima-di-taggare-una-versione) (`node tools/licenze/controlla-rilascio.mjs`).
3. `node tools/rilascio/controlla-rilascio.mjs` esce con 0 (licenza compilata, `build.publish` e `DOWNLOAD_PAGE` sul repository dei pacchetti).
4. `RELEASES_TOKEN` creato (sopra). Se manca o non scrive, il job `release` si ferma con un errore chiaro, ma solo dopo aver costruito tutto: meglio averlo prima.
5. `npm run typecheck`, `npm test`, `npm run build` verdi; `package.json` ha `version` `1.12.0` e il changelog ha la sezione `[1.12.0]`.
6. Prova generale degli aggiornamenti in locale, senza GitHub (vedi [Provare gli aggiornamenti](#provare-gli-aggiornamenti)): conviene farla prima, perché una volta pubblicata la 1.12.0 i simulatori con la 1.11.0 la scaricano da soli entro poche ore.

#### Pubblicare la 1.12.0, passo per passo

```bash
git checkout main && git pull
git tag v1.12.0
git push origin v1.12.0
```

Il flusso parte da solo: costruisce Windows, macOS e Linux, prepara impronte e note, poi i job `release` e `transizione` creano ciascuno la Release `v1.12.0`, nel proprio repository. Si segue con `gh run watch --repo gabrieleforestieri0912-lab/Mech_Simulator` o dalla scheda *Actions*. Per provare tutto senza pubblicare nulla: un ramo che comincia per `ci/` costruisce i tre pacchetti e si ferma lì.

Controlli a pubblicazione fatta (devono rispondere uguale sui due repository):

```bash
gh release view v1.12.0 --repo gabrieleforestieri0912-lab/mech-simulator-releases --json assets --jq '.assets[].name'
gh release view v1.12.0 --repo gabrieleforestieri0912-lab/Mech_Simulator --json assets --jq '.assets[].name'
# Dovrebbero esserci: Mech-Simulator-Setup.exe, -Portable.exe, -mac-arm64.dmg, -mac-x64.dmg, .AppImage,
# SHA256SUMS.txt, latest.yml, Mech-Simulator-Setup.exe.blockmap, latest-linux.yml

# Il file che i simulatori leggono, e che sia lo stesso nei due posti:
curl -sL https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/latest.yml
curl -sL https://github.com/gabrieleforestieri0912-lab/Mech_Simulator/releases/latest/download/latest.yml
```

Se il job `transizione` fallisce (o il flusso non c'è), si copia a mano la Release dal repository dei pacchetti a quello del codice. Serve `gh` con un accesso che scriva in entrambi (`gh auth login`):

```bash
mkdir pacchetti-1.12.0 && cd pacchetti-1.12.0
gh release download v1.12.0 --repo gabrieleforestieri0912-lab/mech-simulator-releases
gh release view v1.12.0 --repo gabrieleforestieri0912-lab/mech-simulator-releases --json body --jq .body > note.md
GH_TOKEN=$(gh auth token) bash ../tools/rilascio/pubblica-release.sh gabrieleforestieri0912-lab/Mech_Simulator v1.12.0 .
```

Lo stesso script, con l'altro repository, serve a rimettere una Release nel repository dei pacchetti. Se la Release esiste già, sostituisce i file invece di fallire. Per pubblicare tutto a mano senza il flusso: `npm run dist` su ognuno dei tre sistemi, poi lo stesso script (servono anche `SHA256SUMS.txt` e `note.md`).

#### Dopo la 1.12.0

- Le versioni successive: aggiorna `version` (`npm version 1.12.1 --no-git-tag-version`) e il changelog, commit, poi `git tag v1.12.1 && git push origin v1.12.1`. Va solo nel repository dei pacchetti (il job `transizione` si salta perché l'etichetta non è `v1.12.0`). I nomi dei file non cambiano, così i collegamenti `releases/latest/download/…` portano sempre all'ultima.
- **Togliere la transizione e chiudere il codice**, non prima di 2–4 settimane: da GitHub non si vede quanti utenti hanno aggiornato (il simulatore non manda nulla), ma `gh api repos/gabrieleforestieri0912-lab/Mech_Simulator/releases --jq '.[] | {tag_name, scaricamenti: [.assets[] | {name, download_count}]}'` mostra i download di ogni file e dà un'idea di come sta andando.
  1. Cancella il job `transizione` da `.github/workflows/release.yml`. Il `README.md` va già bene: i collegamenti di download puntano al repository dei pacchetti.
  2. Aggiorna `homepage` e `bugs` in `package.json` (puntano ancora al repository del codice) con il sito del progetto.
  3. Solo allora, da GitHub: repository del codice → *Settings* → *Danger Zone* → *Change visibility* → *Make private*; oppure `gh repo edit gabrieleforestieri0912-lab/Mech_Simulator --visibility private --accept-visibility-change-consequences`. Resta pubblico, per sempre, quello che altri hanno già copiato (fork, cloni) della parte MIT fino alla 1.11.0: non si può ritirare, ed è previsto da [LICENSE-MIT-fino-alla-1.11.0.txt](../LICENSE-MIT-fino-alla-1.11.0.txt). Le Actions di un repository privato consumano i minuti inclusi nel piano (su GitHub un minuto di Windows vale 2, uno di macOS 10): una Release sui tre sistemi ne usa un paio di centinaia, da confrontare con la quota del piano.
  4. Il `RELEASES_TOKEN` continua a funzionare: il repository dei pacchetti resta pubblico.

#### Provare gli aggiornamenti

Il simulatore controlla solo quando è impacchettato (in sviluppo l'aggiornamento è spento) e ignora le pre-release: le prove si fanno con gli installatori veri, su un Windows pulito (una macchina virtuale con un'istantanea da ripristinare, o un secondo computer), mai sul computer di sviluppo con i dati veri in `%APPDATA%\aegis-mechbay`.

**Prova generale locale, prima di pubblicare (meccanismo, non GitHub).** Costruisci due versioni con un indirizzo di prova al posto di GitHub e servile da una cartella:

```bash
# 1. installatore «vecchio» (1.12.0), che cerca gli aggiornamenti in locale invece che su GitHub
PROVA_AGGIORNAMENTI_URL=http://localhost:8080/ npx electron-builder --config tools/rilascio/electron-builder.config.cjs --win nsis --publish never -c.directories.output=release/vecchio
# 2. alza `version` in package.json a 1.12.1 (poi rimettila!) e rifai la costruzione in release/nuovo
PROVA_AGGIORNAMENTI_URL=http://localhost:8080/ npx electron-builder --config tools/rilascio/electron-builder.config.cjs --win nsis --publish never -c.directories.output=release/nuovo
# 3. servi release/nuovo (Setup.exe, .blockmap, latest.yml) su http://localhost:8080 con un server di file qualsiasi,
#    ad esempio `python -m http.server 8080` dentro quella cartella
```

`PROVA_AGGIORNAMENTI_URL` è letta solo da `tools/rilascio/electron-builder.config.cjs` e il flusso di rilascio non la imposta mai. Installa quello vecchio sulla macchina pulita (se `localhost` non è raggiungibile da lì, usa l'indirizzo del computer con il server al posto di `localhost`, sia nella costruzione sia nell'indirizzo) e controlla che compaia l'avviso della versione nuova, che «Aggiorna» la installi e riapra il simulatore, e che la partita salvata resti. Non cambia nulla nel repository: `release/` è ignorata da git; ricordati solo di rimettere `version`.

**Prova 1.11.0 → 1.12.0 (la transizione vera).** Subito dopo la pubblicazione (le versioni vecchie controllano entro 4 ore, e all'avvio):

1. Sulla macchina pulita installa la 1.11.0 dal repository del codice: `gh release download v1.11.0 --repo gabrieleforestieri0912-lab/Mech_Simulator --pattern Mech-Simulator-Setup.exe`, poi eseguilo. Avvialo e crea una partita salvata.
2. Riavvia il simulatore (ogni avvio controlla): entro qualche minuto compare la notifica *Mech Simulator 1.12.0 è disponibile* e il pulsante *Aggiorna* in alto. Il file scaricato sta in `%LOCALAPPDATA%\aegis-mechbay-updater\pending`.
3. *Aggiorna* (o chiudi il simulatore): si installa in silenzio e il simulatore riparte. Controlla la versione in Opzioni e che la partita ci sia ancora.
4. Controlla l'indirizzo scritto nel nuovo: `type "%LOCALAPPDATA%\Programs\Mech Simulator\resources\app-update.yml"` deve dire `repo: mech-simulator-releases`. Se dice `Mech_Simulator`, la 1.12.0 è sbagliata: vedi il ripristino qui sotto.

**Prova 1.12.0 → versione successiva.** Con la 1.12.0 installata (dall'aggiornamento di sopra o da zero) pubblica la 1.12.1 (anche una prova: un cambio da niente, `git tag v1.12.1`): deve comparire sullo stesso percorso, scaricata dal repository dei pacchetti, con la 1.12.1 che si installa e riparte. Con la 1.12.1 solo nel repository dei pacchetti e non nell'altro si vede anche che la strada nuova funziona da sola.

Portatile, macOS e Linux fuori da AppImage avvisano soltanto: la notifica (o *Aggiorna*) apre `DOWNLOAD_PAGE`, che deve portare alle Release del repository dei pacchetti.

#### Ripristino (se qualcosa va storto)

- **Una Release difettosa prima che gli utenti l'abbiano scaricata**: nascondila subito. `gh release edit v1.12.0 --prerelease --repo <repository>` la toglie da `releases/latest` (e quindi dagli aggiornamenti: `electron-updater` ignora le pre-release), `gh release delete v1.12.0 --repo <repository> --cleanup-tag` la cancella del tutto. Si fa su entrambi i repository.
- **Dopo che alcuni hanno già scaricato la versione difettosa**: il simulatore non torna indietro da solo (non scende mai di versione). Si pubblica una versione corretta con un numero più alto (1.12.1): chi ha installato quella difettosa la riceve al prossimo controllo.
- **La 1.12.0 uscita con l'indirizzo degli aggiornamenti sbagliato** (cioè `app-update.yml` che non dice `mech-simulator-releases`): quei simulatori cercano ancora nel repository del codice, quindi funzionano solo finché resta pubblico e riceve le Release. Rimedio: pubblica la 1.12.1 corretta in **entrambi** i repository (estendi a quell'etichetta la condizione del job `transizione`) e **non rendere privato il codice** finché la prova 1.11.0 → 1.12.0 qui sopra non ha confermato l'indirizzo. `tools/rilascio/controlla-rilascio.mjs` lo verifica già prima della costruzione.
- **Il token `RELEASES_TOKEN` trapelato o scaduto**: revocalo e ricrealo (sopra); le Release già pubblicate non cambiano.
- **Il flusso si ferma a metà**: riprova (`gh run rerun --failed`); lo script di pubblicazione sostituisce i file di una Release già creata invece di fallire.

### Firma del codice

La firma è pronta ma spenta: si accende quando nell'ambiente di `npm run dist` (le variabili sono gli stessi segreti del flusso, vedi sopra) ci sono i dati giusti. La scelta la fa `tools/rilascio/electron-builder.config.cjs`, che riscrive il campo `build` di `package.json` per quel sistema e scrive in console cosa ha deciso. Senza segreti il risultato è quello di sempre; `node tools/rilascio/electron-builder.config.cjs` mostra la scelta per l'ambiente di adesso senza costruire nulla. I segreti non vanno mai nel repository. Non si è potuto provare una firma vera: non ci sono certificati.

**Windows.** Senza firma Windows mostra l'avviso di SmartScreen: non è un virus, è la mancanza di un editore verificato, e dal codice non si toglie. Un certificato fatto in casa non serve. Due cose da sapere: dal 2023 le autorità non vendono più certificati per il codice come semplice file `.pfx` (la chiave deve stare su un dispositivo o in un servizio protetto), quindi in pratica si compra una firma «nel cloud»; e la reputazione di SmartScreen si costruisce con il tempo e i download, anche con un certificato OV, e dal 2024 un certificato EV non la dà più subito. Le strade (prezzi indicativi, da confermare sui siti: cambiano spesso):

| Strada | Pro | Contro | Ordine di prezzo |
| --- | --- | --- | --- |
| **Azure Artifact Signing** (già «Trusted Signing», Microsoft) | molto economica, nessun token fisico, pensata per la firma da CI, supportata da electron-builder (`win.azureSignOptions`) | l'identità si verifica per un'attività registrata (disponibilità e requisiti di anzianità cambiano: controlla se una ditta individuale europea è ammessa), serve un abbonamento Azure | circa 10 USD al mese (piano base) |
| **SSL.com** (OV, firma nel cloud con eSigner) | si vende ad aziende e ditte individuali europee, automatizzabile da CI | costa di più e la firma da CI passa da uno strumento loro, non da un campo di electron-builder (serve uno script `win.signtoolOptions.sign`) | circa 130–300 USD l'anno |
| **Certum** (codice standard o EV, firma nel cloud SimplySign) | autorità europea (Polonia), prezzi bassi, ben conosciuta fra gli sviluppatori italiani | la firma richiede un'autorizzazione dal telefono a ogni sessione: difficile da automatizzare, si firma di solito a mano dal proprio computer | circa 100–250 EUR l'anno |
| **Microsoft Store** (MSIX) | firma Microsoft, nessun avviso, registrazione economica | un pacchetto diverso (`appx`), l'aggiornamento passa dallo Store, non da `electron-updater`: cambia tutto il discorso di questo capitolo | pochi euro una tantum |

Per l'automazione in `npm run dist` bastano due vie, già pronte nella configurazione:

- **Azure Artifact Signing**: crea l'account e il profilo di certificato in Azure, crea una registrazione di applicazione (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`) con il ruolo di firmatario sul profilo, e metti nei segreti `AZURE_SIGNING_ENDPOINT` (l'indirizzo dell'area scelta), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE` e `AZURE_SIGNING_PUBLISHER` (il nome dell'editore, identico a quello del certificato). Con tutti e sette presenti la configurazione imposta `win.azureSignOptions`; con anche `CSC_LINK`, vince Azure.
- **Certificato in un file** (`CSC_LINK`, `CSC_KEY_PASSWORD`): per chi riceve ancora un `.pfx` esportabile o usa un servizio che lo consegna. In locale bastano le stesse due variabili nell'ambiente prima di `npm run dist`.

Per le altre firme nel cloud (SSL.com, Certum) servirebbe `win.signtoolOptions.sign` con un piccolo script che chiami il loro strumento: non c'è finché non si sceglie il servizio.

**macOS.** L'app si firma con un certificato «Developer ID Application» (programma Apple Developer, 99 USD l'anno, intestato a una persona o a un'attività) e si **notarizza** da Apple; senza notarizzazione macOS la blocca comunque al primo avvio. Con il certificato nei segreti (`MAC_CSC_LINK`: il `.p12` esportato dal Portachiavi, in base64 con `base64 -i certificato.p12`; `MAC_CSC_KEY_PASSWORD`) la configurazione toglie `mac.identity`, accende il hardened runtime e usa gli entitlements `build/entitlements.mac.plist` (app) e `build/entitlements.mac.inherit.plist` (processi figli), che dichiarano il minimo di Electron: `com.apple.security.cs.allow-jit` e `com.apple.security.cs.allow-unsigned-executable-memory`, perché V8 genera codice al volo. Con in più `APPLE_ID` (l'ID Apple), `APPLE_APP_SPECIFIC_PASSWORD` (una password per le app, da appleid.apple.com → Accesso e sicurezza) e `APPLE_TEAM_ID` (il codice a dieci caratteri del tuo team, nella pagina *Membership* di developer.apple.com) electron-builder consegna l'app ad Apple e ne allega il biglietto (notarytool). Se manca il certificato la build resta ad hoc come prima (hardened runtime spento, perché con la firma ad hoc rifiuterebbe i framework di Electron); se il certificato c'è e i dati Apple mancano o sono incompleti, l'app è firmata ma non notarizzata e un avviso lo dice. Le note della Release dicono se l'app è notarizzata (`xcrun stapler validate`). Limiti: non si è potuto provare né la firma né la notarizzazione; e l'aggiornamento automatico su macOS resta spento (il simulatore avvisa e apre `DOWNLOAD_PAGE`): per accenderlo servirebbe, oltre alla firma, anche la destinazione `zip` per il Mac e `latest-mac.yml` fra i file della Release, oggi assenti.

**Linux.** AppImage senza firma, come prima.

## 8. Licenza (prova e chiavi)

Il simulatore si prova 7 giorni dal primo avvio (`GIORNI_PROVA`), poi chiede una chiave di licenza. La chiave è un testo `MECH-<dati>.<firma>`: i dati (`id`, data di rilascio, email facoltativa) sono in base64url e leggibili da chiunque, la firma è Ed25519. Il programma la verifica da solo con la chiave pubblica incorporata in `electron/chiavePubblica.ts`: serve l'app, non la rete. La logica del tempo è in `src/lib/licenza.ts` (pura, provata da `tests/licenza.test.ts`); firma, verifica e file di stato in `electron/licenza.ts`; la finestra li interroga con i messaggi `licenza:stato` e `licenza:attiva` (`electron/main.ts`, `electron/preload.ts`). A prova finita `LicenzaScreen` copre il simulatore, le scorciatoie si fermano e `requestMission` rifiuta la partenza; in Opzioni → *Partite* c'è la riga *Licenza* (solo nell'app, non nell'anteprima del browser; il blocco si applica alla partenza, quindi una missione già iniziata non viene fermata). Nel browser di sviluppo (`window.aegis` assente) il controllo non esiste. In sviluppo (`npm run dev`, `npm start`: app non impacchettata) la licenza è finta: `licenza:stato` risponde sempre «prova, 7 giorni» senza leggere né scrivere `licenza.json`, quindi la copia di sviluppo non si blocca mai e non serve cancellare nulla (neanche per le misure di fps). Per provare la licenza vera da sviluppo si avvia con la variabile `MECH_LICENZA=1` (PowerShell: `$env:MECH_LICENZA='1'; npm run dev`): allora valgono prova, chiavi e blocco, con il file nella cartella dei dati `aegis-mechbay`, che si cancella per ricominciare. Nelle build impacchettate vale sempre la logica vera. Il testo della chiave che la finestra manda al processo principale è limitato a `LUNGHEZZA_MASSIMA_CHIAVE` (4096) caratteri: oltre, la risposta è `formato` senza leggere il file. Mentre la schermata di blocco è sopra, l'orologio simulato dell'azienda non avanza.

### Prima della prima uscita: la coppia di chiavi

```bash
node tools/licenze/emetti.mjs --genera
```

Crea `.licenze-segrete/privata.pem` e riscrive `electron/chiavePubblica.ts` con la chiave pubblica. **Va fatto una volta, prima della prima Release, e il file `electron/chiavePubblica.ts` va registrato nel repository**: finché contiene il segnaposto vuoto nessuna chiave risulta valida, e un'app costruita così non si sblocca più dopo la prova. Se `privata.pem` esiste già lo strumento si rifiuta; `--forza` la sostituisce e rende non valide tutte le chiavi già emesse.

**Subito dopo, prima di emettere qualsiasi chiave, fai una copia offline di `.licenze-segrete/privata.pem`** (supporto fuori dal computer o gestore di password): è l'unico esemplare, e se si perde le chiavi già vendute restano valide ma non se ne possono emettere altre.

### Prima di taggare una versione

Genera la coppia (sopra), registra `electron/chiavePubblica.ts` e lascia nella schermata di fine prova il modulo di richiesta, oppure imposta `PAGINA_ACQUISTO` in `src/lib/licenza.ts`; il rilascio si ferma altrimenti. Il flusso `.github/workflows/release.yml` lancia, sulle etichette `v*`, `node tools/rilascio/controlla-rilascio.mjs` (licenza compilata e aggiornamenti puntati al repository giusto) e `node tools/licenze/controlla-rilascio.mjs`, che fallisce con un messaggio se `CHIAVE_PUBBLICA_PEM` è vuota o se mancano sia `PAGINA_ACQUISTO` sia il modulo: un'app costruita così, spinta dall'aggiornamento automatico a tutti gli installati, dopo 7 giorni li bloccherebbe senza via d'uscita. Lo stesso comando si può lanciare a mano prima di taggare (esce con 0 e una riga se va bene, con 1 e l'elenco dei problemi altrimenti).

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

### Il modulo di richiesta

Nella schermata di blocco e in Opzioni c'è un modulo (`RichiestaForm.tsx`): nome, azienda, email, computer e messaggio. Il processo principale la manda a [FormSubmit](https://formsubmit.co), che la gira per email a `EMAIL_RICHIESTE` (`src/lib/richiesta.ts`). Non serve un account.

- **Attivazione**: la prima richiesta fa arrivare a quella casella un'email «Activate Form». Finché non si preme il pulsante le richieste restano in attesa da loro, per 30 giorni. Cambiando `EMAIL_RICHIESTE` o `ORIGINE` si attiva di nuovo.
- **Lentezza**: può rispondere dopo più di un minuto. Oltre due minuti il modulo dice che la richiesta potrebbe essere arrivata lo stesso, e il motivo finisce in `errori.log`.
- **Privacy**: nome, azienda ed email di chi chiede passano da un servizio esterno. È scritto nel modulo e in `sito/privacy.html`.

Per rispondere: emetti una chiave come sotto e mandala all'indirizzo indicato nella richiesta.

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
4. **Firma del codice**: preparata e spenta (vedi [Firma del codice](#firma-del-codice)), serve comprare i certificati.
5. **Localizzazione** IT/EN con un dizionario centralizzato.
6. **Accessibilità**: focus visibile, navigazione da tastiera completa, riduzione del motion.
7. **Modalità sfida**: budget di costo/massa e obiettivi di collaudo.

## 11. Licenza del repository e contributi

Dalla versione 1.12.0 il codice è **proprietario**: `LICENSE` è un avviso di diritti riservati, e il programma è concesso in licenza d'uso, non venduto. Le versioni fino alla 1.11.0 inclusa restano sotto licenza MIT per sempre: il testo è in [LICENSE-MIT-fino-alla-1.11.0.txt](../LICENSE-MIT-fino-alla-1.11.0.txt), e chiunque le abbia già ricevute può continuare a usarle secondo quei termini. Il campo `license` di `package.json` è `SEE LICENSE IN LICENSE`. Le licenze di terzi (librerie, caratteri, modelli, suoni) sono in `THIRD-PARTY-NOTICES.txt`, generato da `tools/licenze-terze/genera.mjs` e distribuito con l'installatore. I contributi esterni non si accettano più, salvo accordo scritto del titolare: vedi [CONTRIBUTING.md](../CONTRIBUTING.md). Chi lavora sul progetto con il permesso del titolare segue comunque typecheck, build e la checklist qui sopra.
