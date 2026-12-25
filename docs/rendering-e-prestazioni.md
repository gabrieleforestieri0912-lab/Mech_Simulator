# Rendering e prestazioni

L'obiettivo è **60 fotogrammi al secondo con una scheda video dedicata**, a risoluzione piena; con una integrata la risoluzione scende per restare fluidi: nelle scene più pesanti sulla Intel UHD di riferimento si misurano 41–55 fps (§1, misure del 21 dicembre 2026, verifica). Questo documento spiega come è costruita la scena per arrivarci, come si misura e cosa non va reintrodotto.

## 1. Il conto di un fotogramma

Misure storiche sulla macchina di riferimento (Intel UHD integrata, finestra Electron 1520×777), nell'app di sviluppo a finestra visibile, qualità automatica (= bassa), prese prima che i mech diventassero modelli `.glb` (24.000–31.000 triangoli ciascuno): oggi la panoramica sulla integrata fa meno (vedi le misure della verifica più sotto):

| Situazione | fps | Risoluzione |
| --- | --- | --- |
| Panoramica, sei mecha | 60 | piena |
| Vista baia | 59–60 | scende per qualche secondo al 95% entrando |
| Collaudo: fermo, fuoco, marcia | 59–60 | piena |
| Collaudo del Titan con fuoco | 59,5 | scende all'80% durante la raffica |

**Misure del 13 dicembre 2026, dopo campo di prova, interfacce d'attacco e dettagli.** Lo schermo della macchina di riferimento era passato a 165 Hz, quindi i numeri non si confrontano con la tabella sopra: i fotogrammi si allineano a multipli di 6 ms e la risoluzione adattiva, che punta ai 60, scende prima. Risoluzione scelta dalla regolazione: panoramica 85%, vista baia 85%, collaudo in città 80%, collaudo del Titan con fuoco 75%. Confronto nella stessa sessione, a risoluzione piena: i sei mecha pesano circa 6 ms per fotogramma, come prima dei dettagli; la panoramica ha 111 draw call e 262.000 triangoli.

**Misure del 21 dicembre 2026, scheda integrata e dedicata.** Il portatile di riferimento ha anche una GeForce RTX 3050, ma Electron sceglieva l'integrata: ora l'app chiede la dedicata. Renderer di sviluppo in un browser senza finestra, 1536×816 punti con lo schermo al 125% (piena = 1920×1020), Windows in risparmio energia. I tempi della scheda video sono alla risoluzione piena.

| Scena | Intel, prima | RTX, prima | RTX, dopo |
| --- | --- | --- | --- |
| Panoramica | 42 fps a 998×530 | 60 fps a 1920×1020, 3,8 ms | 60 fps a 1920×1020, 4,5 ms |
| Vista baia | 60 fps a 1152×612 | 59 fps a 1536×816, 5,6 ms | 61 fps a 1920×1020, 4,8 ms |
| Scontro in cabina | 37 fps a 998×530 | 60 fps a 1536×816, 7,5 ms | 58 fps a 1920×1020, 4,8 ms |

Vernice più ricca e cabina nuova non spostano gli fps dell'integrata oltre il rumore: Scontro alternato quattro volte, 30 e 26 prima, 33 e 31 dopo. L'avvio costa circa 0,7 s in più, per disegnare le texture da 1024 punti.

**Misure della verifica del 21 dicembre 2026** (versione 1.11.0; renderer di sviluppo in Edge senza finestra, viewport 1920×1080; draw call e triangoli da `__hangar.measure(1920, 1080, 8)`, fps contati per 5 s alla risoluzione scelta dalla regolazione adattiva):

| Scheda video | Scena | fps | Risoluzione | GPU ms (a 1920×1080) | Draw call | Triangoli |
| --- | --- | --- | --- | --- | --- | --- |
| Intel UHD | Panoramica | 41,5–47,0 | 0,65 | 30,3–31,6 | 168 | 626.000 |
| Intel UHD | Poligono | 46,2–55,4 | 0,70 | 11,4–12,8 | 36–98 | 287.000–391.000 |
| Intel UHD | Scontro | 44,6–48,8 | 0,70 | 13,0–13,6 | 76–113 | 410.000–447.000 |
| GeForce RTX 3050 Laptop | Panoramica | 60,0–61,9 | piena | 4,6–5,1 | 168 | 626.000 |
| GeForce RTX 3050 Laptop | Poligono | 62,3–77,3 | piena | 0,7–2,7 | 36–98 | 287.000–391.000 |
| GeForce RTX 3050 Laptop | Scontro | 60,0 | piena | 3,2–3,4 | 74–112 | 410.000–447.000 |

