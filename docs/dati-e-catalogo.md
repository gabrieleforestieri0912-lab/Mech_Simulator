# Dati, catalogo e salvataggi

Questa pagina è il riferimento dei numeri del progetto: modello di dominio, catalogo completo, baie, loadout di fabbrica e formato dei salvataggi.

## 1. Modello di dominio

Tutto è definito in `src/types/mecha.ts`.

| Tipo | Ruolo |
| --- | --- |
| `Vec3` | tupla `[x, y, z]` in metri |
| `PartCategory` | `chassis` \| `legs` \| `arms` \| `weapon` \| `reactor` |
| `PartTier` | `I` \| `II` \| `III` \| `IV` |
| `LegType` | `biped` \| `quad` \| `tracks` |
| `WeaponClass` | `ballistic` \| `missile` \| `melee` \| `energy` |
| `MountId` | `leftShoulder` \| `rightShoulder` \| `leftHand` \| `rightHand` |
| `EquipSlot` | `MountId` + `chassis` \| `legs` \| `arms` \| `reactor` |
| `BayId` | `1`–`5` |
| `PaintScheme` | `gunmetal` \| `arctic` \| `crimson` \| `olive` \| `void` \| `desert` |
| `Loadout` | ids dei moduli + armi per mount + livrea + callsign + ruolo |
| `BayState` | loadout + stato runtime (`testMode`, `engineOn`, tick, HP) |
| `BuildStats` | statistiche derivate calcolate da `computeBuildStats` |

Campi comuni a ogni parte (`BasePart`):

| Campo | Unità | Note |
| --- | --- | --- |
| `id` | — | univoco, usato in salvataggi e lookup |
| `name` | — | nome commerciale |
| `manufacturer` | — | AEGIS DYNAMICS / KESTREL SYSTEMS / ORBITAL FOUNDRIES |
| `category` | — | discriminante del tipo |
| `tier` | — | badge I–IV |
| `description` | — | testo UI |
| `weight` | kg | per le parti accoppiate è la massa della coppia |
| `power` | MW | negativo = consumo, positivo = produzione |
| `armor` | HP | integrità strutturale |
| `recoil` | N·s | rating di rinculo |
| `cost` | CR | costo build |
| `accent`, `emissive` | colore | opzionali, usati dal renderer |

Campi specifici:

- **Chassis**: `silhouette` (torso, `hipWidth`, `shoulderY`, tipo di testa), `hardpoints`, `style`, `plating`.
- **Legs**: `legType`, `maxLoad`, `stability`, `hipHeight`, `supportWidth`, `supportDepth`, `stride`.
- **Arms**: `style`, `weaponSlotsPerArm`, `length`, `recoilAbsorb`.
- **Weapon**: `weaponClass`, `visual`, `damage`, `rateOfFire`, `projectileSpeed`, `range`, `recoilImpulse`, `barrelLength`, `tracerColor`, `blastRadius`.
- **Reactor**: `heat`, `coreColor`, `spinUp`.

## 2. Catalogo completo (25 moduli)

### Telai — 4

| ID | Nome | Costruttore | Tier | Massa | Potenza | Corazza | Torso (m) | Spalla Y | Hardpoint |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| `chassis-aegis-7` | AEGIS-7 BASTION | AEGIS DYNAMICS | III | 8.200 kg | −1.4 MW | 3.400 | 1.9×1.7×1.15 | 3.72 | 2 heavy |
| `chassis-viper-9` | VIPER-9 STILETTO | KESTREL SYSTEMS | II | 5.400 kg | −0.8 MW | 1.900 | 1.5×1.5×0.95 | 3.52 | 2 medium |
| `chassis-titan-3` | TITAN-3 COLOSSUS | AEGIS DYNAMICS | IV | 12.800 kg | −2.2 MW | 5.200 | 2.5×2.0×1.4 | 4.00 | 2 heavy |
| `chassis-nomad-4` | NOMAD-4 WARDEN | ORBITAL FOUNDRIES | II | 6.800 kg | −1.0 MW | 2.600 | 1.75×1.62×1.05 | 3.62 | 2 medium |

### Gambe — 5

