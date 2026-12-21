# Collaboratori, fase 3: la battaglia in comune — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scontro, Resistenza e Incursione in squadra: stessi ostili, stessi reparti, stessi edifici, stesso esito per tutti.

**Architecture:** Chi ospita conduce la battaglia e ne manda lo stato completo dentro il suo pacchetto; gli altri la mostrano. Chi spara stabilisce cosa ha colpito e lo segnala a chi ospita con una richiesta numerata, ripetuta finché non è confermata. Ogni pilota calcola da sé i colpi che prende. Edifici e reparti li danneggia solo chi ospita, che vede volare i colpi di tutti.

**Tech Stack:** come le fasi 1 e 2; il server non cambia.

**Spec:** `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`

## Global Constraints

- Tutti i vincoli dei piani delle fasi 1 e 2.
- Da soli la battaglia resta identica: stessi numeri, stesse regole, stessi messaggi.
- Ostili: uno in più per ogni pilota oltre al primo, in ogni gruppo o ondata, massimo **6 insieme**. Livello: media della squadra. Soldati e carri restano quanti sono.
- Bersaglio degli ostili: il pilota visibile più vicino; cambia solo se un altro è più vicino di almeno un quarto.
- Niente fuoco amico, nemmeno dalle esplosioni dei compagni.
- Depositi in comune. Furto dei mech spento in squadra.
- Solo chi ospita può mandare lo stato della battaglia e i colpi ostili: da altri mittenti si scartano.
- Stato sempre completo e ripetuto, mai differenze: un pacchetto perso non deve contare.
- Finestre di prova: con `--mute-audio`, e solo dopo averlo chiesto all'utente.

## Anticipi rispetto al progetto

Due punti della fase 4 servono già qui, altrimenti la battaglia si ferma:

- **Chi ospita viene espulso:** la battaglia continua sul suo computer. Chiunque sia fuori combattimento resta sul campo fino all'esito della squadra. La camera che segue i compagni arriva con la fase 4: fino ad allora resta l'inquadratura del recupero.
- **Chi ospita si scollega:** la missione si chiude per tutti come interrotta, senza bocciatura.

## Review Focus

1. Due piloti colpiscono lo stesso ostile nello stesso istante: un solo abbattimento, un solo messaggio per ciascuno → Task 3.
2. Un vuoto di rete mentre si spara: nessun danno perso né contato due volte → Task 1.
3. Ultimo ostile abbattuto da chi non ospita, mentre chi ospita è già espulso: la squadra vince → Task 5.
4. Un compagno si scollega mentre gli ostili mirano a lui: cambiano bersaglio e non sparano al vuoto → Task 2.
5. Un'ondata nuova arriva mentre un compagno ha ancora agganciato un relitto: l'aggancio cade e nessun mech nuovo eredita i danni del vecchio → Task 4.

## File

| File | Compito |
|---|---|
| `src/net/packet.ts` | stato della battaglia e richieste, con il loro controllo |
| `src/net/battle.ts` | scrive lo stato (chi ospita), lo applica (gli altri), gestisce le richieste |
| `src/field/squad.ts` | elenco dei piloti in campo e scelta del bersaglio |
| `src/field/mission.ts` | regole pure: numero di ostili, vittoria, sconfitta |
| `src/components/3d/field/FieldDirector.tsx` | diviso fra battaglia e pilota |

---

### Task 1: Stato della battaglia e richieste

**Files:** Modify `src/net/packet.ts`, `src/net/mates.ts`; Create `src/net/battle.ts`, `tests/battaglia.test.ts` (aggiunto a `npm test`).

**Interfaces — Produces:**

