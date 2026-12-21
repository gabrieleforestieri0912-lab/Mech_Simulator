# Collaboratori, fase 2: i compagni in campo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Al poligono i piloti della stanza si vedono camminare, mirare e sparare, e abbattono gli stessi bersagli.

**Architecture:** Ogni computer manda 15 volte al secondo un pacchetto con il proprio stato e i colpi appena partiti; il server lo inoltra agli altri senza guardarci dentro. Chi riceve mostra i compagni con 120 ms di ritardo, interpolando, e fa volare i loro colpi. I bersagli abbattuti viaggiano come elenco completo in ogni pacchetto: si uniscono, e un pacchetto perso non conta.

**Tech Stack:** TypeScript, React Three Fiber, Rapier, Zustand, il server di `server/`.

**Spec:** `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`

## Global Constraints

- Tutti i vincoli del piano della fase 1 (parole, lingua, nessuna dipendenza nuova, nessuna pubblicazione, ramo `collaboratori`).
- Obiettivo: 60 fps sulla grafica integrata di riferimento.
- Coordinate in rete relative al centro della mappa.
- Niente fuoco amico: i colpi attraversano i compagni.
- Da soli non cambia nulla: stesse posizioni di partenza, nessun pacchetto.
- **In squadra per ora si va solo al poligono.** Negli altri tipi di missione gli ostili sarebbero diversi su ogni computer: si sbloccano con la fase 3.

## Decisioni

- **Piazzole.** Il mech parte sempre dalla sua baia; a spostarsi è la mappa. Il centro diventa `posizione della baia − piazzola`, quindi sgancio, elicotteri e fisica non si toccano. Piazzole, in coordinate della mappa: `[0,0]`, `[-12,0]`, `[0,14]`, `[-12,14]`. Misurate: almeno 13 unità libere da edifici e bersagli su entrambe le mappe; il terreno solido (±300) copre anche lo spostamento massimo (270).
- **Sgancio dei compagni.** Un compagno compare quando il suo mech tocca terra. I suoi elicotteri non si disegnano: quattro formazioni da quattro costerebbero troppo.
- **Edifici.** In questa fase i colpi dei compagni danneggiano gli edifici su ogni computer per conto proprio: possono esserci piccole differenze. Le toglie la fase 3.
- **Prova da soli.** Un comando fa entrare nella stanza compagni finti che camminano e sparano: serve a misurare gli fps, e all'utente per vedere la modalità senza altre persone.

## Review Focus

1. Un compagno con il computer lento o la rete a scatti: il suo mech deve scorrere, senza salti indietro → Task 2.
2. Un compagno che esce o rientra in hangar: il mech sparisce e non restano colpi o corpi fisici → Task 4.
3. Equipaggiamento sconosciuto o rovinato ricevuto dalla rete: il compagno si vede con un mech di serie, l'app non cade → Task 1.
4. Granata a grappolo di un compagno: si apre una volta sola, non due → Task 3.
5. Un colpo ricevuto non viene rispedito: niente rimbalzi infiniti → Task 3.

## File

| File | Compito |
|---|---|
| `src/net/protocol.ts`, `server/src/*` | `loadout` nel profilo, messaggio `field` inoltrato |
| `src/net/packet.ts` | contenuto del pacchetto di campo e suo controllo |
| `src/net/mates.ts` | stato dei compagni, interpolazione, invio e ricezione |
| `src/components/3d/field/Mates.tsx` | mech, pilota a piedi ed etichetta dei compagni |
| `server/scripts/compagni.mjs` | compagni finti |

---

### Task 1: Equipaggiamento e inoltro

**Files:** Modify `src/net/protocol.ts`, `server/src/room.ts`, `server/src/worker.ts`, `src/net/squad.ts`, `src/store/useRoomStore.ts`, `tests/collaboratori.test.ts`; Create `src/net/packet.ts`.

**Interfaces — Produces:**

```ts
// protocol.ts
interface Profile { /* …come ora… */ loadout: Record<string, unknown> | null } // null oltre 2048 caratteri di JSON
ClientMessage += { t: 'field'; data: Record<string, unknown> }
export interface FieldMessage { t: 'field'; from: number; data: Record<string, unknown> }
export function parseServer(text: string): RoomSnapshot | FieldMessage | null
// useRoomStore.ts
export const fieldLine: { on(listener: (message: FieldMessage) => void): () => void }
// packet.ts
export function cleanLoadout(raw: unknown): Loadout // sempre valido, sempre `stock: true`
export interface MatePacket {
  time: number; phase: 'drop' | 'combat' | 'ejecting' | 'over'
  mech: [x: number, y: number, z: number, heading: number, vx: number, vz: number]
  aim: Vec3; integrity: number
  foot: { at: Vec3; heading: number; weapon: FootWeaponId; speed: number; down: boolean } | null
  wind: [direction: number, speed: number]
  down: number[]   // bersagli abbattuti, tutti quelli noti
  shots: ProjectileEvent[]; flashes: MountId[]
}
export function parsePacket(raw: Record<string, unknown>): MatePacket | null
```