Edge senza finestra allinea i fotogrammi a multipli di 16,7 ms: gli fps sotto 60 sono medie di fotogrammi da 16,7 e 33,4 ms. Non misurati: l'app Electron vera, la produzione sulla Intel, il fuoco prolungato. Il lavoro per portare la integrata a 60 fps è nella voce 13 della verifica (`docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md`).

**Avvio e fine di un collaudo** costano da uno a tre fotogrammi di durata doppia (33 ms, a volte uno da 50–70), sparsi nel primo mezzo secondo: vedi §3.

Costo di un fotogramma misurato con la sonda (vedi §7). Il timer della scheda video varia di ±1 ms fra una misura e l'altra:

| Scena | Risoluzione | GPU |
| --- | --- | --- |
| Panoramica | 1520×777 (la finestra) | 11,9 ms |
| Collaudo del Titan | 1520×777 | 12,8 ms |
| Panoramica | 1536×864 | 12,1–13,6 ms |
| Panoramica | 1920×1080 | 15,2–16,7 ms |

Il budget a 60 fps è 16,7 ms. La panoramica costa 168 draw call e 626.000 triangoli (verifica del 21 dicembre 2026, con i mech da modelli `.glb`); i sei mecha ne pesano 6,3 ms a 1920×1080, quanto prima delle lamiere curve. Il timer della scheda condivisa cambia molto con il carico del resto del sistema (un browser aperto con un video sposta il totale di 2–3 ms). La sonda non ridisegna le mappe delle ombre: in collaudo, dove si ridisegnano a turni, si aggiungono un paio di millisecondi.

## 2. Cosa c'è nella scena e cosa no

**C'è** (luci in `src/components/3d/Lighting.tsx`, superfici in `src/lib/surfaces.ts`):

- un **emisfero** per la luce diffusa del capannone;
- un **faro direzionale** dal corridoio, che dà la direzione alla luce e fa ombra;
- **le lampade del soffitto**, rese con un solo faro a cono dallo zenit. Una texture disegnata su canvas (`spot.map`) ritaglia nel cono una pozza di luce per baia; anche questo faro fa ombra;
- una **mappa d'ambiente** generata all'avvio da una stanza con nove pannelli luminosi (`PMREMGenerator`), che dà i riflessi al metallo;
- sui mecha **vernice consumata**: una texture di colore (sporco, colature, graffi), una di rugosità e una normal map (giunti fra le lamiere, rivetti, ammaccature), condivise da tutti i materiali verniciati. Perni e steli dei pistoni sono acciaio nudo, metallico;
- nell'hangar **sporco per faccia** (`getWeatheringTexture`): scurisce bordi e base di ogni scatola e cilindro, sfruttando le UV 0-1 delle primitive;
- antialiasing MSAA e tone mapping **AgX** (esposizione 1,15): alte luci che sfumano senza virare al giallo e colori spenti.

Le misure che hanno deciso questa forma, a 1920×1080 sulla Intel UHD:

| Variante | GPU |
| --- | --- |
| Ombre PCF invece di VSM | +5 ms |
| Seconda luce con ombra | +2,4 ms |
| Nebbia | +2,1 ms |
| Sei fari, uno per baia, invece del cono con la texture | +11 ms |
| Pavimento `MeshStandardMaterial` con riflessi invece di Lambert | +5–8 ms |
| Hangar senza ordine di disegno (§3) | +5,5 ms |
| Normal map dei mecha | +0,8 ms |
| Tutte le texture dei mecha | +1,3 ms |

**Non c'è, e non va rimesso senza misurare:**

- post-processing: bloom, SSAO, vignetta;
- un faro per baia;
- ombre PCF;
- shadow map ridisegnate a ogni fotogramma con la scena ferma;
- materiali PBR sulle grandi superfici dell'hangar (pavimento, pareti): il pavimento da solo costava quanto tutti i mecha;
- nebbia;
- bagliori e materiali emissivi decorativi.