```ts
// packet.ts — MatePacket guadagna:
ecm: number; claims: Claim[]; world: WorldState | null // world solo da chi ospita
export type Claim = { n: number } & (
  | { k: 'enemy'; id: number; wave: number; zone: Zone; mount: MountId | null; damage: number; from: Vec3 | null; shieldBonus?: number }
  | { k: 'unit'; id: number; damage: number }
  | { k: 'blast'; at: Vec3; damage: number; radius: number }   // lama contro un edificio
  | { k: 'smoke'; at: Vec3; bearing: number }
  | { k: 'depot'; index: number })
export interface WorldState {
  acks: Array<[seat: number, n: number]>
  wave: number; nextWaveIn: number; objectives: number[]; depots: number[]
  enemies: Array<{ id: number; source: BayId; at: [x: number, z: number, heading: number, vx: number, vz: number]; aim: Vec3; hp: number; shield: number; alive: boolean; seen: boolean; by: number }> // by: posto di chi l'ha abbattuto, 0 nessuno
  units: Array<{ id: number; kind: UnitKind; team: UnitTeam; model: number; at: [x: number, z: number, heading: number]; hp: number; moving: boolean; shotAt: number }>
  fallen: number[]; crumbled: Array<[index: number, stage: number]>
  smoke: Array<[x: number, z: number, born: number]>
  flight: { side: 'ally' | 'hostile'; origin: Vec3; direction: Vec3; startedAt: number } | null
  outcome: 'won' | 'lost' | null
}
// battle.ts
export function leading(): boolean // da soli, o chi ospita
export function claim(entry: ClaimBody): void // in coda finché non è confermata, massimo 200
export function pendingClaims(): Claim[]
export function acceptClaims(seat: number, claims: Claim[], apply: (claim: Claim, seat: number) => void): void
```

- [ ] **Step 1: Test che falliscono.**
  - Richieste 1, 2, 3 consegnate due volte e poi 3, 4: `apply` riceve 1, 2, 3, 4 una volta sola. Dopo la conferma di 3 in coda resta solo la 4.
  - `parsePacket` scarta `world` malformato tenendo il resto del pacchetto; limita a 6 ostili, 24 reparti, 400 edifici, 40 nuvole, 200 richieste; rifiuta danni negativi o oltre 20.000 e indici non interi.
  - `world` e colpi con `owner: 'enemy'` da chi non ospita vengono ignorati.
- [ ] **Step 2:** prove rosse, implementare, verdi. Un pacchetto pieno (64 colpi, 6 ostili, 24 reparti, 100 edifici, 50 richieste) resta sotto 64 KB: c'è una prova.
- [ ] **Step 3:** Commit «Collaboratori: stato della battaglia e richieste».

### Task 2: Più piloti per gli ostili

**Files:** Create `src/field/squad.ts`; Modify `src/components/3d/field/Enemies.tsx`, `src/field/units.ts`, `src/field/airstrike.ts`, `src/components/3d/mecha/collision.ts`, `src/components/3d/field/Mates.tsx`, `src/components/3d/ProjectileSystem.tsx`, `src/types/mecha.ts`.

**Interfaces — Produces:**

```ts
// field/squad.ts
export interface FieldPilot { seat: number; position: THREE.Vector3; centreY: number; ecm: number; onFoot: boolean }
export function activePilots(): FieldPilot[] // il pilota di questo computer è sempre seat 0 da solo; un pilota a piedi compare come oggi
export function choosePilot(from: THREE.Vector3, current: number | null, visible: (pilot: FieldPilot) => boolean): FieldPilot | null
// mecha.ts — ProjectileEvent.homingPlayer diventa homingSeat?: number
// collision.ts
export const MATE_GROUPS // li vedono i colpi ostili e i mech, non i colpi dei piloti
```

- [ ] **Step 1: Test che falliscono** per `choosePilot`: il più vicino visibile; a 100 e 80 unità resta sul corrente, a 100 e 74 cambia; corrente sparito → il più vicino; nessuno → `null`. Con un solo pilota il bersaglio è quello di oggi, pilota a piedi compreso.
- [ ] **Step 2:** `Enemies`, `units` e `airstrike` usano `activePilots`. La linea di vista riconosce il corpo del pilota mirato, anche se è un compagno. I caccia ostili battono un pilota scelto a caso.
- [ ] **Step 3:** i corpi dei compagni passano a `MATE_GROUPS`, con `userData { kind: 'mate', seat }`. Un colpo ostile su un compagno si ferma con il suo effetto e senza danno: quello lo conta il computer del compagno.
- [ ] **Step 4:** prove, anche combattimento e marcia, verdi. Commit «Collaboratori: gli ostili scelgono fra più piloti».

