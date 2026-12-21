# Guida ai mech: materiali, anatomia, peso, prestazioni

Come sono fatti i mech e dove mettere le mani per cambiarli. Il progetto è in TypeScript con React Three Fiber, ma tutto ciò che conta è Three.js: gli estratti qui sotto sono JavaScript puro e funzionano anche fuori da qui.

## 0. La scala

Un'unità della scena vale **3,3 metri** ([`scale.ts`](../src/lib/scale.ts)): un mech da 5,2 unità è alto 17 m, uno leggero 11–12, il Titan quasi 29. Fisica, collider e camera lavorano sul modello; solo ciò che si legge viene convertito. Cambiare `WORLD_SCALE` cambia le misure mostrate e la grandezza delle persone, non la simulazione.

La grandezza non la fa il mech, la fanno le cose piccole attorno:

- **persone e camion**: istanze, centinaia, quasi dei punti (`HangarCrew.tsx`). Le persone sono disegnate una volta e mezza il vero, altrimenti starebbero in un pixel;
- **ripetizioni fitte**: piani dei ponteggi, finestre, oblò (`Portholes`), giunti della corazza (`UV_PER_METRE`);
- **aria**: il velo di nebbia separa un mech dalla parete dietro;
- **lentezza**: la molla del busto batte due volte ogni tre secondi.

## 1. Materiali

### Una serie di texture per tutti

`getWornPaint()` in [`surfaces.ts`](../src/lib/surfaces.ts) disegna su canvas, una volta sola, tre texture da 1024 px ripetibili, una piastrella ogni 1,33 m:

| Texture | Contenuto |
|---|---|
| `map` | grigi: lamiere di tono diverso, giunti, portelli, prese d'aria, scritte, sporco che cola, graffi. Moltiplica il colore della livrea |
| `roughnessMap` | verde: rugosità. **Blu: dove la vernice si scrosta prima** |
| `normalMap` | ammaccature, giunti, portelli, lamelle e teste dei bulloni, ricavati da una mappa di altezze |

Il colore sta nel materiale, quindi sei livree usano le stesse tre texture. Una livrea nuova si aggiunge in [`palette.ts`](../src/lib/palette.ts) e non costa memoria video.

### Metallo esposto sugli spigoli

Una texture ripetuta non sa dove sono gli spigoli. Lo sa la geometria: `buildPrism` in [`Armor.tsx`](../src/components/3d/parts/Armor.tsx) smussa ogni spigolo e gli mette attorno una cornice consumata. Il quarto canale del colore dei vertici dice quanto un punto è esposto:

- **sopra 1**: spigolo, la vernice cede;
- **1**: faccia intatta;
- **sotto 1**: snodo unto (`oiledCylinder`).

Lo shader somma esposizione e mappa delle scrostature e taglia di netto. Viene una scaglia, non una sfumatura:

```js
material.vertexColors = true // attributo color a 4 componenti
material.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `
    #include <metalnessmap_fragment>
    float exposure = max(0.0, vColor.a - 1.0) * 0.8 + texelRoughness.b * 0.7;
    float bare = smoothstep(0.68, 0.75, exposure);          // acciaio nudo
    float primer = smoothstep(0.58, 0.68, exposure) - bare; // orlo di fondo scuro
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.5 * primer), vec3(0.36), bare);
    roughnessFactor = mix(roughnessFactor, 0.36, bare);
    metalnessFactor = mix(metalnessFactor, 0.85, bare);
  `)
}
material.customProgramCacheKey = () => 'vernice-scrostata' // un solo programma per tutte le livree
```

`texelRoughness` è già stato letto da Three.js per la rugosità: nessuna lettura di texture in più. Per una macchina più vissuta abbassa la soglia `0.68`; per una appena uscita di fabbrica alzala.

### Scritte e strisce