**Misure del 24 dicembre 2026, dopo i modelli originali** (RTX 3050, Edge senza finestra, `__hangar.measure()` a 1920×1080, prima → dopo): panoramica 242 → 244 draw call, 694.000 → 898.000 triangoli, GPU 1,9 → 2,2-2,8 ms; poligono 80 → 79 draw call, 337.000 → 414.000 triangoli, GPU 2,1 → 1,7-2,5 ms (due e tre letture). Sulla Intel UHD il confronto dopo questi modelli non è stato rifatto.

**Misure del 25 dicembre 2026, mappa arredata** (RTX 3050, Edge senza finestra, uno Scontro, mediana del tempo di fotogramma senza → con `furnish`): strada lunga 19,1 → 21,9 ms, piazza 12,9 → 14,2, dall'alto 12,7 → 15,5. Una lettura per punto, prima dell'ultimo alleggerimento degli alberi.

## 3. Draw call: batch statico

Un mecha è fatto di 250–470 piccole mesh. Disegnarle una per una costa una draw call ciascuna, due con le ombre. `src/components/3d/StaticBatch.tsx` le fonde:

- **`StaticBatch`** fonde tutto ciò che contiene in una geometria per materiale. È il mecha fermo in baia: una dozzina di mesh invece di alcune centinaia.
- **`Segment`** marca un pezzo rigido (scafo, coscia, stinco, arma). Dentro uno `StaticBatch` è un gruppo qualunque.
- **`SegmentBatching`** fa di ogni `Segment` un batch a sé. È il mecha in collaudo: i pezzi restano mobili ma ognuno costa poche draw call.

Le mesh originali restano montate, nascoste e con la matrice congelata: React continua a gestirle e la fusione si rifà solo quando cambia la `signature` (il loadout serializzato).

**Le originali non vengono mai disegnate**, nemmeno nei due fotogrammi che precedono la fusione: `StaticBatch` le nasconde appena montate. Ognuna sarebbe una geometria caricata sulla scheda video per essere buttata subito dopo. Con sei mecha la scheda tiene 108 geometrie invece di 1.920. Mentre una nuova fusione è in corso resta a schermo quella precedente, quindi un cambio di modulo non lascia fotogrammi vuoti.

**Passaggio al collaudo.** Il mecha in collaudo è un secondo modello, a segmenti. Montarlo, fonderlo e caricarlo in un colpo solo fermava il rendering per quasi mezzo secondo. Ora:

- `MechaAssembly` lo monta dentro `startTransition`: React prepara le sue centinaia di elementi a pezzi, tra un fotogramma e l'altro;
- le fusioni hanno un tetto di 4 ms per fotogramma (`BAKE_BUDGET_MS`): la ventina di segmenti si fonde in più fotogrammi;
- `SegmentBatching` tiene nascosto il modello finché tutti i segmenti sono pronti, poi lo mostra intero e chiama `onReady`;
- fino a quel momento resta a schermo il modello fermo, che poi viene solo nascosto. Resta montato per tutto il collaudo: alla fine torna visibile senza rimontare né rifondere nulla.

Lo stesso vale per hangar, piattaforme e gli altri mecha durante un collaudo: vengono nascosti, non smontati, e il campo di prova in città resta montato e nascosto fuori dal collaudo. Le sue geometrie vengono caricate sulla scheda video nei primi tre fotogrammi dopo l'avvio, dietro la schermata iniziale, così il primo collaudo non si ferma a caricarle.

Durante il collaudo esistono quindi due modelli dello stesso mecha, con nodi dallo stesso nome. Chi cerca un nodo per nome deve ignorare i rami nascosti: lo fa `findShown` in `useFireControl.ts` per le volate.

Perché la fusione funzioni i materiali devono essere **condivisi**: `useMechaMaterials(palette)` in `materials.ts` restituisce sempre gli stessi sette materiali per livrea. Il reattore cambia solo il colore della lente, il resto resta quello comune.

L'hangar segue la stessa idea: pareti, colonne, capriate, arredi e segnaletica a terra sono poche geometrie fuse con colore per vertice (`staticGeometry.ts`, `HangarEnvironment.tsx`), materiale Lambert.

