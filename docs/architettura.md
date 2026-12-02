# Architettura

AEGIS FOUNDRY è un'app **Electron + React Three Fiber**. La logica di gioco è interamente nel renderer: il processo main serve solo ad aprire la finestra e a disattivare il throttling di Chromium, mentre il preload espone metadati diagnostici. Non ci sono server, database o chiamate di rete.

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
- Crea una `BrowserWindow` 1680×960 (minimo 1280×760), sfondo `#05080a`, menu auto-nascosto.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: false`: il renderer non ha accesso a Node, il preload è l'unico bridge.
- In sviluppo carica `ELECTRON_RENDERER_URL` (HMR di electron-vite); in produzione carica `out/renderer/index.html`.
- Disattiva l'occlusione nativa di Windows e il background throttling:

```ts
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
// + backgroundThrottling: false nelle webPreferences
```

Senza questi switch, coprendo la finestra con un altro programma `requestAnimationFrame` scende a ~1 Hz: la fisica si fermerebbe a metà collaudo e al ritorno in primo piano si troverebbe uno stato congelato.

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

### `src/main.tsx`
Monta `<App />` con `ReactDOM.createRoot`. **StrictMode è volutamente assente**: in sviluppo React 18 invoca due volte gli effetti, ricreando il mondo Rapier e duplicando il bootstrap del log.

## 2. Composizione del renderer

```mermaid
flowchart TD
  App[App.tsx]
  App --> Scene[HangarScene]
  App --> TopBar
  App --> Left[InventoryPanel + LogPanel]
  App --> Dock[RightDock: Build / Hardpoint / Collaudo]
  App --> HUD[ViewportHud + PerfMeter]
  App --> Overlays[Toast + HelpOverlay + BootScreen]
  Scene --> Canvas[Canvas R3F]
  Canvas --> Content[SceneContent]
  Content --> Env[HangarEnvironment + gantry]
  Content --> Platforms[BayPlatform ×5]
  Content --> Physics[Physics Rapier]
  Physics --> Stage[PhysicsStage]
  Physics --> Mecha[MechaAssembly ×5]
  Physics --> Range[TestRange]
  Content --> Projectiles[ProjectileSystem]
  Content --> Camera[CameraRig]
  Content --> Effects[Effects]
```

### `App.tsx`
- Gestisce le **scorciatoie globali** con un solo `keydown` listener; ignora gli eventi quando il focus è su `INPUT`, `TEXTAREA`, `SELECT` o `contentEditable`.
- Compone il layout: TopBar, colonna sinistra (Arsenale + Log), dock destro a schede, HUD in basso, overlay.
- `RightDock` tiene montata **una sola** scheda alla volta (`build`, `loadout`, `test`) per evitare overflow verticale; lo stato resta nello store, quindi cambiare scheda non perde nulla. Quando parte un test, la scheda *Collaudo* si apre da sola.
- La colonna centrale è vuota e `pointer-events-none`: lascia passare mouse e drag verso il canvas 3D.

### `HangarScene.tsx`
- Configura il `<Canvas>`: DPR per qualità, ombre, `frameloop="always"`, camera `[0, 4.7, 14.2]` con FOV 44.
- In `onCreated` imposta tone mapping, shadow map, clear color e classifica la GPU reale (`readGlRenderer`).
- `SceneContent` monta una sola volta ambiente, 5 piattaforme, 5 mecha, stage fisico, range, proiettili, camera e DPR adattivo.
- `<Physics>` è **in pausa** finché nessuna baia è in test; quando una baia parte, la simulazione gira con passo fisso 60 Hz e loop indipendente dal render.
- `BayLighting` crea un proiettore per baia; in qualità bassa solo la baia attiva riceve luce dinamica.

### `MechaAssembly.tsx`
- Calcola `computeBuildStats` con `useMemo` sul loadout.
- Se la baia è attiva **e** in test → `PhysicsMecha`; altrimenti `StaticMecha`.
- `StaticMecha` è un semplice `<group>` con il modello: nessun corpo rigido, nessun costo fisico. Le altre quattro baie restano visibili ma statiche.
- `PhysicsMecha` è descritto in dettaglio in [fisica.md](fisica.md).

### `TestRange.tsx`
- `PhysicsStage`: pavimento statico e colonne delle piattaforme, sempre presenti.
- In test mode aggiunge il recinto fisico invisibile (4 pareti) e il bersaglio fisso.
- `TestTarget`: geometria corazzata, punto debole, barra HP, flash e cedimento a 0 HP.
- `ProjectileSystem`: si iscrive ai bus `fireBus` e `impactBus`, gestisce traccianti e particelle. Il danno viene applicato alla baia di origine del proiettile, anche se nel frattempo si cambia postazione.

### `CameraRig.tsx`
Tre preset, tutti ruotati con lo yaw della baia:
- **baia**: dietro e sopra il mecha, offset `(0, 4.7, 11.4)`, look-at a 2.7 m.
- **collaudo**: offset `(±8.5, 8.8, -9)` specchiato per le baie di destra, look-at `(0, 2.3, 6.5)`.
- **panoramica**: `(0, 13.5, 42)` verso `(0, 2.4, 0)`.

Le transizioni usano `camera-controls` con `smoothTime 0.55`; l'utente può orbitare/zoomare/traslare in ogni momento.

### `Effects.tsx`
Post-processing dipendente dalla qualità:
- **ALTA**: SSAO (16 campioni, 4 ring, `resolutionScale 0.6`) + Bloom con mipmap + ACES + Vignette.
- **BASSA**: niente SSAO; Bloom senza mipmap, ACES e Vignette restano perché definiscono l'identità visiva.

Dettagli e misure in [rendering-e-prestazioni.md](rendering-e-prestazioni.md).

## 3. Stato

Lo stato applicativo è in **Zustand**, diviso in due store.

### `useHangarStore` — stato del simulatore

| Campo | Tipo | Note |
| --- | --- | --- |
| `bays` | `BayState[]` | 5 baie, loadout + stato runtime |
| `activeBay` | `BayId` | baia in primo piano (default 3) |
| `cameraMode` | `'bay' \| 'overview'` | vista corrente |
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
  R->>R: StaticMecha → HoloPulse + SparkBurst
```

