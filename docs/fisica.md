# Fisica e collaudo

Questo documento descrive il modello fisico del collaudo: come un loadout diventa masse e collider, come le gambe reggono il telaio, come funzionano rinculo, proiettili e stress test.

Il principio è uno solo: **niente è deciso "da copione"**. Non esistono impulsi di collasso, stabilizzatori nascosti o fattori di scala sul rinculo. Il mecha sta in piedi, oscilla o cade perché lo dicono le forze.

## 1. Dove vive la fisica

| Livello | File | Contenuto |
| --- | --- | --- |
| Modello (puro, senza React) | `src/sim/rig.ts` | geometria: anche, piedi, scafo, spalle, piloni, volate |
| | `src/sim/massModel.ts` | masse di catalogo → elementi rigidi, baricentro, inerzia |
| | `src/sim/suspension.ts` | molla-smorzatore dei pad, controllo d'assetto, brownout |
| | `src/sim/suspensionSolver.ts` | un passo di simulazione delle gambe (raggi, forze, attrito, andatura) |
| | `src/sim/legKinematics.ts` | cinematica inversa delle gambe, canale di posa |
| | `src/sim/ballistics.ts` | quantità di moto dei colpi, raffiche, soluzione di tiro |
| Motore (React + Rapier) | `src/components/3d/mecha/` | corpi rigidi, giunti, controllo del tiro, stress test |
| | `src/components/3d/ProjectileSystem.tsx` | volo dei proiettili e impatti |
| | `src/components/3d/TestRange.tsx` | pavimento, piattaforme, recinto, bersaglio |

I moduli di `src/sim` sono usati **sia** dal motore **sia** dalle statistiche della UI (`src/lib/stats.ts`): la massa, il baricentro e l'assetto mostrati nella scheda *Build* sono gli stessi che vengono simulati.

Unità: SI ovunque (kg, m, s, N, N·s). Sistema di riferimento del telaio: origine a terra sotto il centro del bacino, `+Y` in alto, `+Z` in avanti, sinistra = `−X`.

## 2. Mondo e passo di simulazione

```tsx
<Physics gravity={[0, -9.81, 0]} timeStep={1 / 60} updateLoop="independent" paused={!anyTestMode}>
```

- Passo fisso a 60 Hz, indipendente dal frame rate: sospensioni e servo sono molle rigide e diventerebbero instabili con un passo variabile.
- Il mondo è in pausa finché nessuna baia è in missione. Solo il mech del pilota ha corpi dinamici; gli ostili e i bersagli sono corpi cinematici, che spingono ma non vengono spinti.

### Gruppi di collisione (`mecha/collision.ts`)

| Gruppo | Chi | Urta |
| --- | --- | --- |
| mondo | terreno, piattaforme, edifici della missione | tutto |
| mecha | scafo, gambe, braccia del pilota | mondo, bersagli e ostili, recinto, raggi dei colpi nemici (mai sé stesso) |
| bersaglio | bersagli del poligono, mech ostili | tutto |
| recinto | non più montato | solo il mecha |
| raggi delle sospensioni | piedi | mondo e bersagli |
| colpi del pilota | `PROJECTILE_QUERY` | mondo e bersagli |
| colpi nemici | `ENEMY_PROJECTILE_QUERY` | mondo e mech del pilota |

Rapier controlla i gruppi nei due sensi: un raggio trova un collider solo se ciascuno dei due ha l'altro nel proprio filtro. Per questo il filtro del mech del pilota include il livello dei proiettili.

## 3. Masse e collider

`buildMassModel` scompone il mecha in elementi (scafo, prua, reattore, segmenti di gamba, piedi, braccia, armi), ognuno con la **massa del catalogo** e una forma semplice. Ogni elemento diventa un collider Rapier con `mass` esplicita: baricentro e tensore d'inerzia del corpo derivano da lì, senza densità arbitrarie.

- **Scafo**: un corpo rigido con telaio, reattore, gambe e armi dorsali.
- **Braccia**: due corpi rigidi separati, con le armi impugnate.
- I collider dei piedi (o dei cingoli) stanno sopra il terreno di una quantità pari alla corsa della sospensione: sono i **fine corsa**, toccano solo quando la sospensione è esaurita.

## 4. Gambe: sospensioni attive

A ogni passo fisico `stepSuspension` esegue, per ogni punto di appoggio (*pad*: 2 per piede; il risolutore sa gestire anche zampe e cingoli, ma il catalogo oggi ha solo bipedi):