- [ ] **Step 1: Test che falliscono.**
  - `cleanLoadout`: un equipaggiamento valido resta uguale, con `stock: true` e senza `pilotId`; `null`, un pezzo inesistente o un'arma che non entra nell'attacco danno il mech di serie della baia 1; `callsign` tagliato a 20.
  - `parsePacket`: rifiuta `NaN`, `Infinity`, coordinate oltre ±400, `integrity` fuori da 0–1; tiene al massimo 64 colpi e 64 bersagli; scarta un singolo colpo non valido senza scartare il pacchetto.
  - Server: `apply` con `field` restituisce `false` (lo stato della stanza non cambia).
- [ ] **Step 2:** prove rosse, poi implementare. Un colpo ricevuto tiene solo i campi noti di `ProjectileEvent`; `owner` è sempre `'player'`, `remote` sempre `true`.
- [ ] **Step 3:** nel Worker, `field` si inoltra ai soli altri posti, a missione partita, e non passa da `broadcast`.
- [ ] **Step 4:** prove, typecheck dell'app e del server verdi. Commit «Collaboratori: equipaggiamento e pacchetti di campo».

### Task 2: Stato dei compagni

**Files:** Create `src/net/mates.ts`; Modify `src/components/3d/field/FieldDirector.tsx`, `FieldMap.tsx`, `FieldBackdrop.tsx`, `src/field/fieldState.ts`, `src/net/squad.ts`, `tests/collaboratori.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
// fieldState.ts
export const PADS: Array<[number, number]>
/** Centro della mappa nel mondo per il mech di quella baia, dalla piazzola assegnata. */
export function mapCentre(bayId: BayId, seat: number | null): { x: number; z: number } // null = da solo = [0,0]
// mates.ts
export interface Mate {
  seat: number; name: string; loadout: Loadout
  packets: Array<{ at: number; packet: MatePacket }> // `at`: orologio di chi manda
  lag: number // scarto fra il nostro orologio e il suo
}
export interface MateView { position: THREE.Vector3; heading: number; vx: number; vz: number; aim: THREE.Vector3; integrity: number; phase: MatePacket['phase']; foot: MatePacket['foot'] }
export const mates: Map<number, Mate>
export const useMates: UseBoundStore<StoreApi<{ seats: number[] }>> // cambia solo quando uno entra o esce dal campo
export function receive(mate: Mate, packet: MatePacket, now: number): void
export function view(mate: Mate, now: number, out: MateView): boolean // false: non ancora visibile
export const DELAY = 0.12
export function linkMates(): () => void
export function stepMates(now: number): void // chiamata da FieldDirector a ogni fotogramma
```

- [ ] **Step 1: Test che falliscono.**
  - `mapCentre(3, null)` è la posizione della baia 3; due piloti in baie e posti diversi che stanno sulla propria piazzola hanno coordinate di mappa uguali a `PADS[posto − 1]`.
  - Interpolazione: pacchetti a 0 e 0,1 s in x = 0 e x = 1, vista a metà → x = 0,5. La direzione interpola dalla parte corta fra +3,1 e −3,1.
  - Rete a scatti: pacchetti prodotti ogni 66 ms e ricevuti con ritardi fra 0 e 100 ms, vista a 60 Hz → la x non torna mai indietro.
  - Buco di 1 s: il mech prosegue con la sua velocità per 0,25 s, poi resta fermo.
  - `view` è `false` durante lo sgancio e senza pacchetti da 3 s.
  - Il vento e l'orologio seguono chi ospita: con uno scarto di 0,5 s l'orologio si avvicina al massimo del 10% e non torna mai indietro.
- [ ] **Step 2:** implementare. Si tengono gli ultimi 20 pacchetti; `lag` prende subito il ritardo minore visto e risale lentamente. Durante lo sgancio l'orologio di chi è indietro salta in avanti.
- [ ] **Step 3:** `FieldDirector`, `FieldMap` e `FieldBackdrop` usano `mapCentre`. I bersagli su rotaia seguono `field.time` invece dell'orologio della scena, così stanno nello stesso punto per tutti.
- [ ] **Step 4:** `canStart` vuole anche `setup.mode === 'range'`; per chi ospita gli altri tipi di missione sono spenti, con la nota «In squadra per ora si va al poligono».
- [ ] **Step 5:** tutte le prove, anche marcia e combattimento, verdi. Commit «Collaboratori: stato dei compagni e piazzole».

### Task 3: Colpi e bersagli comuni

**Files:** Modify `src/types/mecha.ts` (`ProjectileEvent.remote?: boolean`), `src/components/3d/ProjectileSystem.tsx`, `src/net/mates.ts`, `src/components/3d/field/FieldDirector.tsx` (`tickCrush` usa la stessa funzione), `src/field/fieldState.ts`, `tests/collaboratori.test.ts`.

