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
| `tailwind.config.js` | font, colori (`void`, `panel`, `holo`, `ice`, `warning`, `danger`), animazioni |
| `postcss.config.js` | Tailwind + autoprefixer |
| `src/index.css` | design system e classi componente (`panel`, `btn`, `chip`, `tab`, `kbd`, …) |

## 2. Script e verifica

| Comando | Quando usarlo |
| --- | --- |
| `npm run typecheck` | dopo ogni modifica TypeScript |
| `npm run build` | prima di un commit/rilascio; include il typecheck |
| `npm run dev` | sviluppo con HMR |
| `npm start` | smoke test della build di produzione |

Non ci sono ESLint, Prettier o test runner configurati. La qualità è garantita da:
- TypeScript `strict`;
- typecheck separato per main/preload e renderer;
- build di produzione;
- smoke test manuale (o via CDP) delle funzioni critiche.

## 3. Convenzioni di codice

- **TypeScript strict**, nessun `any` non giustificato.
- **Alias `@/`** per tutti gli import interni al renderer.
- **Commenti in italiano**, identificatori in inglese. I commenti spiegano *perché*, non *cosa*.
- **Funzioni pure** per la logica di dominio (`computeBuildStats`, `bayLocalToWorld`, formatter).
- **Zustand** per lo stato condiviso; niente prop drilling oltre il necessario.
- **Componenti R3F** piccoli e con responsabilità chiara: scena, modello, parte, FX.
- **Nessun asset binario**: texture e decal sono procedurali.
- **Nessuna dipendenza nuova** senza motivo: il bundle è già pesante (Three + Rapier + postprocessing).

### Pattern utili

**Selettori mirati** per evitare render inutili:

```ts
const bay = useActiveBay()
const testMode = useHangarStore((s) => s.bays[s.activeBay - 1]?.testMode ?? false)
```

**Calcolo derivato memoizzato**:

```ts
const stats = useMemo(() => computeBuildStats(bay.loadout), [bay.loadout])
```

**Event bus** per FX e proiettili:

```ts
fireBus.emit({ origin, direction, speed, damage, color, size, kind })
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
| posizioni baie / target | `src/data/bays.ts` |
| formule di stabilità | `src/lib/stats.ts` |
| fisica, collider, rinculo | `src/components/3d/MechaAssembly.tsx` |
| proiettili, bersaglio, recinto | `src/components/3d/TestRange.tsx` |
| camera | `src/components/3d/CameraRig.tsx` |
| qualità / DPR / luci | `HangarScene.tsx`, `Effects.tsx`, `useQualityStore.ts` |
| piattaforme / barriere | `BayPlatform.tsx` |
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
3. Aggiorna `HelpOverlay` e l'HUD.
4. Verifica che il focus su input testuali continui a bloccare la scorciatoia.

### Esempio: nuova statistica

1. Campo in `BuildStats` (`src/types/mecha.ts`).
2. Calcolo in `computeBuildStats` (`src/lib/stats.ts`).
3. Eventuale warning con severità.
4. Visualizzazione in `BuildPanel`/`TestPanel`.
5. Se influenza la fisica, collegalo in `MechaAssembly`.

### Esempio: nuova arma

1. Oggetto in `WEAPON_PARTS` con `visual` esistente (`rail`, `gatling`, `missile`, `plasma`, `blade`, `cannon`, `laser`, `mortar`).
2. Verifica danni/cadenza/rinculo rispetto alle altre armi.
3. Prova equipaggiamento su spalla e mano.
4. Prova una volata: il bersaglio deve perdere HP in modo plausibile.

### Esempio: nuovo tipo di gamba

1. Estendi `LegType` in `types/mecha.ts`.
2. Aggiungi il modello in `LegsModel.tsx`.
3. Aggiungi il ramo collider in `MechaAssembly.tsx`.
4. Verifica spawn, stabilità, recinto e stress test.

## 7. Packaging

Il progetto non include un packager. Per distribuire un installer si può aggiungere `electron-builder`:

```bash
npm install --save-dev electron-builder
```

Configurazione minima in `package.json`:

```json
{
  "scripts": {
    "dist": "npm run build && electron-builder"
  },
  "build": {
    "appId": "foundry.aegis.mechbay",
    "productName": "AEGIS FOUNDRY",
    "files": ["out/**/*", "package.json"],
    "directories": { "output": "release" },
    "win": { "target": "nsis" },
    "mac": { "target": "dmg" },
    "linux": { "target": "AppImage" }
  }
}
```

Poi:

```bash
npm run dist
```

`release/` è già in `.gitignore`. Verifica la licenza delle dipendenze e includi i font (`@fontsource`) nel bundle: sono già importati da `src/main.tsx`.

## 8. Checklist prima di un commit

```bash
npm run typecheck
npm run build
```

Poi, in app:

- [ ] boot completato senza errori in console;
- [ ] cambio baia `1`–`5`;
- [ ] equipaggiamento con clic e drag & drop;
- [ ] ricerca e categorie dell'Arsenale;
- [ ] diagnostica aggiornata (carico, potenza, baricentro);
- [ ] salva/carica/reset;
- [ ] avvio test, fuoco, stress, reset target, stop test;
- [ ] cambio baia durante il test → interruzione pulita;
- [ ] vista panoramica e ritorno;
- [ ] qualità AUTO/ALTA/BASSA;
- [ ] guida `H` e chiusura `Esc`;
- [ ] nessuna eccezione in console;
- [ ] FPS accettabili sulla macchina target.

## 9. Roadmap tecnica

Idee coerenti con l'architettura attuale, in ordine di rapporto valore/costo:

1. **Test automatici** con Vitest per `computeBuildStats`, `bayLocalToWorld`, `getMountPositions`, merge dello store e classificazione GPU.
2. **Danno da mischia**: applicare danno quando il bersaglio è entro `range` e il mecha è in assetto.
3. **Proiettili fisici opzionali**: corpi Rapier a massa ridotta per urti con pareti e bersaglio.
4. **Audio procedurale**: WebAudio per motori, spari, impatti, allarmi.
5. **LOD e culling** per le baie inattive.
6. **Packaging** multipiattaforma con electron-builder e firma.
7. **Localizzazione** IT/EN con un dizionario centralizzato.
8. **Accessibilità**: focus visibile, navigazione da tastiera completa, riduzione del motion.
9. **Salvataggi nominati** (più slot per baia, export/import JSON).
10. **Modalità sfida**: budget di costo/massa e obiettivi di collaudo.

## 10. Licenza e contributi

Licenza MIT (vedi [LICENSE](../LICENSE)). Prima di una PR: typecheck, build e checklist sopra. Vedi [CONTRIBUTING.md](../CONTRIBUTING.md).
