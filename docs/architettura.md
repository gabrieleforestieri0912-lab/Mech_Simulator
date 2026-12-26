# Architettura

Mech Simulator è un'app **Electron + React Three Fiber**. La logica della simulazione è interamente nel renderer: il processo main serve solo ad aprire la finestra e a disattivare il throttling di Chromium, mentre il preload espone metadati diagnostici. Non ci sono database. Da soli non parte nessuna chiamata di rete, a parte la ricerca degli aggiornamenti; con i collaboratori l'app si collega al server della stanza (vedi [Collaboratori](#collaboratori-srcnet-useroomstore-server)).

## 1. Processi

```mermaid
flowchart LR
  subgraph Main["Electron main"]
    M[electron/main.ts]
  end
  subgraph Preload["Preload isolato"]
    P[electron/preload.ts]
  end
  subgraph Renderer["Renderer (React + R3F)"]
    R[src/main.tsx → App]
  end
  M -->|BrowserWindow + preload| P
  P -->|window.aegis| R
```

### `electron/main.ts`
- Crea una `BrowserWindow` 1680×960 (minimo 1280×760), sfondo `#1b1e21`, menu auto-nascosto.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: false`: il renderer non ha accesso a Node, il preload è l'unico bridge.
- In sviluppo carica `ELECTRON_RENDERER_URL` (HMR di electron-vite); in produzione carica `out/renderer/index.html`.
- Disattiva l'occlusione nativa di Windows e il background throttling:

```ts
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('force_high_performance_gpu')
// + backgroundThrottling: false nelle webPreferences
```

`force_high_performance_gpu` riguarda i portatili con due schede video: Chromium sceglierebbe l'integrata, ignorando `powerPreference`. Senza gli altri, coprendo la finestra con un altro programma `requestAnimationFrame` scende a ~1 Hz: la fisica si fermerebbe a metà collaudo e al ritorno in primo piano si troverebbe uno stato congelato.

- I link esterni vengono aperti nel browser di sistema, mai in una nuova finestra Electron.

### `electron/preload.ts`
Espone solo:

```ts
window.aegis = {
  platform: process.platform,
  versions: { electron, chrome, node }
}
```

Nessuna API privilegiata: la simulazione è client-side.

### `src/avvio.ts`
Il punto d'ingresso: aspetta che la foto scritta in `index.html` sia a schermo, poi carica `main.tsx`. Senza, la finestra resterebbe vuota per qualche secondo.

### `src/main.tsx`
Monta `<App />` con `ReactDOM.createRoot`. **StrictMode è volutamente assente**: in sviluppo React 18 invoca due volte gli effetti, ricreando il mondo Rapier e duplicando il bootstrap del log.

## 2. Composizione del renderer

```mermaid
flowchart TD
  App[App.tsx]
  App --> Scene[HangarScene]
  App --> TopBar
  App --> Bar[ResourceBar + CompanyPanel]
  App --> Dossier[MechDossier]
  App --> Left[InventoryPanel + LogPanel]
  App --> Dock[RightDock: Build / Montaggio / Collaudo]
  App --> HUD[ViewportHud + PerfMeter]
  App --> Field[FieldHud in missione, EmptyBayCard a baia vuota]
  App --> Overlays[Toast + HelpOverlay + BootScreen]
  Scene --> Canvas[Canvas R3F]
  Canvas --> Content[SceneContent]
  Content --> Light[HangarLighting + AdaptiveResolution]
  Content --> Env[HangarEnvironment]
  Content --> Platforms[BayPlatform ×6]
  Content --> Physics[Physics Rapier]
  Physics --> Stage[PhysicsStage]
  Physics --> Map[FieldMap + bersagli]
  Physics --> Enemies[Enemies]
  Physics --> Mecha[MechaAssembly ×6]
  Physics --> Projectiles[ProjectileSystem]
  Physics --> Mission[FieldCamera + FieldDirector + Helicopter]
  Content --> Camera[CameraRig]
```

### `App.tsx`
- Gestisce le **scorciatoie globali** con un solo `keydown` listener; ignora gli eventi quando il focus è su `INPUT`, `TEXTAREA`, `SELECT` o `contentEditable`.
- Compone il layout: barra in alto, colonna sinistra (Arsenale + Registro), dock destro a schede, striscia in basso, overlay.
- **In panoramica i pannelli laterali non sono montati**: la fila dei mecha ha tutto lo schermo. Tornano scegliendo una baia.
- **Durante un collaudo l'Arsenale non è montato**: è comunque bloccato e lascia vedere la corsia.
- `RightDock` tiene montata **una sola** scheda alla volta (`build`, `loadout`, `test`); lo stato resta nello store, quindi cambiare scheda non perde nulla. Quando parte un collaudo si apre da sola la scheda *Collaudo*.

### `HangarScene.tsx`
- Configura il `<Canvas>`: `shadows="variance"`, `frameloop` fermo (`never`) mentre la scheda o un pannello dell'azienda coprono la scena fuori dal collaudo, camera `[0, 7.6, 41.5]` con FOV 32, tone mapping AgX.
- In `onCreated` classifica la scheda video reale (`readGlRenderer`) e, solo in sviluppo, installa la sonda `__hangar` e attiva il controllo degli shader.
- `SceneContent` monta luci, hangar, 6 piattaforme, campo di prova, 6 mecha, stage fisico, poligono, proiettili e camera. Legge dallo store **solo** la baia attiva e se è in collaudo: non l'array `bays`, che cambia a ogni colpo.
- Durante un collaudo nasconde hangar, piattaforme e tutti i mecha tranne quello in prova, e mostra il campo di prova attorno alla sua baia. Tutto resta montato: al ritorno non va ricaricato né rifuso nulla. Lo sfondo passa al grigio del cielo coperto.
- `<Physics>` è **in pausa** finché nessuna baia è in collaudo; poi gira a passo fisso 60 Hz con loop indipendente dal render.
- `AdaptiveResolution`: regola la risoluzione del canvas per tenere i 60 fps.

- `Rain` fa piovere (`lib/weather.ts` decide quando) e `PlaceLook` sceglie la taratura del colore del luogo (`LOOKS` in `post.ts`).

Il mondo si disegna con `drawWorld` (`post.ts`): post processing su qualità alta, disegno diretto su bassa. Vedi [rendering-e-prestazioni.md](rendering-e-prestazioni.md).

### `Lighting.tsx`
- `HangarLighting`: emisfero, faro direzionale e lampade del soffitto (un solo faro a cono con una texture che disegna una pozza di luce per baia). Faro e lampade fanno ombra. Le shadow map sono congelate a scena ferma e si rinfrescano quando cambia un loadout o parte un collaudo; in collaudo si ridisegnano a turni.
- `StudioEnvironment`: genera all'avvio la mappa d'ambiente che dà i riflessi al metallo.

### Missione sul campo: `src/field/` e `components/3d/field/`
- `field/fieldMap.ts`: genera il quartiere (480 × 480 m, isolati da 60 m con strade da 14) da un seme fisso: palazzi a guscio con il profilo di crollo, macerie, poligoni, depositi, il perimetro. `furnish` riempie strade e cortili (rimesse, container, alberi, pali, lampioni, sacchi, cavalli di frisia) lasciando libere piazzole, depositi e pista. Restituisce gli isolati da disegnare, le impronte degli edifici (collider), i depositi, le posizioni dei bersagli, gli incroci della rete stradale e gli ingressi degli ostili. La mappa è centrata sulla baia del mech: la piazzola di sgancio è la sua piattaforma.
- `field/fieldState.ts`: lo stato per passo della missione in un oggetto mutabile `field` (input, sguardo, mech del pilota con zone e armi, vento, ostili, bersagli, messaggi), letto e scritto ogni fotogramma senza passare da React; `useFieldStore` tiene solo modo, carico di munizioni e fase (`idle`, `drop`, `combat`, `ejecting`, `over`). `missionBus` porta il rapporto di fine missione.
- `field/damage.ts`: dove cade un colpo sullo scafo (`locateHullHit`), danni per zona, armi colpite, effetti sul mech (velocità, potenza, dispersione), integrità.
- `FieldDirector.tsx`: prepara la missione, fa scorrere lo sgancio, il vento e la perdita del serbatoio, decide espulsione, rifornimento e vittoria, ed emette il rapporto.
- `FieldMap.tsx`: disegna gli isolati e, durante la missione, i collider fissi degli edifici e i bersagli cinematici. La pianta (`fieldMap.ts`) resta fatta di scatole, da cui nascono collisioni e crolli; quelle con un `model` a schermo diventano il modello di `arredi.glb`, portato alle loro misure (`kit.ts`).
- `groundMaterial.ts`, `facadeTextures.ts`, `mapTextures.ts`: terreno e facciate fotografati in Blender. Il terreno è un isolato intero, girato di un quarto diverso a ogni ripetizione, con la grana da vicino.
- `FieldCamera.tsx`: comandi del pilota, puntatore bloccato, prima o terza persona (`useFieldStore.view`) con il passaggio graduale e la camera esterna che si ferma ai muri, raggio di mira che scrive il punto mirato e la distanza.
- `Helicopter.tsx`: il velivolo dello sgancio con i due cavi; `StaticMecha` con `hoist` appende il mech sotto di lui finché il modello simulato non tocca terra.
- `Enemies.tsx`, `enemyRoster.ts`: i mech ostili, corpi cinematici con il loro rig e il modello fuso, che seguono la griglia delle strade, aggirano gli edifici, controllano la linea di vista ed emettono colpi veri su `fireBus` con `owner: 'enemy'`.
- `ui/FieldHud.tsx`: la visiera, aggiornata dieci volte al secondo; nella vista esterna anche gli strumenti.
- `CockpitInterior.tsx` e `cabinGeometry.ts`: l'abitacolo, uno diverso per ogni telaio (`cabine.glb`, con posti di schermi, quadranti e comandi in `cabine.json`). `FieldCamera` scrive in `field.cabin` dove sono gli occhi del pilota, l'abitacolo si mette lì e nasconde il guscio esterno (`COCKPIT_SHELL`). La luce è cotta nei vertici; schermi, lancette, spie, crepe e allarme restano vivi. Un mech rubato mostra la sua cabina.
- `field/alarm.ts`: soglie e ritmo dell'allarme d'integrità. `CockpitInterior` tiene `field.cabin.alarm` e le luci rosse, `SoundBridge` ripete la cicala.
- `field/smoke.ts`: cortine fumogene, di chiunque. `smokeBlocks` entra nella linea di vista degli ostili.
- `FieldBackdrop.tsx`: la città oltre la mappa, i punti di riferimento, le colline e le colonne di fumo. Cinque mesh, senza ombre né collider.
- `field/buildingPlan.ts`: la pianta di ogni palazzo (muri, vani, infissi), tenuta da parte dal generatore. `Buildings.tsx` e `buildingWalls.ts` ne fanno la versione da vicino, `field/emplacements.ts` le armi appostate.
- `field/fleet.ts`, `boarding.ts`, `Fleet.tsx`, `rideCamera.ts`, `ui/RideHud.tsx`: i mezzi da guidare. Mentre si guida `field.foot.active` resta vero e la posizione del pilota è quella del mezzo. `field/bailout.ts`: il lancio e la vela.
- `field/delivery.ts`, `Carriers` in `Helicopter.tsx`, `haze.ts`: gli ostili calati dagli elicotteri a un incrocio, e la foschia in cui le macchine sbiadiscono allontanandosi.
- `field/visor.ts`, `ui/Visor.tsx`: chi riconosce la visiera, l'aggancio e il punto d'anticipo, uguali nel mech, sui mezzi e a piedi. `ui/KeysCard.tsx`: i tasti del posto in cui si è.
- `field/instruments.ts`: letture e disegno degli strumenti, condivisi fra schermi della cabina e visiera.

`city/cityGeometry.ts` resta la libreria di pezzi di città (rovine, barriere, sacchi, auto, filo spinato) usata dalla mappa.

### Collaboratori: `src/net/`, `useRoomStore`, `server/`
Fino a quattro piloti entrano nella stessa stanza con un codice di sei caratteri e partono insieme. Progetto e fasi in `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`. Tutte le missioni si fanno in squadra. Il server è pubblico, su Cloudflare; in sviluppo si usa quello locale.

- `net/protocol.ts`: formato, limiti e controllo dei messaggi. Lo usano app e server, quindi non importa nulla con `@/`.
- `store/useRoomStore.ts`: la linea e l'ultimo stato ricevuto. Non conosce la missione.
- `net/squad.ts`: lega la stanza agli altri store. Chi ospita manda la missione scelta, gli altri la ricevono; cambiare mech, o averlo in officina, toglie il «pronto»; quando la stanza parte chiama `requestMission(baia, true)`. Senza quel secondo argomento, con una stanza aperta, la partenza è rifiutata.
- `server/src/room.ts`: le regole della stanza, pure. `server/src/worker.ts`: indirizzi e socket su Cloudflare, un Durable Object per stanza. Non salva nulla.

In campo ognuno comanda il proprio mech e manda il suo stato agli altri 15 volte al secondo; il server lo inoltra senza guardarci dentro.

- `net/packet.ts`: che cosa c'è nel pacchetto, e il controllo di quello che arriva. Un equipaggiamento sconosciuto diventa un mech di serie. Le coordinate sono rispetto al centro della mappa, che ognuno ha in un punto diverso.
- `net/mates.ts`: i compagni. Si mostrano con 120 ms di ritardo, interpolando fra due pacchetti; l'orologio e il vento seguono chi ospita. I bersagli abbattuti viaggiano come elenco completo e si uniscono.
- `field/Mates.tsx`: li disegna, come corpi cinematici. I colpi li attraversano. Con `fused` su `SegmentBatching` tutto il mech diventa una figura articolata, una mesh per materiale con i segmenti come ossa: con tre compagni che camminano le chiamate di disegno scendono da circa 795 a 326.
- Un colpo ricevuto porta `remote`: vola e si sente, ma il danno lo conta chi l'ha sparato, e non viene rispedito. I colpi ostili invece li conta chi li prende.
- `net/role.ts`: `leading()` dice se questo computer conduce la battaglia, cioè se è da solo o ospita la stanza. Solo lui muove ostili, reparti e caccia, danneggia gli edifici e decide l'esito (`stepBattle` in `FieldDirector`, `outcomeOf` in `field/mission.ts`), anche se il suo pilota è fuori combattimento.
- `net/battle.ts`: chi ospita scrive la battaglia intera in ogni pacchetto (`writeWorld`), gli altri la copiano nel proprio `field` (`applyWorld`, `moveWorld`). Chi disegna non sa da dove venga.
- `net/claims.ts`: chi spara segnala che cosa ha colpito con una richiesta numerata, ripetuta finché chi ospita non la conferma. Un vuoto di rete non perde danni e non li conta due volte.
- `field/squad.ts`: a chi mirano gli ostili. Il pilota visibile più vicino, con un poco di costanza.
- Chi è fuori combattimento aspetta l'esito sul campo. Se chi ospita se ne va, la missione si chiude per tutti.
- `PADS` e `mapCentre` in `fieldState.ts`: le piazzole affiancate. Il mech parte sempre dalla sua baia, a spostarsi è la mappa.

In squadra guida e opzioni non mettono in pausa la scena.

### Anteprime: `components/thumbs/`
- `thumbStore.ts`: coda delle richieste e immagini già scattate, per chiave (`part:<id>`, `mech:<loadout>`, `material:<id>`). `useThumbnail` chiede la foto se manca; `Thumb` la mostra, con un riquadro vuoto della stessa misura finché non è pronta.
- `ThumbnailStudio.tsx`: un secondo canvas da 480 × 360, fuori schermo, montato solo finché la coda non è vuota (più quattro secondi). Monta il modello vero (`WeaponModel`, `ChassisModel`, `LegsModel`, `ArmModel`, `ReactorModel`, `ElectronicsModel`, `MechaModel`) con il rig del mech di fabbrica della sua classe, aspetta quattro fotogrammi, inquadra le parti visibili di tre quarti e salva la foto in WebP con lo sfondo trasparente. Usa la stessa mappa d'ambiente della scena (`StudioEnvironment`).
- `MaterialSample.tsx`: i cinque materiali come oggetti riconoscibili, solo per lo studio.

### Stazione, cabine e scintille
- `StationExterior.tsx`: la base fuori dal capannone (`base.glb`), con sole, ombre e rimbalzi cotti da Cycles nelle texture `base-*`: una lettura di texture per pixel, dieci draw call con cielo e lampeggianti. Il radar resta un pezzo mobile. Con la pioggia lo stesso materiale spegne il sole, bagna il terreno e allontana le montagne. Disegnata dopo l'hangar così dall'interno i pixel coperti dalle pareti vengono scartati.
- `field/MissionSky.tsx`: `SkyDome`, il cielo di base e mappe: tre panorami di Blender (`cielo-sereno`, `cielo-torbido`, `cielo-pioggia`) mescolati secondo il meteo. Se si rifà un cielo, i colori `HORIZON` si aggiornano a mano con la riga ORIZZONTE stampata da `cieli.py`.
- `HangarCrew.tsx`: operai e autotreni, una mesh istanziata per tipo, e i lavori che si sentono.
- `lib/scale.ts`: un'unità vale 3,3 m; converte ciò che si mostra. `lib/missionLog.ts`: storico delle missioni, tenuto da `useCompanyStore`.
- `turntable.ts`: di quanto è girata ogni piattaforma, e quali mech coprono quello scelto (`blocksView`).
- `cockpitFrame(hull)` in `sim/rig.ts`: posizione e misure della cabina, usate dal modello (`Cockpit` in `ChassisModel`) e dalla camera in prima persona (`FieldCamera`).
- `CircuitSparks.tsx`: ogni 1–3 s sceglie un `SparkAnchor` visibile e lo fa scintillare (`sparkBus` → `SparkBurst` in `ProjectileSystem`), più spesso in missione con il mech danneggiato; anima anche le spie (`animateStatusLights` in `materials.ts`).

### Distruzione ed effetti: `field/destruction.ts`, `field/effects.ts`, `FieldEffects.tsx`, `MissionSky.tsx`
- `destruction.ts`: punti struttura per impronta (`footprints` di `fieldMap.ts`, che ora sanno quali solidi sono loro: `parts`), `damageAt` per colpi ed esplosioni, `crushAt` per il mech che spinge. Chiede a `FieldMap` cedimenti e crolli (`changes`) e toglie i collider (`useDestruction`). `mergeSolids` scrive in `geometry.userData.solidStarts` il primo vertice di ogni solido.
- `effects.ts`: pool fissi di detriti, nuvole e fiamme, emettitori d'incendio; `FieldEffects.tsx` li disegna con tre mesh istanziate e li alimenta dai bus `impactBus` e `blastBus`.
- `MissionSky.tsx`: cielo di Preetham in una cubemap da 256, mappa d'ambiente PMREM e foschia, solo in missione.
- `ui/MissionBar.tsx` sostituisce la barra delle risorse in missione; `TopBar` mostra il mech e la missione al posto delle baie.

### `parts/ElectronicsModel.tsx`
Il gruppo sensori sul ponte dello scafo, fra i piloni: albero con antenna radar che gira, cupola o schiera di pannelli con la torretta del telemetro, e un'antenna a frusta per canale del collegamento dati. Più lontano vede il radar, più è grande.

### `DisarmedHologram.tsx`
Il segnale di divieto rosso davanti allo scafo di un mecha senza nessuna arma (`isDisarmed` in `partsCatalog.ts`). Piano trasparente che ruota attorno alla verticale verso la camera, con trama di scansione e leggero sfarfallio; fuori dal batch del mecha perché si muove. Colore pieno, nessuna somma additiva.

### `parts/MountInterface.tsx`
L'interfaccia d'attacco standard fra mecha e arma, disegnata da `WeaponMount` su ogni pilone dorsale e su ogni slitta dell'avambraccio, con o senza arma: flangia con corona di bulloni, innesto rapido con collare, connettore di potenza e dati, due tubi idraulici. Vuota ha i tappi gialli. Ogni arma ha un adattatore che si appoggia sulla flangia.

### `HangarEnvironment.tsx`, `BayPlatform.tsx`, `staticGeometry.ts`
Il capannone (64 × 80 m, alto 17), le piattaforme, i ponteggi e la sala del mech sono `hangar.glb`, letto da `hangarModel.ts`; il banco è `banco.glb`. La luce globale è già cotta da Cycles, nel colore dei vertici e, per pavimento e pareti, in `hangar-luce.webp`: a ogni pixel si legge vernice per luce e si toglie solo l'ombra di ciò che si muove. Nome dell'hangar e ombre dei mech restano dinamici. Le torri ombelicali delle baie 02 e 04 si nascondono nelle viste che coprirebbero. Le misure comuni a codice e Blender stanno in `hangarShell.ts` e `bays.ts`: `hangar.py` le legge da lì.

### `HangarMachines.tsx`, `hangarMotion.ts`, `hangarJobs.ts`
Ciò che nell'hangar si muove da solo, oltre a `HangarCrew`: carroponte, bracci robot, ventilatori, lampeggianti. I movimenti sono funzioni pure del tempo (`tests/hangar.test.ts`); `hangarJobs` dice dove e quando si salda, sia al braccio sia a chi fa scintille e rumore. Tutto fermo quando l'hangar è nascosto.

### Azienda: `store/useCompanyStore.ts`, `lib/economy.ts`, `lib/production.ts`, `lib/combat.ts`
- `useCompanyStore` (persistito in `aegis.mechbay.company.v1`) tiene l'orologio simulato, la cassa, i materiali, il magazzino dei moduli, i lavori (produzioni e consegne), i prestiti e il registro dei collaudi. `tick` avanza l'orologio ed esegue in ordine gli eventi che cadono nel frattempo; `useCompanyClock` in `ResourceBar.tsx` lo chiama ogni 250 ms.
- È il livello che decide se una modifica si può fare: l'arsenale e il montaggio chiamano `requestInstall`, che monta dal magazzino o mette in produzione (accesso, materiali, manodopera); *Ripristina* e *Carica* passano da `requestRestore`, che pretende in magazzino i pezzi mancanti. Lo store dell'hangar resta quello che applica la modifica.
- Un `subscribe` sullo store dell'hangar confronta i loadout prima e dopo: ogni pezzo tolto torna in magazzino, ogni pezzo montato ne esce (salvo quando arriva un mech intero dal catalogo). Lo stesso ascolto apre una sessione a ogni missione e addebita il campo.
- Un ascolto di `missionBus` chiude la sessione: certifica o boccia, poi trasforma zone e armi del rapporto in **usura** dei pezzi (`wear`, per baia) e apre il lavoro di recupero. `requestMission` è l'unica porta per partire: rifiuta i mech in recupero, in perizia, in riparazione o rottamati.
- `lib/repair.ts`: dalla salute dei pezzi il preventivo (`planRepair`: riparazione proporzionale al danno, oppure riciclo e ricambio sotto il 15%) e la resa della rottamazione (`scrapYield`). `data/mechCatalog.ts`: i mech completi in vendita e il loro prezzo.
- `production.ts`: distinta materiali di ogni modulo (da massa, categoria e tier), ore di lavoro, fasi di costruzione. `economy.ts`: tempo simulato (minuti per secondo, ore dell'avanzamento), listini, prestatori, regole d'accesso, premi. `combat.ts`: le qualità di combattimento della scheda.

### Interfaccia nuova: `ResourceBar`, `CompanyPanel`, `MechDossier`
`ResourceBar` è la seconda barra in alto (data, velocità, risorse, pulsanti dei pannelli). `CompanyPanel` apre sopra la scena le schede Mercato, Officina (con la perizia dei mech danneggiati), Catalogo mech, Prestiti, Licenze e collaudi. `EmptyBayCard` prende il posto dei pannelli quando la baia aperta è vuota. `MechDossier` è la scheda del mecha selezionato, con il prospetto quotato in SVG. Entrambi fermano il rendering 3D finché sono aperti, salvo durante un collaudo.

### `SoundBridge.tsx` e `src/audio/engine.ts`
`SoundBridge` è montato nella scena e non disegna nulla: ascolta gli stessi bus degli effetti (`fireBus`, `impactBus`, più `stepBus` per i passi e `fallBus` per le cadute), le differenze dello store (modulo montato, bersaglio abbattuto) e lo stato del collaudo, e a ogni fotogramma passa al motore audio posizione e orientamento della camera. `engine.ts` suona le registrazioni di `assets/sounds/` (l'officina è tutta registrata) e sintetizza il resto con Web Audio: sintesi modale per il metallo, rumore filtrato per colpi e sfiati, onde che scendono di tono per tonfi e rimbombi, un riverbero a convoluzione con la risposta all'impulso generata per il capannone. Il contesto audio nasce al primo gesto dell'utente; `useAudioStore` ricorda acceso/spento (`aegis.mechbay.audio.v1`).

### `StaticBatch.tsx`
Fonde le mesh di un sottoalbero React in una geometria per materiale. `StaticBatch` per il mecha fermo, `SegmentBatching` + `Segment` per quello in collaudo, dove ogni pezzo rigido resta mobile. Le mesh originali non vengono mai disegnate, le fusioni si distribuiscono su più fotogrammi e i segmenti compaiono tutti insieme. Dettagli e avvertenze in [rendering-e-prestazioni.md](rendering-e-prestazioni.md#3-draw-call-batch-statico).

### `src/sim/` — modello del mecha
Moduli puri, senza React né Three nel contratto pubblico. Sono l'unica sorgente di verità per geometria e fisica:
- `rig.ts`: da un loadout ricava anche, piedi, scafo, spalle, piloni e volate (`computeMechRig`). Modelli 3D, collider, statistiche ed effetti leggono tutti da qui.
- `massModel.ts`: masse di catalogo → elementi rigidi, baricentro, inerzia.
- `suspension.ts`, `suspensionSolver.ts`: sospensioni delle gambe e passo di simulazione.
- `legKinematics.ts`: cinematica inversa e canale di posa tra fisica e modello.
- `ballistics.ts`: rinculo, raffiche, soluzione di tiro.

### `mecha/`
- `MechaAssembly.tsx`: riceve `bayId`, `active` e `cleared`, e si iscrive da sé alla propria baia con un confronto (`sameMech`) che ignora lo stato del bersaglio. Calcola rig e posa dal loadout. Fuori missione monta `StaticMecha`; in missione lo appende all'elicottero durante lo sgancio, poi monta `PhysicsMecha` dentro una transizione e smonta quello statico quando il simulato è a schermo. I mech delle altre baie, in missione, sono smontati. Una baia rottamata o con il mech ancora sul campo non monta nulla.
- `StaticMecha.tsx`: il modello dentro uno `StaticBatch`, nessun corpo rigido. Gestisce gli effetti di equipaggiamento.
- `PhysicsMecha.tsx`: corpo rigido dello scafo, braccia (`PhysicsArm`), e i tre hook `useLegSuspension`, `useFireControl`, `useStressTest`. In missione traduce i comandi del pilota in `drive` per le sospensioni, aggiunge la massa delle munizioni e scrive posizione, rotta e velocità in `field.player`.
- `MassCollider.tsx`, `collision.ts`: collider dal modello delle masse e gruppi di collisione.
- Dettagli in [fisica.md](fisica.md).

### `MechaModel.tsx` e `parts/`
Solo aspetto: compone telaio, gambe, braccia e armi a partire dal rig (il reattore è dentro lo scafo e non si disegna; `ReactorModel` serve solo alle anteprime dell'arsenale). `MechaModel` e `MechaArm` sono `memo`: fuoco, stress e motori non li ridisegnano. I materiali vengono da `materials.ts`, sette per livrea e condivisi fra tutti i pezzi, condizione perché il batch funzioni. `parts/Armor.tsx` fornisce le piastre a facce piane (`Prism`), le lamiere curve (`Loft`: sezioni a superellisse una dopo l'altra, dal tubo alla scatola smussata) e gli snodi (`Joint`) con cui sono costruiti i pezzi. Ogni stile di telaio ha uno scafo suo (`HullBody` in `ChassisModel.tsx`), ogni modulo di gambe una carenatura sua (`LEG_LOOKS` in `LegsModel.tsx`: gusci spessi e ginocchiere per l'Atlas, tubi sottili per lo Scout, carene lisce e smorzatori per il Ghost), e gli spallacci cambiano con lo stile delle braccia; `WeaponMount.tsx` orienta le armi secondo la soluzione di tiro.

### `TestRange.tsx`
- `PhysicsStage`: il terreno (600 × 600 m) e, in hangar, le piattaforme. In missione le piattaforme non ci sono: il mech scende a terra e cammina sul piano.
- `TestTarget` resta nel file ma non è più montato: il bersaglio dell'hangar è stato sostituito dalle missioni.

### `ProjectileSystem.tsx`
Si iscrive ai bus `fireBus` e `impactBus`, integra il volo dei proiettili (gravità, e in missione il vento) e ne verifica il percorso con raggi contro i collider: i colpi del pilota vedono mondo e bersagli, quelli degli ostili mondo e mech del pilota. Un colpo a segno in missione passa da `fieldHit`, che lo traduce in bersaglio abbattuto o danno per zona. Il danno viene applicato alla baia di origine del proiettile, anche se nel frattempo si cambia postazione. Tiene sempre montato `FxShaderKeeper`, che fa compilare all'avvio gli shader di traccianti, vampe e scintille e impedisce a three.js di scartarli fra un collaudo e l'altro.

### `CameraRig.tsx`
Preset per classe, ruotati con lo yaw della baia:
- **panoramica**: `HANGAR_ORBIT` in `orbit.ts`, un cerchio attorno al centro dell'hangar a quota e distanza fisse, 360° sul solo azimut (`polarRotateSpeed` a zero). La parete di fondo e le torri che finirebbero davanti all'occhio si nascondono (`behindBackWall`, `Tower` in `HangarEnvironment.tsx`).
- **baia**: si gira attorno al mech di 360°, senza limiti d'angolo (nella sala del mech non ci sono pareti: l'hangar è spento). Si parte di tre quarti, sul lato libero dai pannelli (`HEADING`). Centro, distanza e inclinazioni non sono numeri fissi: `orbit.ts` li ricava dall'ingombro del mech (`mechEnvelope` dal rig: gambe e corpo con le canne delle armi) e sceglie la distanza minima a cui l'ingombro sta nell'inquadratura a ogni angolo, e l'inclinazione massima a cui l'occhio resta sopra il pavimento. Cambiando un pezzo l'ingombro cambia: distanza e limiti si adattano, l'angolo in cui si guarda resta. La prova è `tests/orbita.test.ts`.
- In missione `CameraRig` si fa da parte: la camera è di `FieldCamera`.

- **banco**: con `useBenchStore` aperto l'occhio sta davanti a `BenchScene` e si sporge di ±0,6 rad.

Le transizioni usano `camera-controls` con `smoothTime 0.55`. In hangar si può solo girare attorno, trascinando o con la rotella: tasto destro e centrale sono disattivati e la distanza minima e massima coincidono.

### Armi colpite (`field/weaponLoss.ts`)
`weaponBox` è l'ingombro di un'arma nel sistema dello scafo: lo usano i collider degli ostili (`Enemies.tsx`, visti solo dai colpi) e `weaponAt`, che `locateHullHit` interroga per prima, seguendo anche la direzione del colpo. `weaponFate` tira la sorte dal rapporto fra danno e corazza dell'arma. Chi conduce la battaglia decide e manda `lost` agli altri (`net/packet.ts`). L'arma staccata passa da `ejectBus` e la disegna `FallenWeapons.tsx`.

### Banco di riparazione
Le regole (guasti, attrezzi, corto) sono in `lib/bench.ts`, senza dipendenze e provate da `tests/banco.test.ts`; lo stato aperto è in `store/useBenchStore.ts`, la scena in `3d/BenchScene.tsx` al posto del mech, la schermata in `ui/BenchScreen.tsx`. Finita la scheda, `repairByHand` in `useCompanyStore` toglie i materiali e rimette il pezzo a nuovo.

## 3. Stato

Lo stato applicativo è in **Zustand**, diviso in due store.

### `useHangarStore` — stato del simulatore

| Campo | Tipo | Note |
| --- | --- | --- |
| `bays` | `BayState[]` | 6 baie, loadout + stato runtime |
| `activeBay` | `BayId` | baia in primo piano (default 3) |
| `cameraMode` | `'bay' \| 'overview'` | vista corrente; all'avvio `overview` |
| `inventoryCategory` | `PartCategory` | filtro Arsenale |
| `inventorySearch` | `string` | ricerca Arsenale |
| `logs` | `LogEntry[]` | max 48 voci |
| `toast` | `Toast \| null` | notifica corrente |
| `booted` | `boolean` | boot completato |
| `helpOpen` | `boolean` | guida aperta |

Azioni principali: `setActiveBay`, `equipPart`, `unequipPart`, `setPaint`, `setCallsign`, `resetBay`, `toggleTestMode`, `toggleEngine`, `triggerFire`, `triggerStress`, `damageTarget`, `resetTarget`, `saveBuild`, `loadBuild`, `pushLog`.

Regole importanti:
- **Un solo collaudo alla volta.** `toggleTestMode` spegne le altre baie; `setActiveBay` termina il test della baia precedente e logga `Collaudo interrotto`.
- Le modifiche al loadout sono bloccate durante il test (`equipPart`, `unequipPart`, `loadBuild`).
- `equipPart` rifiuta i moduli di una classe diversa da quella della baia (`partClass(part) !== layout.mechClass`).
- `setActiveBay` porta anche la camera sulla baia.
- `triggerFire` e `triggerStress` richiedono `testMode`; `triggerFire` richiede almeno un'arma.
- `resetBay` ripristina `DEFAULT_LOADOUTS`, azzera test, motori e bersaglio.

### `useQualityStore` — qualità grafica

| Campo | Tipo | Note |
| --- | --- | --- |
| `preference` | `'auto' \| 'high' \| 'low'` | scelta utente, persistita |
| `detected` | `'high' \| 'low'` | classificazione GPU |
| `tier` | `'high' \| 'low'` | livello effettivo |
| `renderer` | `string` | stringa WebGL per il tooltip |

All'avvio parte prudente (`low`); in `onCreated` legge il renderer reale e, se `preference === 'auto'`, aggiorna `tier`.

### Persistenza

| Chiave | Contenuto | Scritta da |
| --- | --- | --- |
| `aegis-hangar-state-v1` | `bays` + `activeBay` | middleware `persist` di Zustand |
| `aegis.mechbay.builds.v1` | mappa `bayId → { loadout, savedAt }` | `saveBuild` |
| `aegis.mechbay.quality.v1` | `auto` / `high` / `low` | `useQualityStore.setPreference` |

Il `merge` di Zustand è difensivo: ricostruisce le baie dai default, forza `testMode: false`, `engineOn: false`, `targetHp: 1000` e scarta log/toast/boot/help salvati. In questo modo un reload non può ripristinare una simulazione a metà.

## 4. Flusso dati

### Equipaggiamento

```mermaid
sequenceDiagram
  participant U as Utente
  participant UI as InventoryPanel
  participant S as useHangarStore
  participant R as React/R3F
  U->>UI: click / drag & drop
  UI->>S: equipPart(bayId, partId, slot?)
  S->>S: valida slot, hardpoint, testMode
  S-->>UI: bays aggiornati + log + toast
  S-->>R: nuovo loadout
  R->>R: MechaModel ricompone i pezzi
  R->>R: StaticBatch rifonde il modello, le ombre si rinfrescano
  R->>R: StaticMecha → SparkBurst
```

### Missione e fuoco

```mermaid
sequenceDiagram
  participant U as Pilota
  participant C as FieldCamera
  participant P as PhysicsMecha
  participant B as fireBus
  participant PS as ProjectileSystem
  participant D as FieldDirector
  participant A as useCompanyStore
  U->>C: mouse, WASD, clic
  C->>C: raggio di mira → field.player.aimPoint
  P->>P: drive alle sospensioni, fuoco dalle armi selezionate
  P->>B: emit(ProjectileEvent, owner: player)
  B-->>PS: nuovo proiettile
  PS->>PS: gravità, vento, raggio contro i collider
  PS->>PS: fieldHit: bersaglio abbattuto o danno per zona
  D->>D: espulsione, rifornimento, vittoria
  D->>A: missionBus.emit(rapporto)
  A->>A: certificazione, usura, recupero
```

I bus (`fireBus`, `impactBus`, `shakeBus`, `shotBus`, e `missionBus` in `field/fieldState.ts`) sono semplici emitter tipizzati in `src/lib/events.ts`. Servono a disaccoppiare il mecha (che produce eventi) da proiettili, effetti e camera (che li consumano), senza far passare ogni frame dallo store. `CameraRig` ascolta `shakeBus` per lo scuotimento.

## 5. Sorgenti di verità

| Dato | File |
| --- | --- |
| Geometria baie, classi, corsie, bersagli | `src/data/bays.ts` |
| Catalogo moduli e mount | `src/data/partsCatalog.ts` |
| Loadout di fabbrica | `src/data/defaultBays.ts` |
| Statistiche derivate | `src/lib/stats.ts` |
| Livree | `src/lib/palette.ts` |
| Tipi di dominio | `src/types/mecha.ts` |
| Testi UI | componenti in `src/components/ui/` |

Nessuna posizione di baia o bersaglio è scritta nel renderer: tutto passa da `BAY_LAYOUTS`, `bayLocalToWorld` e `targetLocalOffset`.

## 6. Scelte e compromessi

- **Fisica a passo fisso 60 Hz + `updateLoop="independent"`.** Con `timeStep="vary"` a 12–15 FPS un passo durava ~80 ms e i vincoli diventavano instabili: il mecha si ribaltava da solo. Il loop indipendente mantiene la simulazione in tempo reale anche su GPU lente.
- **Una sola simulazione attiva.** Le altre baie sono modelli statici: costo fisico e di rendering molto più basso.
- **Ambienti e texture da Blender, registrazioni con licenza.** Hangar, base, mappe, cieli e cabine sono modelli e texture fatti con gli script di `tools/modelli/blender/`. Sul canvas restano la vernice dei mech, le scritte a stencil, i segnali e gli aloni (`src/lib/surfaces.ts`, `src/lib/textures.ts`); una parte dei suoni è sintetizzata (`src/audio/engine.ts`). I modelli 3D e le registrazioni sono file con licenza libera, citati in `src/assets/models/CREDITS.md` e `src/assets/sounds/CREDITS.md`. I crediti dei modelli stanno anche in `src/data/credits.ts`, da cui la guida dell'app (sezione Crediti) li mostra: `tests/crediti.test.ts` fa fallire `npm test` se un `.glb` della cartella non ha credito nel file e nell'app.
- **Mech da modelli 3D.** Ogni telaio, paio di gambe e braccia è un modello GLTF originale, diviso nei pezzi rigidi del rig (`src/assets/models/`, misure in `src/data/skinRigs.json`, `tools/modelli`): ogni loadout resta ricombinabile perché i pezzi si appendono ai gruppi che la cinematica e la fisica muovono. Le armi si compongono con i pezzi di `weapons.glb`; reattori ed elettronica restano disegnati in codice.
- **60 fps prima degli effetti.** Tre luci, due shadow map congelate a scena ferma, una mappa d'ambiente generata all'avvio, post processing solo su qualità alta: il dettaglio sta nei modelli e nelle texture cotte in Blender, fusi in pochi batch. Ogni voce è stata misurata sulla GPU integrata prima di entrare; con i mech da modelli `.glb` la integrata non arriva più ai 60 fps nelle scene più pesanti (41–55 misurati). Il livello di qualità cambia risoluzione massima, post processing e numero di gocce.
- **La scena non passa da React a ogni evento.** Colpi, pose e proiettili viaggiano su bus e `ref`; i componenti pesanti si iscrivono allo store con selettori stretti.
- **Persistenza minimale.** Solo baie e baia attiva sono persistite; lo stato di test è sempre azzerato al reload.