**Interfaces — Produces:** `fellTarget(id: number, by?: string): void` in `fieldState.ts`, unico punto che abbatte un bersaglio e scrive il messaggio: «Bersaglio abbattuto, ne restano N», o «Falco ha abbattuto un bersaglio, ne restano N». Su un bersaglio già a terra non fa nulla.

- [ ] **Step 1: Test che falliscono.**
  - Si spediscono solo i colpi con `owner: 'player'` e senza `remote`; un colpo ricevuto non finisce mai nel pacchetto in uscita.
  - Origine, velocità e punto mirato si convertono fra due mappe con centri diversi e tornano uguali.
  - Un pacchetto con `down: [3, 5]` abbatte quei due; ripetuto non aggiunge messaggi.
- [ ] **Step 2:** implementare. Alla ricezione, per ogni colpo `fireBus.emit` e per ogni volata `shotBus.emit(muzzleName(200 + posto, attacco))`: vampa, rinculo della canna e suono arrivano da soli.
- [ ] **Step 3:** in `ProjectileSystem` un colpo `remote` vola, esplode e danneggia gli edifici, ma non abbatte bersagli e non tocca statistiche, ostili, reparti o pilota a piedi. Una granata a grappolo `remote` all'apertura sparisce con il suo sbuffo, senza bombette: arrivano come colpi loro.
- [ ] **Step 4:** prove verdi. Commit «Collaboratori: colpi e bersagli comuni».

### Task 4: I compagni a schermo

**Files:** Create `src/components/3d/field/Mates.tsx`; Modify `src/components/3d/HangarScene.tsx`, `src/components/3d/field/OnFoot.tsx` (esportare `usePilotRig` e `applyPose`), `src/field/instruments.ts` (`drawMap`), `src/components/ui/FieldHud.tsx` (bussola), `src/index.css` se serve un colore.

**Interfaces — Consumes:** `useMates`, `mates`, `view`.

- [ ] **Step 1:** `Mates` monta un `Mate` per posto, dentro `<Physics>`, sul modello di `Enemy`: corpo cinematico, `SegmentBatching`, `MechaModel` con `bayId` 200 + posto, `stepGait`. Collisioni `FENCE_GROUPS`: ferma i mech, lascia passare colpi e raggi delle sospensioni. Passi e fumo dei danni come per gli ostili.
- [ ] **Step 2:** etichetta: uno `Sprite` sopra lo scafo con nome e barra d'integrità, ridisegnato solo quando il valore cambia di un centesimo; stessa dimensione a schermo a ogni distanza, visibile anche dietro i muri.
- [ ] **Step 3:** a piedi: la figura del pilota con l'arma impugnata, e il mech resta dov'è.
- [ ] **Step 4:** minimappa e bussola: compagni in azzurro `#7fc8ff`, distinti da ostili (rosso) e depositi (giallo).
- [ ] **Step 5:** chi esce dalla stanza o rientra in hangar sparisce subito, con il messaggio «Falco è rientrato» o «Falco si è scollegato».
- [ ] **Step 6:** `npm run typecheck` e tutte le prove verdi. Commit «Collaboratori: i compagni si vedono in campo».

### Task 5: Compagni finti, prova e misura

**Files:** Create `server/scripts/compagni.mjs`; Modify `package.json` (`compagni`: `node server/scripts/compagni.mjs`), `docs/architettura.md`, `docs/sviluppo.md`, `CHANGELOG.md`.

- [ ] **Step 1:** `npm run compagni -- K7M-4QX 3 [versione]`: entrano fino a 3 compagni con mech diversi, si dichiarano pronti, alla partenza camminano in cerchio attorno alle piazzole, mirano e sparano a raffiche. La versione predefinita è quella del `package.json`. Accetta `--ritardo 150` per mandare i pacchetti con un ritardo casuale fino a quel valore.
- [ ] **Step 2: Prova con due copie vere dell'app.** Una cammina e spara, l'altra guarda: posizione, mira, vampe e suoni; un bersaglio abbattuto cade su entrambe; tutti abbattuti, vince la squadra; a piedi si vede il pilota; chi rientra sparisce. Ripetere con 150 ms di ritardo. Schermate per l'utente.
- [ ] **Step 3: Misura degli fps** nell'app Electron, in primo piano, 1920×1080, 20 secondi ciascuna, camminando: da solo; con 1 e con 3 compagni finti. Riportare media e peggior 1%, millisecondi di GPU e CPU (`__hangar.measure()`), e la scheda grafica usata.
  - Con 3 compagni sotto 58 di media: si toglie l'ombra ai compagni oltre 60 unità, poi la fusione a segmenti passa a quella statica oltre 100, e si rimisura.
  - Se non basta, ci si ferma e si riportano i numeri all'utente.
- [ ] **Step 4:** documenti, `npm run build`, commit «Collaboratori: compagni finti e documenti della fase 2».

## Cosa resta alla fase 3

Ostili, reparti, caccia, danni ai compagni, edifici identici per tutti, depositi in comune, missioni diverse dal poligono.