| ID | Nome | Tier | Massa | Potenza | Corazza | Tipo | Portata | Stabilità | Hip height | Supporto (L×P) |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| `legs-atlas-biped` | ATLAS H-BIPED | III | 4.200 kg | −1.8 MW | 1.800 | biped | 26.000 kg | 88 | 2.32 m | 1.6×1.5 |
| `legs-scout-biped` | SCOUT L-BIPED | I | 2.600 kg | −1.0 MW | 1.000 | biped | 15.000 kg | 72 | 2.15 m | 1.3×1.3 |
| `legs-bastion-quad` | BASTION QUADRUPED | IV | 6.800 kg | −2.4 MW | 2.600 | quad | 34.000 kg | 96 | 2.05 m | 2.0×2.0 |
| `legs-mk4-tracks` | MK-4 SIEGE TRACKS | III | 7.600 kg | −2.6 MW | 3.000 | tracks | 42.000 kg | 92 | 1.65 m | 1.8×2.2 |
| `legs-ghost-biped` | GHOST V-BIPED | II | 3.600 kg | −1.4 MW | 1.400 | biped | 20.000 kg | 80 | 2.45 m | 1.4×1.4 |

### Braccia — 4

| ID | Nome | Tier | Massa | Potenza | Corazza | Stile | Lunghezza | Assorbimento rinculo |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| `arms-bulwark` | BULWARK HEAVY ARMS | III | 3.200 kg | −1.1 MW | 1.200 | heavy | 1.90 m | 0.82 |
| `arms-raptor` | RAPTOR MEDIUM ARMS | II | 2.100 kg | −0.6 MW | 700 | medium | 1.75 m | 0.64 |
| `arms-seraph` | SERAPH LIGHT ARMS | I | 1.400 kg | −0.4 MW | 500 | light | 1.65 m | 0.52 |
| `arms-hydra` | HYDRA BRAWLER ARMS | IV | 2.800 kg | −0.9 MW | 1.500 | brawler | 1.85 m | 0.70 |

> `recoilAbsorb` è attualmente un dato di catalogo mostrato nella UI; la fisica applica il rinculo dell'arma al braccio e al torso tramite gli impulsi descritti in [fisica.md](fisica.md).

### Armi — 8

| ID | Nome | Tier | Massa | Potenza | Classe | Danno | Cadenza | Velocità | Portata | Rinculo | Impulso |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `wpn-railgun-mk9` | MK-9 RAILGUN | IV | 1.800 kg | −2.2 MW | ballistic | 480 | 0.55/s | 140 m/s | 90 m | 34 | 34 |
| `wpn-vulcan-v30` | VULCAN V-30 | II | 1.200 kg | −1.4 MW | ballistic | 55 | 14/s | 120 m/s | 60 m | 7 | 5 |
| `wpn-hydra-6` | HYDRA-6 MISSILE POD | III | 1.600 kg | −0.6 MW | missile | 720 | 0.35/s | 55 m/s | 120 m | 12 | 10 |
| `wpn-plasma-lance` | LANCE P-7 PLASMA | III | 1.400 kg | −3.2 MW | energy | 340 | 1.1/s | 85 m/s | 80 m | 16 | 13 |
| `wpn-reaper-blade` | REAPER THERMAL BLADE | III | 900 kg | −1.0 MW | melee | 650 | 0.8/s | — | 4 m | 2 | 3 |
| `wpn-marauder-40` | MARAUDER 40 AUTOCANNON | II | 2.200 kg | −1.0 MW | ballistic | 240 | 2.2/s | 110 m/s | 85 m | 26 | 24 |
| `wpn-helios-l2` | HELIOS L-2 LASER BATTERY | III | 1.100 kg | −2.8 MW | energy | 130 | 6/s | 200 m/s | 100 m | 3 | 2 |
| `wpn-quake-mortar` | QUAKE SIEGE MORTAR | IV | 2.600 kg | −1.2 MW | ballistic | 980 | 0.18/s | 45 m/s | 150 m | 42 | 40 |

### Reattori — 4

| ID | Nome | Tier | Massa | Produzione | Corazza | Calore | Spin-up |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `reactor-atlas-fusion` | ATLAS FUSION CORE | III | 2.100 kg | +12.0 MW | 500 | 40 °C | 1.4 s |
| `reactor-viper-cold` | VIPER COLD FUSION | II | 1.200 kg | +7.0 MW | 300 | 20 °C | 1.0 s |
| `reactor-helios-antimatter` | HELIOS ANTIMATTER CORE | IV | 3.200 kg | +20.0 MW | 600 | 95 °C | 2.1 s |
| `reactor-nomad-cell` | NOMAD HYDROGEN CELL | II | 1.600 kg | +9.0 MW | 380 | 30 °C | 0.8 s |

## 3. Baie

`src/data/bays.ts` è la sorgente di verità per posizioni e target.