1. un **raggio** verso il basso misura lo schiacciamento della sospensione;
2. la **molla-smorzatore** calcola la reazione: `F = k·x + c·ẋ`, mai negativa (il terreno non trattiene il piede) e mai oltre il picco dell'attuatore;
3. la forza è applicata al telaio **nel punto di contatto**, insieme all'**attrito** di Coulomb (limitato a `μ·N`, regolarizzato con la massa efficace vera del corpo in quel punto).

Rigidezza e smorzamento vengono dal catalogo: `maxLoad` fissa la rigidezza (schiacciamento nominale 22 cm bipedi, 18 cm quadrupedi, 10 cm cingoli), `stability` il rapporto di smorzamento (0.3–0.9).

Conseguenze, tutte emergenti:

- lo scafo **si abbassa in proporzione alla massa** (`rideSag` nella UI);
- oltre il carico massimo la sospensione va **a fine corsa** e il telaio poggia sui collider rigidi;
- il mecha **si ribalta** quando il baricentro esce dall'appoggio, perché i pad dal lato opposto non possono tirare;
- a 35° di inclinazione gli attuatori vanno in protezione: il mecha è a terra (`TELAIO A TERRA` nel log) e anche i servo delle braccia si rilasciano.

### Controllo d'assetto

Un telaio alto su molle passive è un pendolo inverso. Come ogni macchina su gambe, il mecha resta dritto perché gli attuatori **allungano le gambe dal lato che scende**. Il controllo (`computeLevelling`) modifica solo la lunghezza comandata dei pad, quindi rispetta gli stessi limiti di forza.

Il guadagno dipende dal telaio: serve al massimo ai bipedi (alti e stretti), è nullo per quadrupedi e cingolati, che stanno dritti da soli.

### Deficit di potenza

Se il reattore non copre il consumo, `actuatorAuthority` riduce rigidezza e forza di picco (mai sotto il 40%) e a tratti la potenza cala ancora (*brownout*), in proporzione al deficit. Il telaio si siede di più e barcolla; con un deficit grave può non reggere un urto.

### Marcia comandata (missione)

> **Stato attuale.** In missione `PhysicsMecha` attiva la guida diretta (`suspension.direct`): la velocità comandata si impone allo scafo senza rampe, i giroscopi lo raddrizzano e la caduta è esclusa. I limiti di questa sezione (accelerazione, frenata, virata, ribaltamento) agiscono quindi solo nella marcia sul posto dell'hangar; in missione la velocità massima dipende dal carico, l'accelerazione no. Portarli anche in missione è la voce 15 della verifica (`docs/superpowers/audit/2026-12-21-funzioni-e-simulazione.md`).

In missione `PhysicsMecha` scrive in `solver.drive` la velocità e la virata chieste dal pilota, già ridotte dal carico, dai danni alle gambe e dalla classe. Il risolutore non sposta il mech: cambia quello che l'**attrito dei piedi** insegue. Fermo, l'attrito annulla lo strisciamento; in marcia annulla la differenza fra la velocità del punto d'appoggio e quella comandata, sempre entro `μ·N`. Il mech avanza perché i piedi spingono sul terreno, con la reazione applicata sotto il baricentro.

Senza altro, un mech alto si ribalta alla prima partenza: la spinta arriva in un passo, sotto un baricentro a 3–5 m. Il comando effettivo (`solver.command`) quindi insegue quello del pilota con dei limiti:

| Limite | Bipede | Quadrupede | Cingoli |
| --- | ---: | ---: | ---: |
| accelerazione massima (`DRIVE_ACCEL`), m/s² | 2,4 | 2,0 | 2,2 |
| frenata (`× BRAKE_FACTOR` 1,2), m/s² | 2,9 | 2,4 | 2,6 |
| accelerazione laterale in curva (`LATERAL_ACCEL`), m/s² | 2,2 | 2,4 | 3,0 |
| accelerazione della virata (`TURN_ACCEL`), rad/s² | 1,4 | 1,4 | 1,4 |
| velocità massima (`MAX_SPEED` in `PhysicsMecha`), m/s | 8 | 5 | 6 |