`getMarkingSheet()` in [`textures.ts`](../src/lib/textures.ts) disegna tutte le scritte in un foglio da 512 px. `<Decal mark="serial" …>` ne ritaglia un riquadro cambiando le UV del piano, non il materiale, quindi tutte le scritte di un pezzo rigido sono una draw call. Per aggiungerne una: un riquadro in `MARK_BOXES` e il disegno accanto agli altri.

### Riflessi dell'hangar

`StudioEnvironment` in [`Lighting.tsx`](../src/components/3d/Lighting.tsx) costruisce una stanza finta con plafoniere e neon verticali, freddi dietro e caldi di lato, e la passa a `PMREMGenerator` una volta all'avvio. I neon disegnano un filo di luce sui bordi dei mech scuri e li staccano dalla parete. Non sono luci: a ogni fotogramma non costano nulla.

```js
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(stanzaFinta, 0.04).texture
pmrem.dispose()
```

## 2. Anatomia

```
mech
├── gamba × 2                 anca
│   ├── coscia                 ruota sull'anca
│   ├── stinco                 posizione e angolo dalla cinematica inversa
│   ├── metatarso
│   ├── piede → dita           la suola segue il terreno, non lo scafo
│   └── martinetto × 2         canna e stelo, due gruppi distinti
└── busto                      gira sulla ralla, con la sua inerzia
    ├── scafo, cabina, vano motore, dotazioni
    ├── torretta sensori, antenne a frusta
    ├── arma dorsale × 2       brandeggio → alzo → rinculo
    └── braccio × 2            spalla → gomito → arma
```

**I martinetti lavorano davvero.** Canna e stelo non sono figli uno dell'altra: la canna è imperniata sul segmento sopra, lo stelo su quello sotto, e a ogni fotogramma si guardano. Lo stelo esce quanto la gamba si apre.

```js
// cilindri distesi lungo +Z; a: attacco sul segmento superiore, b: su quello inferiore
canna.position.copy(a); canna.lookAt(b)
stelo.position.copy(b); stelo.lookAt(a)
```

Nel codice (`Actuator` in [`LegsModel.tsx`](../src/components/3d/parts/LegsModel.tsx)) l'angolo si calcola con `atan2`, perché la gamba si muove in un piano solo.

**Le dotazioni** stanno in `Equipment`, in [`ChassisModel.tsx`](../src/components/3d/parts/ChassisModel.tsx), e sono asimmetriche apposta: taniche da una parte, telo arrotolato dall'altra. I lanciafumogeni sulle spalle in missione sparano. Le luci di via sono rosse a sinistra e verdi a destra, come su un aereo: `<Beacon>` mette il colore nei vertici, così tutte le luci di un pezzo sono una draw call.

**Il calore** esce dalle ventole dorsali (`spawnVentHeat`) quando il mech è acceso, e ogni tanto un martinetto sfiata dal ginocchio. Le canne che sparano a lungo si arroventano. Sotto il 60% d'integrità il vano motore fuma, sotto il 33% brucia. Le particelle vengono tutte dallo stesso serbatoio di 720, in [`effects.ts`](../src/field/effects.ts).

## 3. Peso

Le curve stanno in [`IdleMecha.tsx`](../src/components/3d/mecha/IdleMecha.tsx), la molla in [`motion.tsx`](../src/components/3d/parts/motion.tsx).

| Moto | Come | Costante |
|---|---|---|
| Respiro | seno lento sullo schiacciamento delle sospensioni | `BREATH` |
| Cambio di gamba | seno tagliato: arriva, sosta, riparte | `SHIFT_PERIOD`, `SHIFT_DEPTH` |
| Accensione | cede e risale con due rimbalzi | `WAKE` |
| Calibrazione delle armi | un punto di mira che si sposta e si ferma; i servocomandi lo inseguono alla loro velocità | `AIM_DISTANCE` |
| Piattaforma | gira di 9°, si ferma, torna | `TURN_PERIOD`, `TURN_ANGLE` |
| Inerzia del busto | molla smorzata: parte dopo, supera, si assesta | `TORSO` |

