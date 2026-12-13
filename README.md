<div align="center">

# AEGIS FOUNDRY

**Mechbay Control** — simulatore di hangar per mecha modulari

Electron 33 · React 18 · Three.js 0.170 · React Three Fiber 8 · Rapier 1.5 · TypeScript 5.6

</div>

![Panoramica dell'hangar](docs/assets/overview.jpg)

> **English.** AEGIS FOUNDRY is a 3D desktop app (Electron, React Three Fiber, Rapier physics)
> where you assemble, diagnose and test a modular mech inside a futuristic hangar: five bays,
> 25 parts and real physics, so every change to chassis, legs, arms, reactor and weapons
> affects mass, power, centre of mass and stability. An overloaded build can actually tip over.
> Run it with `npm install` and `npm run dev`.

AEGIS FOUNDRY è un'applicazione desktop 3D in cui si assembla, si diagnostica e si collauda un mecha modulare dentro un hangar militare futuristico. Cinque baie indipendenti, 25 moduli certificati, sei livree e una simulazione fisica reale: ogni modifica a telaio, gambe, braccia, reattore e armamento cambia massa, potenza, baricentro, stabilità e comportamento in collaudo.

Non è un videogioco a missioni: è un **banco di prova interattivo** con una UI da centro di controllo. L'obiettivo è rendere leggibile il rapporto causa/effetto tra progetto e fisica — una build sovraccarica o sbilanciata può davvero ribaltarsi.

---

## Indice

- [Caratteristiche](#caratteristiche)
- [Avvio rapido](#avvio-rapido)
- [Comandi](#comandi)
- [Struttura del progetto](#struttura-del-progetto)
- [Come funziona in 60 secondi](#come-funziona-in-60-secondi)
- [Documentazione](#documentazione)
- [Requisiti](#requisiti)
- [Stato del progetto e limiti noti](#stato-del-progetto-e-limiti-noti)
- [Licenza](#licenza)

---

## Caratteristiche

### Hangar e presentazione
- **5 baie** disposte ad arco (`BAY 01`–`BAY 05`), ognuna con piattaforma, decal, etichetta olografica, blocchi di sicurezza e illuminazione dedicata.
- **Vista baia** e **vista panoramica** con transizioni interpolate da `camera-controls`.
- **Regia di collaudo** che si specchia per le baie di destra: mecha in primo piano, bersaglio sul fondo della corsia.
- Barriere olografiche con shader procedurale, fari volumetrici, scanline e vignettatura.
- Sequenza di avvio con progresso reale e righe diagnostiche.

### Assemblaggio
- **25 moduli**: 4 telai, 5 gambe (bipedi, quadrupede, cingoli), 4 braccia, 8 armi, 4 reattori.
- **6 livree** (gunmetal, arctic, crimson, olive, void, desert).
- Equipaggiamento con **clic** o **drag & drop** su uno dei quattro hardpoint (`leftShoulder`, `rightShoulder`, `leftHand`, `rightHand`).
- Callsign personalizzabile, costo build, salvataggio/caricamento locale e reset di fabbrica.
- Blocchi di sicurezza: nessuna modifica mentre il collaudo è in corso.

### Diagnostica
- Massa totale e **carico strutturale** rispetto al limite delle gambe.
- **Bilancio energetico** (consumo vs. produzione del reattore).
- **Centro di massa** calcolato sui componenti reali.
- **Stabilità** e **baricentro** con avvisi `INFO`, `ATTENZIONE`, `CRITICO`.
- Riepilogo di corazza, rinculo cumulato, altezza e numero di moduli.
- Log operativo e notifiche toast.

### Collaudo fisico
- Simulazione **Rapier** con passo fisso a 60 Hz e loop indipendente dal frame rate.
- Corpo rigido composto per il telaio + braccia collegate da **giunti sferici**.
- Collider dedicati per gambe bipedi, quadrupedi e cingoli.
- **Rinculo reale** applicato al punto di volata e agli arti.
- **Stress test** con impatti cinematici sul tronco.
- Build instabili: impulso di collasso e perdita del controllo di assetto.
- Bersaglio corazzato con integrità 0–1000, barra HP, flash e cedimento.
- Proiettili balistici, missilistici ed energetici con **hit test swept** (nessun tunnelling anche a frame bassi).
- Particelle, onde d'urto e camera shake.

### Prestazioni
- Qualità **AUTO / ALTA / BASSA** con rilevamento della GPU.
- Risoluzione adattiva (DPR 0.6–0.9 in bassa) misurata sul frame rate reale.
- Instancing per strisce di pericolo e raggi delle piattaforme.
- Ombre di contatto "cotte" una sola volta in qualità bassa.
- Luce dinamica solo sulla baia attiva quando la qualità è bassa.
- Post-processing modulare: SSAO solo in alta, Bloom + ACES + Vignette sempre.

---

## Avvio rapido

Requisiti: **Node.js 20+** (consigliato 22 LTS) e npm.

```bash
npm install
npm run dev
```

`npm run dev` avvia Electron con hot reload del renderer tramite `electron-vite`.

Per provare la build di produzione:

```bash
npm run build
npm start
```

`npm run build` esegue prima il typecheck di main/preload e renderer, poi genera `out/`.

### Script disponibili

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | Avvia l'app in sviluppo con HMR |
| `npm run typecheck` | Typecheck separato di `electron/` e `src/` |
| `npm run build` | Typecheck + build di produzione in `out/` |
| `npm start` | Avvia l'anteprima della build già generata |
| `npm run preview` | Alias di `electron-vite preview` |

> Non è ancora configurato un packager (electron-builder/forge). Per distribuire l'app come installer vedere [docs/sviluppo.md](docs/sviluppo.md#packaging).

---

## Comandi

| Tasto | Azione |
| --- | --- |
| `1`–`5` | Seleziona la baia in primo piano |
| `O` | Alterna vista baia / panoramica |
| `T` | Avvia o termina il collaudo fisico |
| `F` | Ciclo di fuoco su tutti gli hardpoint |
| `S` | Stress test cinematico sul telaio |
| `M` | Attiva/spegne il gait procedurale |
| `R` | Sostituisce il bersaglio corazzato |
| `Q` | Cicla qualità grafica (AUTO → ALTA → BASSA) |
| `H` | Apre/chiude la guida |
| `Esc` | Chiude guida e notifiche |

**Camera:** trascina con il tasto sinistro per orbitare, rotella per lo zoom, tasto destro per traslare. La camera segue la baia attiva e inquadra il bersaglio durante il collaudo.

---

## Struttura del progetto

```text
Mech_Simulator/
├─ electron/
│  ├─ main.ts                 # finestra, switch anti-throttling, link esterni
│  └─ preload.ts              # bridge minimale (platform + versioni)
├─ src/
│  ├─ App.tsx                 # layout HUD, dock a schede, scorciatoie globali
│  ├─ main.tsx                # bootstrap React
│  ├─ index.css               # design system (Tailwind + componenti)
│  ├─ components/
│  │  ├─ 3d/                  # scena, camera, fisica, FX, materiali
│  │  │  ├─ HangarScene.tsx   # Canvas, luci, Physics, qualità, DPR adattivo
│  │  │  ├─ MechaAssembly.tsx # mecha statico + mecha fisico
│  │  │  ├─ MechaModel.tsx    # composizione modulare del modello
│  │  │  ├─ TestRange.tsx     # stage fisico, bersaglio, proiettili
│  │  │  ├─ BayPlatform.tsx   # piattaforma, barriere, decal, instancing
│  │  │  ├─ CameraRig.tsx     # preset camera baia/panoramica/test
│  │  │  ├─ Effects.tsx       # SSAO/Bloom/ACES/Vignette per qualità
│  │  │  ├─ HangarEnvironment.tsx
│  │  │  ├─ FX.tsx            # scintille, onde d'urto, impulsi olografici
│  │  │  ├─ materials.ts
│  │  │  └─ parts/            # Chassis, Legs, Arms, Reactor, Weapon, Greebles
│  │  └─ ui/                  # TopBar, Arsenal, Build, Hardpoint, Collaudo,
│  │                          # Log, Toast, Boot, Help, PerfMeter, primitives
│  ├─ data/
│  │  ├─ partsCatalog.ts      # 25 moduli + mount + resolver
│  │  ├─ defaultBays.ts       # loadout di fabbrica delle 5 baie
│  │  └─ bays.ts              # layout, trasformazioni locali→mondo, target
│  ├─ lib/
│  │  ├─ stats.ts             # calcolo deterministico della build
│  │  ├─ textures.ts          # texture procedurali + event bus
│  │  ├─ palette.ts           # livree
│  │  ├─ names.ts             # naming dei muzzle
│  │  └─ format.ts            # formattazione numeri/tempo + damping
│  ├─ store/
│  │  ├─ useHangarStore.ts    # stato baie, log, toast, persistenza
│  │  └─ useQualityStore.ts   # qualità grafica e rilevamento GPU
│  └─ types/mecha.ts          # modello di dominio tipizzato
├─ electron.vite.config.ts
├─ tailwind.config.js
└─ package.json
```

---

## Come funziona in 60 secondi

1. **Scegli una baia** con `1`–`5` o dal selettore in alto.
2. **Equipaggia** i moduli dall'Arsenale a sinistra: clic per installare, drag & drop per scegliere l'hardpoint.
3. **Leggi la diagnostica** nella scheda *Build*: carico, potenza, baricentro, stabilità e avvisi.
4. **Avvia il collaudo** con `T`. La baia si chiude, la fisica prende il controllo e la camera passa alla regia di test.
5. **Spara** con `F`, **stressa** il telaio con `S`, **sostituisci il bersaglio** con `R`.
6. **Termina** con `T` e torna a modificare la build.

Il flusso completo è descritto in [docs/manuale-operativo.md](docs/manuale-operativo.md).

---

## Documentazione

| Documento | Contenuto |
| --- | --- |
| [docs/README.md](docs/README.md) | Indice e mappa della documentazione |
| [docs/architettura.md](docs/architettura.md) | Processi, componenti, flusso dati, persistenza |
| [docs/manuale-operativo.md](docs/manuale-operativo.md) | Uso passo-passo, UI, comandi, camera, qualità |
| [docs/fisica.md](docs/fisica.md) | Rapier, collider, stabilità, rinculo, proiettili |
| [docs/dati-e-catalogo.md](docs/dati-e-catalogo.md) | Modello di dominio, catalogo completo, baie, salvataggi |
| [docs/rendering-e-prestazioni.md](docs/rendering-e-prestazioni.md) | Qualità, DPR adattivo, post-processing, profiling |
| [docs/sviluppo.md](docs/sviluppo.md) | Convenzioni, estensioni, debug, packaging |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Problemi comuni e soluzioni |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Come contribuire |
| [CHANGELOG.md](CHANGELOG.md) | Cronologia delle modifiche |

---

## Requisiti

- **Node.js 20+** e npm 10+
- **Windows 10/11**, macOS 12+ o Linux con driver grafici aggiornati
- WebGL 2 funzionante
- GPU dedicata consigliata per la qualità ALTA; GPU integrata supportata dalla qualità BASSA con DPR adattivo

L'app non richiede rete: tutto gira in locale e i salvataggi usano `localStorage`.

---

## Stato del progetto e limiti noti

Il progetto è **completo e utilizzabile** come simulatore/portfolio, ma non è un prodotto commerciale. In particolare:

- Una sola baia alla volta esegue il collaudo fisico; le altre restano statiche (scelta di prestazioni).
- I proiettili sono traccianti con hit test sul bersaglio, non corpi rigidi balistici completi.
- Le armi da mischia producono FX e rinculo ma non danno diretto al bersaglio.
- Il "gait procedurale" è un movimento di assetto, non una locomozione con pathfinding.
- Non c'è audio.
- Non c'è una suite di test automatica: la verifica avviene con typecheck, build e smoke test manuali/CDP.
- La persistenza è locale (`localStorage`), senza cloud né account.

Dettagli e possibili estensioni in [docs/sviluppo.md](docs/sviluppo.md#roadmap-tecnica).

---

## Repository

Il codice è pubblico su GitHub: [`Mech_Simulator`](https://github.com/gabrieleforestieri0912-lab/Mech_Simulator).

```bash
git clone https://github.com/gabrieleforestieri0912-lab/Mech_Simulator.git
cd Mech_Simulator
npm install
npm run dev
```

Il repository non contiene `node_modules`, `out/` né artefatti di build: si rigenerano con `npm install` e `npm run build`.

---

## Licenza

Rilasciato sotto licenza **MIT**. Vedi [LICENSE](LICENSE).

AEGIS FOUNDRY è un progetto dimostrativo: nomi, marchi e callsign sono di fantasia.