- Sopra questi tetti c'è il **limite di ribaltamento** di ogni mech (`tipLimit`), calcolato una volta dall'impronta dei pad e dall'altezza del baricentro: `g · semiappoggio / altezza · 0,36` in avanti e di lato. In pratica è lui a decidere: per i bipedi di fabbrica vale circa 0,8–1 m/s² in frenata. In partenza in avanti il mech si sbilancia all'indietro, dove ha più margine, e il limite sale di 1,6 volte.
- Con il reattore in deficit (`authority < 1`) i cali di potenza arrivano a ogni passo: la velocità chiesta scende al 55%.
- In velocità la virata scende a `a_lat / v`, con `v` la velocità vera dello scafo (in frenata resta più alta del comando).
- La virata non passa dai piedi ma da una **coppia pura** attorno alla verticale. Su un piede solo, una spinta laterale per girare ribalterebbe il bipede. L'attrito lascia libera la rotazione già in corso, e la coppia porta la velocità d'imbardata a quella comandata.
- Tutti i limiti scalano con il **margine degli attuatori** (`headroom`, mappato su 0–1 fra l'8% e il 28%): con il pad più carico vicino al picco, il controllo ammorbidisce accelerazione, frenata e virata. Senza margine non muove il mech affatto (`stalled`) e la plancia avvisa il pilota: meglio fermo che a terra.
- **Lo sguardo guida lo scafo**: senza A/D la virata chiesta è `look.yaw × 1,7` (limitata a ±1), e la camera toglie dallo scarto la rotazione già fatta, così lo sguardo resta fermo nel mondo mentre il mech lo raggiunge. Dopo una virata con A/D l'inseguimento si sospende per un secondo, altrimenti la rotazione residua per inerzia comanderebbe una virata contraria.
- In marcia il controllo d'equilibrio tiene a terra, per la fisica, anche il **piede in volo**; l'alzata resta nella posa del modello. Nella marcia sul posto dell'hangar (`M`) invece la gamba in volo non regge peso e il carico passa all'altra.

Prova senza interfaccia (marcia avanti, curve a destra e sinistra, rilascio in curva, retromarcia, arresto; inclinazione massima per tratto):

| Baia | Mecha | Esito | Inclinazione massima |
| --- | --- | --- | ---: |
| 1 | VALKYRIE | regge | 2,3° |
| 2 | WRAITH | regge | 2,6° |
| 3 | GOLIATH | regge | 2,4° |
| 4 | SENTINEL | regge | 3,7° |
| 5 | REVENANT | regge (dalla configurazione con reattore ATLAS) | n.d. |
| 6 | LEVIATHAN | regge | 2,2° |

La stessa prova nell'app, con i tasti veri (`W`, `A`, `S`, `D`, `F` tramite gli eventi di input di DevTools), dà lo stesso esito su tutte e sei le baie.

`tests/marcia.test.ts` ripete la marcia a pieno carico per tutte e sei le baie a ogni `npm test`. In più mette in piedi da ferme per 8 s tutte le **424 coppie di telaio e gambe** che l'arsenale lascia montare (21 × 20 standard più 2 × 2 Titan, anche fra modelli diversi e con i quadrupedi): la garanzia vale con le braccia, il reattore e le armi di fabbrica della classe di ciascuna. Tutte e 424 reggono (la soglia d'inclinazione è 0,35 rad): `UNSTABLE_PAIRS` (`src/data/partsCatalog.ts`) è vuoto. Con i sei modelli 3D tolti per la licenza (1.12.0) sono scomparsi anche i cinque divieti che esistevano prima, PALADIN D-1 su SCOUT, HERON, TREADER e MK-4 e TAURUS-6 su MK-4: dipendevano dalla sagoma e dai piedi dei vecchi modelli, e con quelli nuovi le stesse coppie stanno in piedi. Il meccanismo resta: ogni coppia che cade deve stare in `UNSTABLE_PAIRS` con il suo motivo, e la prova controlla che le vietate cadano davvero e che tutte le altre restino in piedi. Il vecchio REVENANT, con 5,6 MW di deficit, restava fermo: da fermo i pad posteriori erano già al picco. È ciò che succede a ogni build con un deficit del genere.

In missione la massa segue ciò che il mech ha a bordo: `PhysicsMecha` aggiorna a passi di 20 kg la massa del collider del carico (munizioni, carburante, ricambi) e azzera quella delle armi sganciate.

Il modello 3D legge dal canale di posa (`LegPose`) schiacciamento, alzata, falcata e inclinazione dei piedi, e piega le gambe con la cinematica inversa.

`stepGait` ricava la falcata dalla velocità vera dello scafo: in appoggio il piede scorre sotto il mech alla velocità di marcia con segno opposto, quindi nel mondo sta fermo. Il passo si allunga fino a 0,84 volte l'altezza dell'anca, poi aumenta la cadenza fino a un ciclo ogni 0,62 s; oltre circa 4,8 m/s la suola comincia a slittare un poco, perché una macchina così non corre. `tests/marcia.test.ts` lo verifica per tutte le gambe di fabbrica. È solo posa: i pad della fisica restano a terra come prima.