### Task 3: Danni

**Files:** Modify `src/field/damage.ts`, `src/field/destruction.ts`, `src/field/units.ts`, `src/components/3d/ProjectileSystem.tsx`, `src/components/3d/mecha/useFireControl.ts`, `src/net/mates.ts`.

**Interfaces — Consumes:** `leading`, `claim`. **Produces:** `EnemyState.by: number`, `EnemyState.source: BayId`; `strikeEnemy(enemy, location, damage, from?, shieldBonus?, seat = 0)`.

- [ ] **Step 1: Test che falliscono.**
  - Da chi non ospita `strikeEnemy` non tocca `hp`, mette una richiesta in coda e accende subito la conferma di colpo; `stats.damageDealt` cresce del danno effettivo.
  - Due richieste mortali da posti diversi sullo stesso ostile: `by` resta il primo.
  - Una richiesta con `wave` diversa dall'ondata in corso si scarta.
  - Chi non ospita non danneggia edifici né reparti; chi ospita danneggia gli edifici anche con i colpi `remote`.
  - Un colpo ostile ricevuto danneggia il mech di questo computer, una volta sola.
- [ ] **Step 2:** implementare. Lo sfondamento camminando dei compagni lo calcola chi ospita, con `crushAt` sulla loro posizione, massa e velocità. I colpi ostili, dei reparti e dei caccia partono da chi ospita e viaggiano come quelli dei piloti, con il loro `owner`.
- [ ] **Step 3:** prove verdi. Commit «Collaboratori: danni decisi una volta sola».

### Task 4: Chi non ospita mostra la battaglia

**Files:** Modify `src/net/battle.ts`, `src/components/3d/field/Enemies.tsx`, `src/components/3d/field/enemyRoster.ts`, `src/field/destruction.ts`, `src/field/airstrike.ts`, `src/field/smoke.ts`, `src/components/3d/field/FieldDirector.tsx`.

**Interfaces — Produces:**

```ts
export function writeWorld(): WorldState                      // chi ospita
export function applyWorld(world: WorldState, now: number): void // gli altri, a ogni pacchetto
export function moveWorld(now: number): void                   // gli altri, a ogni fotogramma: interpola come i compagni
// destruction.ts
export function matchStructures(fallen: number[], crumbled: Array<[number, number]>): void
// enemyRoster.ts
export function enemyFrom(id: number, source: BayId, armor: number): EnemyState
```

- [ ] **Step 1: Test che falliscono.**
  - `writeWorld` → JSON → `parsePacket` → `applyWorld` su uno stato vuoto, con baia diversa: stessi ostili, reparti, obiettivi e depositi, in coordinate di mappa uguali.
  - Ondata nuova: i relitti spariscono, gli id ripartono con mech nuovi a piena integrità, `lock` e `marked` si azzerano.
  - `matchStructures` ripetuta non fa crollare due volte; un edificio perso di vista passa direttamente al crollo.
  - Un ostile che muore con `by` uguale al proprio posto dà la conferma d'abbattimento; con un altro posto dà «Falco ha messo fuori combattimento un ostile, ne restano N».
- [ ] **Step 2:** `Enemies` si divide: la condotta gira solo con `leading()`; modello, passo e corpo leggono lo stato in entrambi i casi. Il corpo si muove con `moveBody`, spostata da `Mates.tsx` in `mecha/moveBody.ts`.
- [ ] **Step 3:** anche gli ostili si disegnano come figure fuse (`fused`): con 6 ostili e 3 compagni le chiamate di disegno di oggi non reggerebbero. Vale anche da soli.
- [ ] **Step 4:** prove verdi. Commit «Collaboratori: la battaglia si vede uguale per tutti».

### Task 5: Missione ed esito