**UV proiettate.** Prima di fondere un pezzo, `StaticBatch` gli riassegna le UV proiettandolo sulle tre facce di un cubo, in metri (`projectUvs`). Così la vernice consumata ha la stessa scala su un prisma di due metri e su un perno di dieci centimetri: con le UV native della primitiva un cilindro piccolo avrebbe avuto l'intera texture schiacciata sopra.

**Ordine di disegno.** Le geometrie fuse hanno l'origine nello stesso punto, quindi three.js non sa quale sta davanti e le disegnava in un ordine qualsiasi: la scheda video illuminava pavimento e pareti per poi coprirli con mecha e arredi. Ora `renderOrder` fa disegnare prima mecha e arredi, poi il guscio, per ultimi pavimento e pareti: i pixel già coperti vengono scartati dal test di profondità prima di essere illuminati. Valeva 5,5 ms a 1920×1080.

**Luce cotta.** Soffitto, capriate, condotte e pareti laterali non ricevono ombre (§4). Per loro la luce di emisfero e faro è calcolata una volta, sul colore per vertice (`bakeLighting` in `staticGeometry.ts`), e il materiale è `MeshBasicMaterial`, che non illumina nulla. Il risultato è identico; se cambi le luci in `Lighting.tsx` aggiorna `BAKED_LIGHT`.

> **Geometrie fuse e `dispose()`.** Non liberare una geometria che è ancora a schermo. three.js ricarica i buffer una sola volta per fotogramma e, nel fotogramma che segue una passata di ombre, considera il lavoro già fatto: il pezzo resta con un VAO vuoto e sparisce. `StaticBatch` libera le geometrie un giro dopo, e solo se nessuno le ha riprese (succede con la ricarica a caldo, che smonta e rimonta gli effetti senza cambiare il batch).

### Facciate della missione

Una sola texture da 1024 × 1024 (`getFacadeTextures` in `field/fieldMap.ts`), disegnata su canvas all'avvio, copre 16 × 12,8 m di facciata: quattro moduli per quattro piani, ognuno con la sua finestra. Accanto c'è una mappa di rilievo da 512 px per vani, giunti e davanzali. Il colore dell'intonaco è nel vertice, uno per palazzo; tetti e solai prendono un punto di solo cemento. Misurato in missione con un'altra applicazione 3D che occupava la stessa GPU: togliere entrambe le texture vale circa 1 fps, togliere il rilievo circa 3.

### Palazzi e auto da vicino

Da lontano un palazzo è il guscio con la texture della facciata e un'auto sono circa 40 triangoli. Entro 34 unità dalla camera `Buildings.tsx` costruisce il palazzo con i vani veri, uno per fotogramma, nasconde quello semplice (`hideSolids`) e lo ributta oltre 42; gli infissi 3D compaiono entro 17. Le auto fanno lo stesso per isolato (32 e 42). La distanza doppia evita di costruire e buttare a ogni passo sul confine.

Misure con la RTX 3050 a 1920 × 1080: stessa inquadratura da 886.000 a 474.000 triangoli, 1,5 ms di scheda video; panorama peggiore 705.000 triangoli e 2 ms. Attraversando la città a 90 unità al secondo il fotogramma più lungo dura 23 ms. Hangar con le macchine in moto: circa 300 draw call, 1,1 milioni di triangoli, 2,7 ms. Sulla Intel UHD non sono ancora state rifatte.

### Anteprime

Lo studio delle anteprime apre un secondo contesto WebGL solo mentre fotografa e lo chiude quattro secondi dopo l'ultima foto: in missione non c'è. Ogni foto si scatta una volta per sessione e resta in memoria come immagine.

### Matrici degli oggetti nascosti

`visible = false` toglie un oggetto dal disegno, non dall'aggiornamento delle matrici: three.js ricalcola ogni fotogramma la matrice mondo di tutto il grafo. `matrixAutoUpdate = false` non basta, perché un genitore che si muove forza comunque il ricalcolo dell'intero sottoalbero. Un mech fuso ha circa 900 oggetti, di cui il 70% sono le mesh originali nascoste dentro il batch.

- I pezzi già fusi che sono foglie saltano del tutto `updateMatrixWorld` (`skipMatrixWorld` in `StaticBatch.tsx`). `bake` aggiorna da sé le matrici prima di una nuova fusione, e la sostituzione si toglie quando la fusione non vale più.
- In missione i mech fermi dell'hangar e il modello statico del mech in campo vengono **smontati**, non nascosti (`MechaAssembly`): tornano montati, e rifusi, al rientro, dietro la dissolvenza.