## 5. Braccia

Ogni braccio è collegato alla spalla da un **giunto rotoidale** (asse trasversale) con servo in posizione: tiene l'arma in mira, cede sotto il rinculo e la riporta in linea. Frequenza propria 2.2 Hz; il rapporto di smorzamento è `0.25 + 0.75 · recoilAbsorb`.

Le lame non sparano: il servo esegue un fendente e il telaio ne subisce la reazione.

## 6. Fuoco e rinculo

`F` accoda una raffica per ogni arma montata (`burstCount`, `burstInterval`). I colpi partono a passo fisico, distanziati dalla cadenza reale.

Per ogni colpo (`useFireControl`):

- origine e direzione sono quelle **della volata in quell'istante**: un telaio che oscilla spara storto;
- il rinculo è la quantità di moto del proiettile, `p = projectileMass · muzzleVelocity`, applicata come impulso **alla volata**, sul corpo che regge l'arma (scafo o braccio);
- le armi a energia hanno massa nulla: nessun rinculo.

| Arma | Massa colpo | Velocità | Rinculo per colpo |
| --- | --- | --- | --- |
| MK-9 RAILGUN | 3.2 kg | 2400 m/s | 7.7 kN·s |
| QUAKE MORTAR | 46 kg | 190 m/s | 8.7 kN·s |
| MARAUDER 40 | 1.4 kg | 1150 m/s | 1.6 kN·s |
| LANCE P-7 | 0.6 kg | 3000 m/s | 1.8 kN·s |
| VULCAN V-30 | 0.36 kg | 1050 m/s | 0.38 kN·s |
| HYDRA-6 | 85 kg | 4 m/s (espulsione) | 0.34 kN·s |
| HELIOS L-2, REAPER BLADE | — | — | 0 |

Le armi sono puntate da una **soluzione di tiro** (`solveAim`): alzo e brandeggio verso il bersaglio, tenendo conto della caduta del proiettile. Il mortaio tira a parabola.

## 7. Proiettili

Ogni colpo è un punto materiale (`ProjectileSystem`):

- parte con la velocità ricevuta; i proiettili balistici **cadono per gravità**, fasci e missili a spinta no;
- in missione il **vento** sposta i colpi in volo: i missili ne risentono per il 42%, i proiettili per il 16%, i fasci per niente (`WIND_RESPONSE`);
- a ogni passo il tratto percorso è verificato con un **raggio contro i collider reali**: nessun attraversamento anche a frame bassi;
- colpisce **ciò che incontra** (bersaglio, terreno, edifici, mech). Chi è stato colpito si riconosce dal `userData` del corpo rigido (`player`, `enemy`, `target`);
- su un mech il punto d'impatto, riportato nel riferimento dello scafo, decide la **zona** (`locateHullHit`): gambe sotto il fondo dello scafo, struttura e arma vicino ai piloni dorsali, nucleo dai portelli posteriori, serbatoio in basso dietro, struttura altrove. Il danno si moltiplica per zona (nucleo ×1,35, serbatoio ×1,1, gambe ×0,8, braccia ×0,7).

La velocità di volo sullo schermo è `projectileSpeed` (ridotta per restare visibile); il rinculo usa invece la velocità di volata reale `muzzleVelocity`.

### Mezzi e paracadute

`src/sim/vehicles.ts` e `src/sim/parachute.ts` lavorano in unità SI e non sanno nulla della mappa; `field/fleet.ts` e `field/bailout.ts` ci aggiungono urti, terreno e vento.

| Che cosa | Modello |
| --- | --- |
| Fuoristrada | due assi, cerchio d'attrito delle gomme, motore a potenza costante, trasferimento di carico |
| Carro | due cingoli, aderenza, resistenza a girare, torre brandeggiata, rinculo del cannone sullo scafo |
| Caccia | corpo rigido con portanza, stallo, resistenza indotta, spinta e carrello a molle |
| Paracadute | vela con portanza e resistenza sull'aria che la investe, pendolo del pilota, freni, stallo; il vento la porta |

Un urto toglie velocità e corazza al mezzo, mai il pilota dal posto di guida: carri, auto e palazzi sono solidi pieni anche per i mezzi.

Prove: `tests/mezzi.test.ts` e `tests/paracadute.test.ts`.