**Files:** Create `src/field/mission.ts`; Modify `src/components/3d/field/FieldDirector.tsx`, `src/field/missions.ts`, `src/field/hijack.ts`, `src/field/support.ts`, `src/net/squad.ts`, `src/components/ui/SquadPanel.tsx`, `src/components/ui/TestPanel.tsx`, `src/components/ui/FieldHud.tsx`.

**Interfaces — Produces:**

```ts
// missions.ts
export const MAX_ENEMIES = 6
export function enemyCount(mode, difficulty, wave, pilots = 1): number
// mission.ts
export function outcomeOf(state: { mode: FieldMode; wave: number; targets: boolean[]; enemies: boolean[]; objectives: boolean[]; pilots: boolean[] }): 'won' | 'lost' | 'next-wave' | null
```

- [ ] **Step 1: Test che falliscono.**
  - `enemyCount`: con un pilota i valori di oggi per ogni missione e difficoltà; Scontro normale con 4 piloti → 6; Resistenza, terza ondata difficile con 4 → 6; poligono sempre 0.
  - `outcomeOf`: vittoria per ogni missione; ultimo ostile abbattuto con chi ospita fuori combattimento → `'won'`; nessun pilota attivo → `'lost'`; vittoria e sconfitta insieme → `'won'`.
  - `canStart` accetta tutte le missioni.
- [ ] **Step 2:** `FieldDirector` si divide in `stepBattle` (vento, ostili, reparti, caccia, ondate, obiettivi, esito), che gira per chi ospita finché la missione è aperta, e `stepPilot` (sistemi di bordo, rifornimento, espulsione), che gira per ognuno. Le condizioni `phase === 'combat'` della battaglia diventano `battleOn()`.
- [ ] **Step 3:** in squadra un pilota fuori combattimento resta sul campo con «Fuori combattimento: la squadra continua» e torna in hangar con tutti, 5 secondi dopo l'esito. Il rapporto si manda allora: `won` per chi è in piedi, `ejected` per chi è stato espulso, anche se la squadra vince. A sconfitta, `ejected` o `aborted` come oggi.
- [ ] **Step 4:** chi ospita sparisce dalla stanza a missione aperta: messaggio «Chi ospitava è uscito: missione interrotta», rapporto `aborted`, rientro.
- [ ] **Step 5:** abbordaggio spento in squadra («In squadra i mech ostili non si rubano»); tutte le missioni sbloccate; via le note «per ora solo il poligono».
- [ ] **Step 6:** prove verdi. Commit «Collaboratori: missioni in squadra ed esito comune».

### Task 6: Prove, misura e documenti

**Files:** Modify `server/scripts/compagni.ts` (i compagni finti mirano all'ostile più vicino, mandano richieste vere e perdono integrità se colpiti; con `--muti` no), `docs/architettura.md`, `CHANGELOG.md`.

- [ ] **Step 1: Due copie vere**, dopo aver chiesto all'utente, per ciascuna missione: stessi ostili nello stesso posto; abbattimenti contati una volta; stesso palazzo crollato; deposito condiviso; chi ospita espulso e il compagno che finisce la missione; chi ospita che chiude l'app. Ripetere lo Scontro con 150 ms di rete a scatti. Vedere anche un compagno a piedi, rimasto da verificare dalla fase 2.
- [ ] **Step 2: Da soli** le tre missioni come prima: numero di ostili, vittoria, espulsione, furto di un mech.
- [ ] **Step 3: Misura**, con il piano energetico annotato e senza cambiarlo: da soli in Scontro prima e dopo la fase; 3 compagni con 6 ostili, sparando. Riportare fps, peggior 1%, chiamate di disegno, GPU e CPU.
  - Obiettivo: 60 fps in «Bilanciato». Se mancano, `MAX_ENEMIES` scende a 5 e poi a 4, rimisurando. Sotto, ci si ferma e si portano i numeri all'utente.
- [ ] **Step 4:** documenti, `npm run build`, revisione finale del ramo, commit «Documenti: battaglia in comune».

## Cosa resta alla fase 4

Camera che segue i compagni dopo l'espulsione, rapporto e paga in squadra rifiniti, focus da tastiera entrando in stanza, manuale operativo.
