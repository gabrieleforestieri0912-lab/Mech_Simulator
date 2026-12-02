# Rendering e prestazioni

L'hangar deve girare su GPU discrete e integrate. La strategia è **adattiva**: si parte dal livello prudente, si misura la GPU reale e il frame rate, poi si riducono risoluzione, ombre, luci e post-processing finché il collaudo resta fluido.

## 1. Livelli di qualità

`src/store/useQualityStore.ts` definisce:

```ts
type QualityTier = 'high' | 'low'
type QualityPreference = 'auto' | QualityTier
```

| Preferenza | Comportamento |
| --- | --- |
| `auto` | usa il livello rilevato dalla GPU |
| `high` | forza ALTA |
| `low` | forza BASSA |

Il pulsante `QUALITÀ` (o `Q`) cicla `AUTO → ALTA → BASSA → AUTO` e salva la scelta in `aegis.mechbay.quality.v1`.

### Rilevamento GPU

All'avvio il livello è `low`. In `Canvas.onCreated` viene letto il renderer WebGL reale (`WEBGL_debug_renderer_info`) e classificato:

```ts
// sempre low
swiftshader | llvmpipe | lavapipe | basic render | software | mesa offscreen

// high
geforce | rtx | gtx | quadro | radeon (rx|pro|vii) | rx 3-4 cifre |
apple m1/m2/... | arc | intel arc | adreno | mali-g7/8/9

// high (fallback)
nvidia | radeon | apple

// low (integrata storica)
intel
```

Una stringa vuota, `none` o `unknown` produce `low`. La stringa è visibile nel tooltip del pulsante qualità.

## 2. Risoluzione

| Livello | DPR |
| --- | --- |
| ALTA | `[1, 1.8]` |
| BASSA | `[0.6, 0.85]` |

In qualità bassa `AdaptiveResolution` misura gli FPS ogni **1800 ms**:

```text
fps < 20  → dpr = max(0.60, dpr − 0.05)
fps > 34  → dpr = min(0.90, dpr + 0.03)
```

Il DPR parte da **0.85**. La UI è DOM e resta nitida: solo il canvas 3D viene renderizzato a risoluzione ridotta.

> Il DPR è una risoluzione di *rendering*: Three.js la moltiplica per le dimensioni CSS del canvas. A 1305×674 CSS con DPR 0.85 il buffer è circa 1109×573.

## 3. Post-processing

`src/components/3d/Effects.tsx` monta un solo `EffectComposer`, ricreato al cambio di livello (`key={tier}`).

| Pass | ALTA | BASSA |
| --- | --- | --- |
| SSAO | 16 campioni, 4 ring, radius 0.075, intensity 16, resolutionScale 0.6 | assente |
| Bloom | mipmap blur, intensity 0.85, threshold 0.72, radius 0.72 | intensity 0.72, threshold 0.76, radius 0.62, no mipmap |
| Tone mapping | ACES Filmic | ACES Filmic |
| Vignette | offset 0.22, darkness 0.72 | idem |

L'SSAO è il pass più costoso ed è il primo a sparire. Bloom, ACES e vignetta restano perché danno l'identità visiva dell'hangar. Il canvas usa `toneMapping = NoToneMapping` e lascia il tone mapping al composer.

## 4. Luci e ombre

### Luci globali
- `ambientLight` 0.62;
- `hemisphereLight` 0.85;
- `directionalLight` con ombre, mappa 2048 (ALTA) / 1024 (BASSA);
- tre `pointLight` d'ambiente;
- `Environment` con sei `Lightformer` (nessun HDRI esterno), risoluzione 256 (ALTA) / 128 (BASSA), `frames={1}`.

### Luci per baia
`BayLighting` crea un proiettore con target dedicato e un point light del colore della livrea.

```ts
const withLights = highQuality || active
```

In qualità bassa **solo la baia attiva** riceve luce dinamica: le altre restano leggibili grazie a emissive e ambiente. Il proiettore proietta ombre solo se la baia è attiva **e** la qualità è alta.

### Ombre di contatto
`ContactShadows` è montato solo sulla baia attiva:
- ALTA: `frames={Infinity}`, risoluzione 256, blur 2.6;
- BASSA: `frames={1}` (cotizzata una volta), risoluzione 128, blur 1.8.

## 5. Geometria e draw call

### Instancing
Le piattaforme hanno 32 strisce di pericolo e 8 raggi ciascuna. Invece di 40 mesh per baia (200 totali), vengono usati due batch `Instances` per baia:

```tsx
<Instances limit={32}>…32 Instance…</Instances>
<Instances limit={8}>…8 Instance…</Instances>
```

Risultato: **2 draw call per baia** invece di 40.

### Modelli procedurali
I mecha non usano GLTF: ogni parte è composta da primitive (`boxGeometry`, `cylinderGeometry`, `capsuleGeometry`, `torusGeometry`) e greebles. Vantaggi: nessun asset da caricare, loadout ricombinabile, repository leggero. Svantaggio: più draw call rispetto a un mesh unico ottimizzato.

### Texture procedurali
`src/lib/textures.ts` genera su canvas, una sola volta e con cache:
- normal map delle piastre (rumore multi-scala, giunzioni, rivetti);
- hazard strip giallo/nere;
- griglia metallica delle piattaforme;
- glow radiale per le particelle;
- decal baia, etichette olografiche, insegna hangar, marking.

Nessuna texture viene caricata dalla rete.

## 6. Costo della scena

Misure indicative raccolte durante lo sviluppo su una GPU integrata Intel UHD 620, finestra in primo piano, canvas ~1305×674:

| Configurazione | FPS |
| --- | ---: |
| Qualità bassa, DPR 0.85 | 12–15 |
| Qualità bassa, DPR 0.6 | ~19 |
| Canvas 760×430 | ~31 |
| Scena vuota (solo ambiente) | ~32 |
| 4 mecha inattivi nascosti | 12.6 → 18.7 |

Conclusioni:
- il costo dominante è il **fill rate** e il numero di mecha visibili;
- nascondere i quattro mecha inattivi recupera circa il **48%** del frame time;
- disattivare le ombre non cambiava gli FPS in modo misurabile;
- rimuovere il Bloom cambiava gli FPS di ~0.6: non vale la perdita visiva;
- la finestra occlusa scende a ~1 FPS nonostante gli switch: il rendering non è prioritario quando non è visibile.

Questi numeri dipendono da driver, risoluzione e CPU: usali come ordine di grandezza, non come benchmark.

## 7. Misurare

1. **PerfMeter** in basso mostra gli FPS reali (finestra di 1 s) e il livello attivo.
2. `Q` forza ALTA/BASSA per confrontare.
3. Per misure affidabili porta la finestra in primo piano: un'app occlusa non rende.
4. Per profiling più profondo, avvia Electron con `--remote-debugging-port=9222` e usa il Performance panel di DevTools (`Ctrl+Shift+I` in sviluppo, o `--inspect` sul renderer).

### Collo di bottiglia tipici

| Sintomo | Prima leva |
| --- | --- |
| FPS bassi ovunque | `Q` → BASSA; riduci la finestra |
| FPS bassi solo in test | meno luci/ombre, DPR più basso, meno proiettili |
| Cali durante il fuoco | riduci `count` degli `SparkBurst`, limita i proiettili attivi |
| Cali con 5 baie visibili | nascondi i mecha inattivi o usa LOD |
| Primo frame lento | texture procedurali: sono generate una volta, ma la prima volta costano |

## 8. Ottimizzazioni già applicate

- `frameloop="always"` ma fisica in pausa fuori dal test.
- Mecha inattivi statici (nessun `RigidBody`).
- Un solo `RigidBody` composto per il telaio + due per le braccia, non un corpo per segmento.
- Instancing per gli elementi ripetuti delle piattaforme.
- `Environment` con `frames={1}`: l'IBL non viene ricalcolato ogni frame.
- `ContactShadows` con `frames={1}` in bassa.
- Luci dinamiche solo sulla baia attiva in bassa.
- SSAO solo in alta.
- Texture e decal in cache.
- Proiettili come mesh leggere senza fisica.
- `AdaptiveResolution` con isteresi (soglie 20/34 FPS) per evitare oscillazioni.

## 9. Idee per il futuro

- **LOD** per i mecha lontani (versione a bassa poligoneria).
- **Frustum culling** esplicito o `visible` per le baie fuori campo.
- **Instancing** dei greebles ripetuti tra baie.
- **Bake** delle ombre statiche dell'hangar.
- **WebGL2 queries** per misurare il tempo GPU, non solo gli FPS.
- **Opzione "solo baia attiva"** che nasconde le altre quattro piattaforme in panoramica.
- **Texture compression** se in futuro si passasse a GLTF.