| Baia | Nome | Settore | Posizione (x, z) | Yaw | Callsign | Ruolo | Livrea |
| --- | --- | --- | --- | ---: | --- | --- | --- |
| 1 | BAY 01 | A-01 | (−20, −2) | +0.38 rad | VALKYRIE | ASSAULT / LINE BREAKER | gunmetal |
| 2 | BAY 02 | A-02 | (−10, +1) | +0.20 rad | WRAITH | RECON / AMBUSH | arctic |
| 3 | BAY 03 | A-03 | (0, +2.5) | 0 | GOLIATH | SIEGE / AREA DENIAL | olive |
| 4 | BAY 04 | A-04 | (+10, +1) | −0.20 rad | SENTINEL | GARRISON / PATROL | desert |
| 5 | BAY 05 | A-05 | (+20, −2) | −0.38 rad | REVENANT | EXPERIMENTAL / OVERCLOCK | void |

Costanti:

```ts
PLATFORM_TOP = 0.36          // superficie calpestabile
TARGET_LOCAL_OFFSET = [0, 0, 12.5]
TARGET_CENTER_Y = 2.7
```

Trasformazioni:

```ts
bayLocalToWorld(id, local)   // rotazione Y + traslazione baia
bayLocalDirection(id, local) // sola rotazione
targetWorldPosition(id)      // centro del bersaglio nel mondo
```

## 4. Loadout di fabbrica

`src/data/defaultBays.ts` definisce i cinque mecha iniziali. Valori derivati calcolati con `computeBuildStats`:

| Baia | Callsign | Massa | Portata | Carico | Potenza (out / draw) | Bilancio | Corazza | Rinculo | Stabilità | Baricentro | Altezza | Armi |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | VALKYRIE | 23.400 kg | 26.000 kg | 90.0% | 12.0 / 11.3 MW | +0.7 | 7.950 | 64 | 91 | 98 | 5.07 m | 4 |
| 2 | WRAITH | 13.800 kg | 15.000 kg | 92.0% | 7.0 / 7.4 MW | −0.4 | 4.230 | 12 | 70 | 94 | 4.70 m | 3 |
| 3 | GOLIATH | 32.000 kg | 34.000 kg | 94.1% | 20.0 / 8.3 MW | +11.7 | 11.200 | 80 | 91 | 94 | 5.10 m | 3 |
| 4 | SENTINEL | 21.500 kg | 42.000 kg | 51.2% | 9.0 / 6.6 MW | +2.4 | 7.330 | 33 | 93 | 97 | 4.32 m | 2 |
| 5 | REVENANT | 19.200 kg | 26.000 kg | 73.8% | 7.0 / 12.9 MW | −5.9 | 6.080 | 55 | 83 | 98 | 4.87 m | 4 |

Avvisi attesi sulle configurazioni di fabbrica:

- **WRAITH**: carico al 92% (attenzione) e deficit energetico di 0.4 MW (critico).
- **GOLIATH**: carico al 94.1% (attenzione) e rinculo cumulato 80 N·s (attenzione).
- **REVENANT**: deficit energetico di 5.9 MW (critico).
- **VALKYRIE** e **SENTINEL**: nessun avviso.

Questi avvisi sono intenzionali: mostrano che la diagnostica funziona anche sulle build predefinite. WRAITH e REVENANT restano collaudabili e stabili, ma con penalità.

### Armi di fabbrica per baia

| Baia | leftShoulder | rightShoulder | leftHand | rightHand |
| --- | --- | --- | --- | --- |
| 1 | HYDRA-6 | MK-9 RAILGUN | REAPER BLADE | LANCE P-7 |
| 2 | — | HELIOS L-2 | REAPER BLADE | VULCAN V-30 |
| 3 | HYDRA-6 | QUAKE MORTAR | — | MARAUDER 40 |
| 4 | MARAUDER 40 | VULCAN V-30 | — | — |
| 5 | LANCE P-7 | HELIOS L-2 | REAPER BLADE | MK-9 RAILGUN |

## 5. Mount e disponibilità

`getMountPositions(loadout)` calcola le posizioni locali rispetto alla radice del mecha (piedi a `Y = 0`):

```text
shoulderX = torso.width / 2 + 0.44
handX     = torso.width / 2 + 0.55
handY     = shoulderY − arms.length

leftShoulder  = (−shoulderX, shoulderY, 0.05)   sempre disponibile
rightShoulder = ( shoulderX, shoulderY, 0.05)   sempre disponibile
leftHand      = (−handX, handY, 0.42)           richiede braccia
rightHand     = ( handX, handY, 0.42)           richiede braccia
```