## 8. Stress test

`S` applica tre impatti cinetici da 6–16 kN·s in punti casuali dello scafo, con direzione prevalentemente orizzontale. Sono impulsi veri: un bipede pesante a piedi larghi li assorbe, un bipede leggero o in deficit di potenza spesso cade.

Esito misurato sulle sei configurazioni di fabbrica (12 stress test ciascuna, simulazione senza interfaccia):

| Baia | Mecha | Gambe | Cadute su 12 |
| --- | --- | --- | ---: |
| 1 | VALKYRIE | bipede | 6 |
| 2 | WRAITH | bipede leggero, in deficit di potenza | 11 |
| 3 | GOLIATH | bipede Bastion, piedi larghi | 0 |
| 4 | SENTINEL | bipede Strider, anca bassa | 1 |
| 5 | REVENANT | bipede Ghost, misurato con la configurazione 1.0 | 10 |
| 6 | LEVIATHAN | bipede Titan, 104 t | 0 |

Fuoco, raffiche ripetute e marcia sul posto non fanno cadere nessuno dei sei. La marcia comandata non cambia questi numeri: da fermo il risolutore si comporta come prima. Se cambi le costanti di sospensioni o stress test, rifai questo giro: è il riferimento per capire se hai spostato l'equilibrio.

### Classe Titan

Un loadout Titan viene costruito alla scala di progetto e poi ingrandito di `MECH_CLASS_SCALE.titan = 1.6`: `computeMechRig` espone `rig.scale`, `buildMassModel` scala gli elementi di massa e i collider, il modello 3D e i traccianti usano lo stesso fattore. Le masse sono quelle di catalogo dei moduli Titan, non quelle standard ingrandite. In marcia un Titan va il 25% più veloce e vira il 30% più piano.

## 9. Statistiche e avvisi

`computeBuildStats` usa lo stesso rig e lo stesso modello delle masse del motore:

| Campo | Significato |
| --- | --- |
| `com` | baricentro reale |
| `balance` | margine del baricentro rispetto al bordo più vicino dell'appoggio, 0–100 |
| `tipAngle` | inclinazione oltre la quale il baricentro esce dall'appoggio |
| `totalRecoil` | quantità di moto di un ciclo di fuoco completo, N·s |
| `recoilTipRatio` | quota dell'impulso che ribalterebbe il telaio all'indietro |
| `rideSag`, `bottomedOut` | schiacciamento statico e fine corsa |

`isPhysicallyUnstable` segnala (senza bloccare il test) le build per cui la caduta è probabile: sovraccarico, fine corsa, `tipAngle < 6°`, rinculo oltre il 90% del margine.

## 10. Collaudo senza interfaccia

`stepSuspension` non dipende da React: lo stesso codice può girare in uno script Node con `@dimforge/rapier3d-compat`, costruendo il mondo dagli elementi di `buildMassModel`. È il modo più rapido per tarare le costanti: risultati deterministici, senza finestra e senza frame rate di mezzo.

## 11. Taratura

| Cosa | Dove |
| --- | --- |
| schiacciamento nominale, corsa, picco degli attuatori | `src/sim/suspension.ts` |
| controllo d'assetto (`LEVELLING`) | `src/sim/suspension.ts` |
| attrito, soglia di caduta, brownout | `src/sim/suspensionSolver.ts` |
| falcata, cadenza, spinta del piede, ondeggiare dello scafo | `src/sim/gait.ts` |
| limiti della marcia comandata | `DRIVE_ACCEL`, `LATERAL_ACCEL`, `TURN_ACCEL`, `YAW_GAIN` in `src/sim/suspensionSolver.ts` |
| velocità massime per tipo di gambe | `MAX_SPEED`, `MAX_TURN` in `mecha/PhysicsMecha.tsx` |
| vento, danni per zona, espulsione | `field/fieldState.ts`, `field/damage.ts`, `ProjectileSystem.tsx` |
| servo delle braccia, fendente | `mecha/PhysicsArm.tsx` |
| impatti dello stress test | `mecha/useStressTest.ts` |
| raffiche, dispersione, soluzione di tiro | `src/sim/ballistics.ts` |
| massa e velocità dei colpi | `src/data/partsCatalog.ts` |

Attenzione: in Rapier forze e coppie applicate con `addForce*` persistono e sono due accumulatori distinti. Il risolutore azzera **entrambi** a ogni passo (`resetForces` + `resetTorques`); dimenticarne uno fa accumulare coppia all'infinito.
