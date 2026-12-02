# Fisica e balistica

La simulazione usa **Rapier** tramite `@react-three/rapier`. L'obiettivo non è una simulazione ingegneristica certificata, ma un modello **coerente e leggibile**: una build pesante, sbilanciata o sottoalimentata deve comportarsi diversamente da una build sana, e il rinculo deve spostare davvero il telaio.

Tutte le unità sono quelle del dominio: metri, kg, MW, N·s.

## 1. Configurazione del mondo

```tsx
<Physics
  gravity={[0, -9.81, 0]}
  timeStep={1 / 60}
  updateLoop="independent"
  paused={!anyTestMode}
>
```

- **Passo fisso 60 Hz.** Con `timeStep="vary"` un frame da 80 ms produceva un singolo passo da 80 ms: i vincoli (gambe, giunti, contatti) diventavano instabili e il mecha si ribaltava da solo.
- **Loop indipendente dal render.** La fisica continua a 60 Hz anche se il renderer scende a 12–15 FPS su GPU integrata.
- **Pausa in costruzione.** Se nessuna baia è in test, il mondo è in pausa: nessun costo di simulazione.

Il pavimento statico è un cuboide `[62, 0.5, 58]` centrato a `y = -0.5` (superficie a `y = 0`). Ogni baia ha un disco cilindrico di raggio 5.3 e semi-altezza 0.18 a `y = 0.18`, quindi la superficie calpestabile è a `PLATFORM_TOP = 0.36`.

## 2. Stage e recinto

`PhysicsStage` è sempre montato:
- pavimento;
- cinque dischi delle piattaforme.

Quando la baia attiva entra in test, vengono aggiunti:
- **recinto fisico** invisibile: quattro pareti a ±5 m (larghezza 10.1 m, altezza 5 m). Le barriere olografiche sono solo la rappresentazione visiva; i collider contengono il telaio su tutti i lati.
- **bersaglio fisso**: colonna `[1.9, 2.3, 0.8]` a `y = 2.3` e base `[1.6, 0.25, 1.4]` a `y = 0.25`. Il mecha può collidervi contro.

La parete posteriore della barriera **non viene disegnata**, ma il collider resta: la regia di collaudo guarda il mecha da dietro e non deve avere un piano olografico davanti all'obiettivo.

## 3. Corpo del mecha

### Telaio

`PhysicsMecha` crea un `RigidBody` principale:

```tsx
<RigidBody
  position={[layout.position[0], startY, layout.position[2]]}
  rotation={[0, layout.yaw, 0]}
  colliders={false}
  linearDamping={0.28}
  angularDamping={0.45}
  canSleep={false}
  ccd
  gravityScale={1}
/>
```

- `startY = PLATFORM_TOP + 0.05 = 0.41`.
- `colliders={false}`: i collider sono dichiarati a mano per controllare massa e forma.
- `ccd` evita il tunnelling con gli impulsi di stress.
- `canSleep={false}` mantiene attiva la stabilizzazione.

Collider del telaio:

| Collider | Posizione locale | Densità | Ruolo |
| --- | --- | --- | --- |
| Cuboide `[halfWidth, height/2, depth/2]` | `y = shoulderY − height·0.34` | 1500 | torso |
| Cuboide `[halfWidth·0.72, 0.28, depth·0.55]` | `y = shoulderY − height·0.9` | 1100 | bacino |
| Cuboide `[0.55, 0.6, 0.34]` | `z = −depth/2 − 0.3` | 1200 | zaino/reattore |

Lo zaino è volutamente leggero e vicino al corpo: con densità e volume eccessivi spostava il centro di massa oltre il tallone e il mecha si ribaltava lentamente da solo.

### Gambe

**Bipedi**
- due capsule `[hipHeight·0.3, 0.22]` a `x = ±supportWidth·0.34`, `y = hipHeight·0.55`, densità 1100;
- due cuboidi plantari `[0.32, 0.13, 0.62]` a `y = 0.13`, `z = 0.02`, densità 2600, attrito 1.5. Il piede fisico include il tallone, più lungo del modello, per tenere il baricentro dentro il poligono di appoggio;
- un cuboide bacino `[supportWidth·0.42, 0.25, 0.42]`.

**Quadrupede**
- quattro capsule + quattro piedi a `(±1.2, ±0.75)`;
- un cuboide centrale di raccordo.