Senza braccia, gli slot delle mani sono `available: false` e la UI li mostra barrati.

## 6. Salvataggi

### Stato automatico — `aegis-hangar-state-v1`

Scritto dal middleware `persist` di Zustand. Contiene solo `bays` e `activeBay`.

```json
{
  "state": {
    "bays": [
      {
        "id": 1,
        "loadout": {
          "chassisId": "chassis-aegis-7",
          "legsId": "legs-atlas-biped",
          "armsId": "arms-bulwark",
          "reactorId": "reactor-atlas-fusion",
          "weapons": {
            "rightShoulder": "wpn-railgun-mk9",
            "leftShoulder": "wpn-hydra-6",
            "leftHand": "wpn-reaper-blade",
            "rightHand": "wpn-plasma-lance"
          },
          "paint": "gunmetal",
          "callsign": "VALKYRIE",
          "role": "ASSAULT / LINE BREAKER"
        },
        "testMode": false,
        "engineOn": false,
        "fireTick": 0,
        "stressTick": 0,
        "targetHp": 1000,
        "targetHitTick": 0,
        "lastEquip": null
      }
    ],
    "activeBay": 1
  },
  "version": 1
}
```

Il `merge` è difensivo: ricostruisce le baie dai default, forza test/motori spenti, HP a 1000 e scarta log, toast, boot e guida.

### Build salvate — `aegis.mechbay.builds.v1`

```json
{
  "1": {
    "loadout": { "...": "..." },
    "savedAt": "2026-12-02T10:15:30.000Z"
  },
  "3": {
    "loadout": { "...": "..." },
    "savedAt": "2026-12-02T10:20:00.000Z"
  }
}
```

`loadBuild` valida che telaio, gambe e reattore esistano prima di applicare il loadout. Una build corrotta produce un toast critico, non un crash.

### Qualità — `aegis.mechbay.quality.v1`

Valori ammessi: `auto`, `high`, `low`.

## 7. Aggiungere un modulo

1. **Apri** `src/data/partsCatalog.ts` e aggiungi l'oggetto all'array della categoria giusta (`CHASSIS_PARTS`, `LEGS_PARTS`, `ARMS_PARTS`, `WEAPON_PARTS`, `REACTOR_PARTS`).
2. **Rispetta il tipo**: usa un `id` univoco e tutti i campi obbligatori della categoria. TypeScript segnalerà i mancanti.
3. **Non serve altro per il catalogo**: `ALL_PARTS`, `PART_INDEX` e `PARTS_BY_CATEGORY` sono derivati automaticamente.
4. **Verifica il renderer**:
   - una nuova arma con `visual` già supportato funziona subito;
   - un nuovo `visual` richiede un caso in `src/components/3d/parts/WeaponModel.tsx`;
   - un nuovo `legType` richiede un ramo in `LegsModel.tsx` **e** un ramo collider in `MechaAssembly.tsx`.
5. **Verifica la UI**: il modulo compare nell'Arsenale, nella ricerca e nei conteggi.
6. **Esegui**:

```bash
npm run typecheck
npm run build
```

7. **Prova in app**: equipaggialo, controlla la diagnostica, avvia un collaudo e spara.

### Aggiungere una baia

Le baie sono fortemente tipizzate su `BayId = 1 | 2 | 3 | 4 | 5`. Per aggiungerne una:

1. estendi `BayId` in `src/types/mecha.ts`;
2. aggiungi il layout in `BAY_LAYOUTS` (`src/data/bays.ts`);
3. aggiungi il loadout in `DEFAULT_LOADOUTS` e l'id in `createDefaultBays`;
4. aggiorna i riferimenti `[1, 2, 3, 4, 5]` (store, merge, scorciatoie, HUD);
5. verifica camera, target e recinto fisico: usano tutti `getBayLayout`/`targetWorldPosition`, quindi non richiedono offset hard-coded.

## 8. Estendere il modello di dominio

Se aggiungi un campo a una parte:

1. aggiungilo all'interfaccia in `src/types/mecha.ts`;
2. valorizzalo nel catalogo;
3. usalo in `computeBuildStats` se deve influenzare la diagnostica;
4. mostralo in `InventoryPanel`/`BuildPanel` se deve essere visibile;
5. se influenza la fisica, collegalo in `MechaAssembly`.

Se aggiungi una statistica derivata:

1. campo in `BuildStats`;
2. calcolo in `computeBuildStats`;
3. eventuale warning;
4. visualizzazione in `BuildPanel` o `TestPanel`.