### Collaudo e fuoco

```mermaid
sequenceDiagram
  participant U as Utente
  participant S as useHangarStore
  participant P as PhysicsMecha
  participant B as fireBus
  participant PS as ProjectileSystem
  participant T as TestTarget
  U->>S: triggerFire()
  S->>S: fireTick++
  S-->>P: bay.fireTick cambia
  P->>P: per ogni arma: muzzle, direzione, rinculo
  P->>B: emit(ProjectileEvent)
  B-->>PS: nuovo tracciante
  PS->>PS: swept segment–sphere
  PS->>S: damageTarget(bayId, danno)
  S-->>T: targetHp / targetHitTick
  T->>T: barra HP, flash, cedimento
```

I bus (`fireBus`, `impactBus`, `shakeBus`) sono semplici emitter tipizzati in `src/lib/textures.ts`. Servono a disaccoppiare il mecha (che produce eventi) dal sistema proiettili e dagli FX (che li consumano), senza far passare ogni frame dallo store.

## 5. Sorgenti di verità

| Dato | File |
| --- | --- |
| Geometria baie, yaw, target | `src/data/bays.ts` |
| Catalogo moduli e mount | `src/data/partsCatalog.ts` |
| Loadout di fabbrica | `src/data/defaultBays.ts` |
| Statistiche derivate | `src/lib/stats.ts` |
| Livree | `src/lib/palette.ts` |
| Tipi di dominio | `src/types/mecha.ts` |
| Testi UI | componenti in `src/components/ui/` |

Nessuna posizione di baia o target è hard-coded nel renderer: tutto passa da `BAY_LAYOUTS`, `bayLocalToWorld`, `bayLocalDirection` e `targetWorldPosition`.

## 6. Scelte e compromessi

- **Fisica a passo fisso 60 Hz + `updateLoop="independent"`.** Con `timeStep="vary"` a 12–15 FPS un passo durava ~80 ms e i vincoli diventavano instabili: il mecha si ribaltava da solo. Il loop indipendente mantiene la simulazione in tempo reale anche su GPU lente.
- **Una sola simulazione attiva.** Le altre baie sono modelli statici: costo fisico e di rendering molto più basso.
- **Nessun asset esterno.** Texture, decal, hazard strip, segnaletica e glow sono generate su canvas (`src/lib/textures.ts`). Il repository resta leggero e non ci sono licenze di terze parti.
- **Modelli procedurali.** I mecha sono composti da primitive e greebles (`src/components/3d/parts/`), non da GLTF: ogni loadout è ricombinabile senza asset dedicati.
- **Qualità adattiva.** Il livello non è solo una preferenza: DPR, ombre, luci e post-processing cambiano insieme.
- **Persistenza minimale.** Solo baie e baia attiva sono persistite; lo stato di test è sempre azzerato al reload.