Il seno puro sembra una boa in mare. Per una macchina serve una sosta agli estremi:

```js
const dwell = (t, periodo) => Math.max(-1, Math.min(1, Math.sin((t * Math.PI * 2) / periodo) * 1.6))
```

L'inerzia è ciò che dà la massa. Il busto non segue il bacino: resta dov'era e una molla ce lo riporta.

```js
ritardo = clamp(ritardo - rotazioneDelBacino, -limite, limite)
velocita += (-rigidezza * ritardo - smorzamento * velocita) * dt
ritardo += velocita * dt
```

Con rigidezza 18 e smorzamento 3,2 fa due battute ogni tre secondi e si ferma in due. Per una macchina più leggera e nervosa alza la rigidezza a 38. Il passo si divide in parti da 10 ms, altrimenti a fotogrammi lunghi la molla esplode. Il moto viene letto dalla matrice del nodo, quindi vale da solo in hangar, in missione e per gli ostili.

### I passi

L'andatura ([`gait.ts`](../src/sim/gait.ts)) ragiona al contrario di un'animazione: non muove i piedi sotto lo scafo, li pianta nel mondo e lascia che lo scafo ci passi sopra.

1. In appoggio un piede ha una posizione fissa sul terreno. Punto.
2. Quando tocca a lui si alza e mira a dove sarà la sua anca all'atterraggio, più mezza falcata nella direzione del moto.
3. La gamba raggiunge quel punto: cinematica inversa nel suo piano, che si apre di lato attorno all'anca e si gira con il piede.
4. Se il mech si ferma, i piedi fuori posto fanno un ultimo passo.

Così vale una regola sola per avanti, indietro, di lato e sul posto. Il modello legge la posizione dei piedi al momento di disegnare, non al passo fisico: altrimenti tremerebbero.

## 4. Prestazioni

1. **Fondi ciò che non si muove.** Un mech sono circa 600 mesh. `StaticBatch` le fonde in una per materiale. Nel mech acceso ogni pezzo rigido (`Segment`) è un gruppo a sé e resta mobile. Per bulloni e rivetti è meglio di `InstancedMesh`: finiscono nella stessa draw call della lamiera che li regge, invece di averne una propria.
2. **`InstancedMesh` per ciò che si muove uguale.** Fumo, fiamme, detriti, persone e camion: oltre ottocento operai sono una draw call.
3. **Condividi.** Texture, materiali e geometrie hanno una cache globale con chiave sui parametri. I materiali non si clonano per mech.
4. **Ombre a richiesta.** In hangar le mappe si ridisegnano solo quando cambia qualcosa, in missione a turno, mai due nello stesso fotogramma. È per questo che la piattaforma gira poco: oltre i dieci gradi si vedrebbe che l'ombra è ferma.
5. **Disegna solo ciò che serve.** Con una baia aperta i mech fra lei e la camera spariscono (`blocksView`): la vista è pulita e costa meno di prima.
6. **Risoluzione adattiva.** Sotto 55 fps per tre secondi la risoluzione 3D scende del 10%, e risale quando regge. L'interfaccia è DOM e resta nitida.

Per misurare, in `npm run dev` dalla console: `await __hangar.measure()` dà i millisecondi di GPU a 1080p. Confronta sempre con la versione di prima nello stesso momento: sulla stessa macchina il valore assoluto cambia con la temperatura e con ciò che è aperto.

GPU integrata, 1080p, media di quattro misure, prima e dopo questa versione:

| Vista | Prima | Dopo |
|---|---|---|
| Panoramica | 20,6 ms | 22,6 ms |
| Baia 1 | 21,4 ms | 16,5 ms |
| Baia 3 | 32,6 ms | 29,1 ms |

Sopra i 16 ms è la risoluzione adattiva a tenere il ritmo: durante le prove il simulatore girava fra 51 e 61 fps con la risoluzione fra 0,65 e 1.