In uno scontro con tre ostili gli oggetti della scena scendono da circa 9.000 a circa 4.200, e `updateMatrixWorld` più `multiplyMatrices` passano da circa il 32% a meno del 12% del tempo di CPU del thread principale.

### In missione

Misure nella finestra di sviluppo sulla Intel UHD, schermo a 60 Hz, qualità automatica, durante la marcia e il fuoco:

| Missione | fps | Draw call | Triangoli |
| --- | ---: | ---: | ---: |
| Poligono, VALKYRIE | 60 | 70 | 87.000 |
| Scontro, GOLIATH contro tre ostili | 59–60 | 201 | 132.000 |
| Scontro, LEVIATHAN contro tre ostili | 60 | 208 | 130.000 |

Il thread principale resta libero il 7–10% del tempo: il margine è stretto. La parte più cara è la CPU (attraversamento della scena e matrici), non la scheda video.

### Stazione e materiali lucidi

- La **stazione esterna** è luce cotta nel colore per vertice: quattro draw call più cielo, radar e tre luci d'ostacolo. Dall'interno si vede solo dal portone; è disegnata dopo il capannone (`renderOrder` 4, il cielo 5) così il test di profondità scarta i pixel coperti. Con il cielo e il terreno disegnati per primi la panoramica perdeva 5 ms di scheda video (25,4 → 20,5 ms).
- La **mano di trasparente** (`clearcoat`) sta solo sui vetri delle cabine. Sulla corazza costava fino a 3 ms a mech pieno schermo e su una vernice satinata non si vedeva.
- **Usura e fango** sono colore dei vertici: gli smussi dei solidi sono più chiari, e `StaticBatch` alla fusione aggiunge fango in basso e ombra sulle facce rivolte a terra. A fotogramma non costano nulla. Servono i materiali `weathered`, copie che leggono quel colore.
- Il mech della **baia aperta** è a segmenti come in missione, gli altri sono fusi in un pezzo solo. Misure prima e dopo il ridisegno: 22–26 ms in baia 3, 13–17 in baia 1, 13–15 nella baia Titan, alla pari.
- Misure di quella versione (precedente ai modelli `.glb`; le attuali sono nel §1), finestra 1551 × 879, GPU integrata di riferimento: hangar in panoramica 58–61 fps, vista baia 62; missione di scontro 73 fermi, 67 in marcia, 62 sparando; poligono 84, 77, 71.

## 4. Ombre

Tutto in `HangarLighting`, dentro `Lighting.tsx`. Le ombre sono **VSM** (`shadows="variance"` sul `<Canvas>`): la sfumatura si paga solo quando una mappa viene ridisegnata, non a ogni fotogramma, quindi a scena ferma un'ombra morbida costa come una netta.

| | Scena ferma | Collaudo |
| --- | --- | --- |
| Faro | mappa 2048 **congelata** | mappa 1024, ridisegnata un fotogramma su due |
| Lampade | mappa 1024 **congelata** | mappa 1024, ridisegnata un fotogramma su otto |

- Le mappe congelate (`shadow.autoUpdate = false`) si rinfrescano tre volte nei 12 fotogrammi che seguono una modifica: cambio di loadout, avvio o fine di un collaudo. `HangarLighting` lo sa iscrivendosi allo store, senza passare da React. Un colpo a segno non le tocca.
- In collaudo le due mappe non si ridisegnano mai nello stesso fotogramma. L'ombra delle lampade cade sotto il mecha e si muove poco: per questo le basta un fotogramma su otto.
- Con le VSM three.js fa proiettare ombra a tutto ciò che la riceve. Soffitto, pareti laterali e capriate sono per questo in mesh a parte, senza ombre (`buildRoof` e `Cladding` in `HangarEnvironment.tsx`): altrimenti il tetto metterebbe in ombra tutto l'hangar.
- Il tipo di ombra si dichiara sulla prop `shadows` del `<Canvas>`: R3F lo reimposta a ogni render, quindi impostarlo a mano su `gl.shadowMap.type` non regge.

## 5. Livelli di qualità

`src/store/useQualityStore.ts`:

```ts
type QualityTier = 'high' | 'low'
type QualityPreference = 'auto' | QualityTier
```