**Cingoli**
- due cuboidi `[0.45, 0.5, 1.45]` a `x = ±1.02`, `y = 0.64`;
- un cuboide centrale `[0.8, 0.45, 0.8]` a `y = 1.2`.

### Braccia

Le braccia sono **corpi rigidi separati**, agganciati al torso con `useSphericalJoint`:

```tsx
useSphericalJoint(rootRef, leftArmRef,  [[-shoulderX, shoulderY, 0.05], [0, 0, 0]])
useSphericalJoint(rootRef, rightArmRef, [[ shoulderX, shoulderY, 0.05], [0, 0, 0]])
```

Ogni braccio ha una capsula `[arms.length·0.28, 0.22]` a `y = −arms.length·0.45`, densità 420, e un damping alto (`linearDamping 0.7`, `angularDamping 1.5`) per evitare pendolamenti eccessivi. Il giunto sferico consente oscillazione ma non traslazione: la spalla resta attaccata.

## 4. Modello di stabilità

`computeBuildStats` (`src/lib/stats.ts`) è una **funzione pura**: la stessa usata dalla UI e dalla fisica.

### Massa e carico

```text
totalWeight = Σ peso(telaio, gambe, braccia, reattore, armi)
loadRatio   = totalWeight / legs.maxLoad
```

### Potenza

```text
powerOutput = reactor.power
powerDraw   = Σ |power| di telaio, gambe, braccia, armi
powerBalance = powerOutput − powerDraw
```

I reattori hanno `power` positivo; tutti gli altri moduli hanno valori negativi o nulli.

### Centro di massa

Il COM è calcolato come media pesata di campioni:

| Componente | Posizione del campione |
| --- | --- |
| Telaio | `(0, shoulderY − 0.55, 0)` |
| Gambe | `(0, hipHeight · 0.5, 0)` |
| Braccia | `(0, shoulderY − arms.length · 0.55, 0)` |
| Reattore | `(0, shoulderY − 0.35, −0.9)` |
| Arma `i` | posizione del mount `i` |

```text
com = Σ (peso_i · posizione_i) / Σ peso_i
```

### Baricentro e stabilità

```text
lateralRatio = |com.x| / max(0.4, supportWidth · 0.6)
foreRatio    = |com.z| / max(0.4, supportDepth · 0.75)
balance      = clamp(100 − lateralRatio·38 − foreRatio·22, 0, 100)

stability = legs.stability · 0.72 + balance · 0.28
stability −= min(60, (loadRatio − 0.95) · 130)   se loadRatio > 0.95
stability −= 8                                    se powerDeficit
stability −= 4                                    se totalRecoil > 70
stability  = 0                                    se non ci sono gambe
stability  = clamp(stability, 0, 100)
```

### Soglia di instabilità

```ts
isPhysicallyUnstable(stats) =
  stats.stability < 58 ||
  stats.isOverweight ||
  stats.balance < 58 ||
  !stats.maxLoad
```

Se è vera:
- il pulsante di test diventa `Avvia collaudo a rischio`;
- dopo **1100 ms** dall'avvio viene applicato un impulso di collasso;
- il controllo di assetto PD viene disabilitato.

L'impulso di collasso:

```text
force = 16000 + (100 − stability)·420 + (overweight ? 12000 : 0)
impulso = (random·force, force·0.12, random·force) applicato in cima al torso
torque  = (random·force·0.4, random·force·0.2, random·force·0.4)
```

## 5. Stabilizzazione

Per le build stabili, ogni frame:

```ts
if (up.y < 0.35) tipped = true

if (!unstable && !tipped && up.y > 0.4) {
  const strength = 3200 * delta * (0.6 + (100 - stability) / 140)
  body.applyTorqueImpulse({ x: -up.z * strength, y: 0, z: -up.x * strength })
  body.setAngvel({ x: ωx * 0.972, y: ωy * 0.985, z: ωz * 0.972 })
}
```

- È un **PD leggero**, non un lock: corregge l'inclinazione e smorza la rotazione, ma non rende il mecha invincibile.
- Il latch `tipped` scatta sotto 35° di inclinazione: una volta caduto, non si rialza da solo.
- Se il corpo scende sotto `y = −4` viene riposizionato sulla piattaforma con velocità azzerate (recupero da eventuali tunnelling estremi).
- Con `engineOn` vengono aggiunte micro-oscillazioni sinusoidali: è il "gait procedurale", un effetto di assetto.

## 6. Rinculo

Costante di scala:

```ts
const RECOIL_SCALE = 40
```

Il valore di catalogo `recoilImpulse` è in N·s; il rinculo effettivo è `recoilImpulse · 40`. A 120 un ciclo di fuoco da quattro armi spostava il mecha di oltre due metri, facendolo uscire dall'inquadratura; 40 produce un'oscillazione credibile.

Per ogni arma:

```text
direzione = normalize(target − muzzle)
impulso   = (−dir.x·recoil, |recoilImpulse|·6, −dir.z·recoil)
punto     = posizione mondiale del muzzle
body.applyImpulseAtPoint(impulso, punto)
```

- Se l'arma è impugnata (`leftHand`/`rightHand`) viene applicato anche un impulso al corpo del braccio (`recoilImpulse · 7`) e una quota al torso (`recoil · 0.35`).
- Ogni colpo emette `shakeBus` con intensità `min(0.45, recoilImpulse · 0.008)`.
- Il muzzle è un oggetto 3D nominato `muzzle-bay{bayId}-{mount}`; se non viene trovato, si usa una posizione di fallback sulla spalla o sulla mano.

### Volata

Il numero di proiettili per arma dipende dalla cadenza:

| `rateOfFire` | Proiettili per ciclo |
| --- | --- |
| ≥ 10 colpi/s | 3 |
| ≥ 4 colpi/s | 2 |
| < 4 colpi/s | 1 |

Il rinculo viene applicato **una volta per arma**, non per proiettile.

Esempio: la build di fabbrica della baia 1 (Railgun 480 + Hydra-6 720 + Plasma 340, più una lama da mischia) supera i 1000 HP del bersaglio in una sola volata. Per questo lo smoke test `HP 1000 → 0` è immediato.

## 7. Stress test

Tre impulsi in punti casuali del tronco:

```text
for i in 0..2:
  punto = (random·width·1.4, startY + 1.4 + random·2.8, random·depth·1.4)
  forza = 7000 + random·9000
  applyImpulseAtPoint((random·forza, random·forza·0.4, random·forza), punto)
```

Più scintille, onda d'urto e `shakeBus(0.7)`. Una build al limite può ribaltarsi.

## 8. Proiettili e hit detection

I proiettili sono **traccianti visivi** gestiti da `ProjectileSystem`, non corpi Rapier. Questo evita centinaia di collider dinamici e rende il comportamento prevedibile.

Ogni frame:

```text
step = min(delta, 0.12)
pos += direction · speed · step
```

Il test di collisione è **segmento–sfera** contro il centro del bersaglio:

```text
segmento = pos − posPrecedente
t = clamp(dot(target − posPrecedente, segmento) / |segmento|², 0, 1)
closest = posPrecedente + segmento · t
hit = |closest − target| < hitDistance
```

- `hitDistance = 1.5` per balistica/energia, `2.2` per i missili.
- Il clamp del delta e il test sul segmento evitano il tunnelling quando un frame dura 80 ms.
- Il proiettile viene rimosso dopo 2.8 s o se scende sotto `y = 0.02`.
- In caso di impatto, `damageTarget(projectile.bayId, damage)` scala gli HP della baia di origine.

### Armi da mischia

Le armi `melee` non generano proiettili: emettono uno `SparkBurst` davanti al mecha e applicano il rinculo. Non infliggono danno al bersaglio. È un limite noto, documentato in [sviluppo.md](sviluppo.md#roadmap-tecnica).

## 9. Parametri da tarare

| Parametro | File | Effetto |
| --- | --- | --- |
| `timeStep` | `HangarScene.tsx` | stabilità vs. costo CPU |
| `RECOIL_SCALE` | `MechaAssembly.tsx` | quanto il rinculo sposta il telaio |
| densità collider | `MechaAssembly.tsx` | distribuzione della massa |
| `linearDamping` / `angularDamping` | `MechaAssembly.tsx` | inerzia e smorzamento |
| soglie `stability`/`balance` | `lib/stats.ts` | quando una build è "instabile" |
| forza di stabilizzazione | `MechaAssembly.tsx` | rigidità del controllo di assetto |
| `hitDistance` | `TestRange.tsx` | generosità del hit test |
| `speed`, `damage`, `rateOfFire` | `partsCatalog.ts` | balistica e tempo di kill |

Dopo ogni modifica: `npm run typecheck && npm run build`, poi collaudo manuale su almeno una baia bipede, una quadrupede e una a cingoli.