Il tasto `Q` (o il pulsante nella barra in basso) cicla `auto → alta → bassa`; la scelta è salvata in `aegis.mechbay.quality.v1`.

I due livelli cambiano una cosa sola: la **risoluzione massima** (1× in bassa, fino a 2× o al rapporto del display in alta). Luci, ombre e riflessi sono gli stessi.

In `auto` il livello si decide sul renderer WebGL realmente in uso (`classifyGpu`): schede dedicate e integrate recenti (GeForce, Radeon RX, Apple M, Intel Arc) vanno in alta; Intel integrate storiche e renderer software in bassa.

## 6. Risoluzione adattiva

`AdaptiveResolution` in `HangarScene.tsx` tiene i 60 fps regolando la risoluzione di rendering del solo canvas 3D; l'interfaccia è DOM e resta nitida.

- A ogni fotogramma controlla che il `dpr` in uso sia il suo: a ogni render del `Canvas` R3F rimette quello della prop, e senza questo controllo la scena restava a 1.
- Finestre di misura da 1 secondo. Soglia: 55,2 fps (il 92% di 60).
- Si parte dalla risoluzione piena. Servono **tre finestre lente consecutive** per scendere di 0,1, fino a un minimo di 0,65. Con due, la raffica di un Titan abbassava la risoluzione senza motivo: lì il carico è della CPU e passa da solo.
- Quando regge si risale di 0,05 alla volta, dopo 5 finestre di attesa. Se il rialzo non regge, quel livello resta escluso per 45 finestre.
- I fotogrammi più lunghi di 100 ms non contano: sono inciampi isolati (compilazione di uno shader, fusione di un modello), non il ritmo della scena. Senza questa regola ogni cambio di baia abbassava la risoluzione.
- Una scheda in secondo piano (`document.hidden`) non viene misurata.

## 7. Come si misura

**fps reali.** Il contatore nella barra in basso. Vale solo con la finestra visibile: una finestra ridotta a icona o un pannello del browser nascosto girano a 1 fps e non dicono nulla.

**Costo del fotogramma.** In `npm run dev` la console del renderer espone una sonda (`src/dev/frameProbe.ts`):

```js
await __hangar.measure()            // 1920×1080
await __hangar.measure(2560, 1440)  // un'altra risoluzione
// → { gpuMs, cpuMs, drawCalls, triangles }
```

`gpuMs` viene dal driver (`EXT_disjoint_timer_query_webgl2`), quindi è affidabile anche a finestra nascosta. Se il driver non risponde in tempo vale `null`: riavvia l'app e riprova. Serve a capire quanto margine c'è e a pesare una modifica prima e dopo. `__hangar.state` è lo stato di R3F (`gl`, `scene`, `camera`).

**Dove va il tempo di CPU.** Il profiler delle DevTools. Se in cima compaiono `prepareUpdate`, `diffProps` o `completeWork`, React sta ridisegnando la scena: vedi §8.

## 8. React non deve ridisegnare la scena

Il rischio più grosso per i 60 fps non è la GPU. Un mecha sono centinaia di elementi React: se un aggiornamento dello store li fa riconciliare, il fotogramma dura 60–180 ms.

Regole in vigore:

- `SceneContent` legge dallo store solo la baia attiva e se è in collaudo, non l'array `bays`.
- `MechaAssembly` si iscrive alla propria baia con una funzione di confronto (`sameMech`) che **ignora lo stato del bersaglio**: `targetHp` cambia a ogni colpo e non riguarda il modello. Prima di questa regola il fuoco scendeva a 16 fps.
- `MechaModel` e `MechaArm` sono `memo`: fuoco, stress e motori cambiano contatori della baia, non il loadout.
- Ciò che cambia a ogni fotogramma (posa delle gambe, rinculo, proiettili) passa per `ref` e `useFrame`, mai per lo stato.

Quando aggiungi uno stato che cambia spesso, chiediti chi si iscrive e cosa ridisegna.

## 9. Compilazione degli shader

La prima volta che un materiale viene disegnato la scheda video compila il suo shader e il fotogramma si ferma. Due accorgimenti:

- `FxShaderKeeper` (in `FX.tsx`) disegna all'avvio, fuori campo, un esemplare di tracciante, vampa e scintille, poi resta montato e nascosto. three.js cancella un programma quando l'ultimo materiale che lo usa viene liberato: senza un materiale sempre vivo gli shader degli effetti venivano ricompilati a ogni collaudo.
- `gl.debug.checkShaderErrors` è attivo solo in sviluppo: in produzione il controllo sincrono non blocca il fotogramma.

Fra hangar e campo cambiano le luci, quindi quasi tutti gli shader. Li compila `SceneWarmup` dietro la copertina di caricamento: `gl.compile` li avvia tutti insieme e, finché il driver non dice che sono pronti, **non si disegna** (`drawingHeld`): il primo disegno si fermerebbe ad aspettarli uno per uno. Misura del 21 dicembre 2026, RTX 3050, risparmio di energia: l'entrata in campo aveva un fotogramma da 3,6 s, ora il più lungo è di 0,5–1,1 s e sta sotto la copertina.

Chi disegna da sé, con una priorità sopra lo zero in `useFrame`, deve rispettare `drawingHeld` (vedi `CockpitInterior.tsx`).

## 10. Texture procedurali

Nessun asset esterno. `src/lib/surfaces.ts` e `src/lib/textures.ts` disegnano su canvas, al primo uso:

- la vernice consumata dei mecha: colore, rugosità e normal map, ripetibili senza giunte;
- lo sporco per faccia degli oggetti dell'hangar;
- la lamiera grecata delle pareti;
- il cemento del pavimento (1024 px, una piastrella ogni 12 m);
- le strisce di pericolo consumate dei bordi delle piattaforme;

- le scritte a stencil (numeri sul muro, marcature dei mecha), ridisegnate quando il font `Saira Stencil One` ha finito di caricarsi;
- il segnale di arma mancante (`getProhibitedTexture`): cerchio barrato con trama di scansione;
- la maschera delle lampade del soffitto, una pozza di luce per baia (in `Lighting.tsx`);
- l'alone radiale di scintille e vampa di volata.
- il suolo della mappa (`components/3d/field/groundTextures.ts`): una piastrella da 2048 punti per mappa (asfalto nel distretto, cemento a lastre nella zona industriale) con crepe, rattoppi, buche, tombini, griglie, segnaletica consumata, frenate e olio; una tinta a bassa frequenza nei vertici del piano rompe la ripetizione. Una texture e un solo materiale per mappa. Una mappa di rilievo a grana fine sopra il terreno costava 2,4 ms di GPU (+14%) sulla UHD e non c'è;
- le auto abbandonate (`components/3d/field/vehicles.ts`): disegnate in codice, con cabina, vetri, ruote a tasselli, fari, targhe e il carico di furgoni e pick-up; fuse per gruppo di isolati come prima, sotto i 340 triangoli in media.

## 11. Se gli fps scendono

| Sintomo | Dove guardare |
| --- | --- |
| Lento sempre, anche in panoramica | renderer software? (tooltip del pulsante qualità). Poi `__hangar.measure()` |
| Lento solo durante il fuoco | React che ridisegna (§8): profiler CPU |
| Scatto a ogni comando | un componente pesante non memoizzato riceve una prop che cambia |
| Immagine sgranata | scheda video sbagliata (tooltip del pulsante qualità: con due schede deve essere la dedicata), oppure la risoluzione adattiva è scesa: qualcosa tiene gli fps sotto 55 per più di tre secondi |
| Hangar al buio, pavimento in ombra | una mesh grande ha `receiveShadow`: con le VSM proietta anche (§4) |
| GPU lenta dopo aver aggiunto arredi | la nuova mesh non ha `renderOrder`, o una superficie grande usa un materiale PBR (§2, §3) |
| Soffitto o pareti laterali di un colore diverso dal resto | le luci in `Lighting.tsx` sono cambiate e `BAKED_LIGHT` no (§3) |
| Blocco all'avvio di un collaudo | qualcosa disegna le mesh originali prima della fusione, o il modello simulato non entra più come transizione (§3) |
| Il colpo parte da un punto sbagliato | la volata è stata cercata con `getObjectByName`, che trova anche il modello fermo nascosto (§3) |
| Un mecha sparisce dopo una modifica al codice | una geometria ancora in uso è stata liberata (§3) |
| Draw call raddoppiate | un materiale non è più condiviso: ogni materiale distinto è un batch in più |
