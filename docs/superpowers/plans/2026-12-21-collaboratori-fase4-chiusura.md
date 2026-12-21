# Collaboratori, fase 4: chiusura e rifiniture — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chi è fuori combattimento segue i compagni, il rapporto parla della squadra, e la modalità è documentata e provata in tutto ciò che oggi manca.

**Architecture:** La camera esterna che c'è già viene puntata su un compagno invece che sul proprio mech. Il rapporto guadagna un elenco della squadra, facoltativo, così gli storici già salvati restano validi. Rete e battaglia non cambiano.

**Tech Stack:** come le fasi precedenti; il server non cambia.

**Spec:** `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`

## Global Constraints

- Tutti i vincoli dei piani precedenti (parole, lingua, nessuna dipendenza nuova, ramo `collaboratori`, nessuna pubblicazione).
- Da soli non cambia nulla: camera, rapporto e rientro restano quelli di oggi.
- I salvataggi e gli storici esistenti si aprono come prima.
- La paga non cambia: piena a chi arriva in fondo; chi è stato espulso ha l'esito «espulso» anche se la squadra vince.
- Finestre di prova con `--mute-audio`, e solo dopo averlo chiesto all'utente.

## Review Focus

1. Il compagno che sto guardando viene espulso o si scollega: la camera passa a un altro, o resta ferma dov'era se non c'è più nessuno → Task 1.
2. Il compagno che guardo scende a piedi: la camera segue lui, non il mech vuoto → Task 1.
3. Chi ospita preme `T` per abitudine: non deve chiudere la missione a tutti con un tasto solo → Task 2.
4. Una partita salvata prima di questa versione: storico e rapporto si aprono → Task 2.
5. Un nome lunghissimo o due piloti con lo stesso nome nel rapporto: si leggono e non si confondono → Task 2.

---

### Task 1: Seguire i compagni

**Files:** Create `src/field/spectator.ts`; Modify `src/components/3d/field/FieldCamera.tsx`, `src/components/ui/FieldHud.tsx`, `tests/battaglia.test.ts`.

**Interfaces — Produces:**

```ts
// spectator.ts
export interface Watched { seat: number; name: string; at: THREE.Vector3; heading: number; height: number; onFoot: boolean }
export function watching(): boolean // in squadra, fuori combattimento, volo di recupero finito, missione ancora aperta
export function watchable(): Watched[] // compagni ancora in grado di combattere, in ordine di posto
export function watched(): Watched | null // quello scelto, o il primo se non c'è più
export function watchNext(step: 1 | -1): void
```

- [ ] **Step 1: Test che falliscono.** Con i posti 2, 3 e 4 in campo: si parte dal 2; `watchNext(1)` porta al 3, tre volte tornano al 2; se il 3 esce mentre lo si guarda si passa al 4; senza nessuno `watched()` è `null`; un compagno a piedi dà la posizione del pilota e `onFoot: true`.
- [ ] **Step 2:** in `FieldCamera`, quando `watching()`: stessa camera esterna di oggi, attorno a `watched().at`, con lo sguardo libero del mouse; 13,5 unità dietro un mech, la distanza `FOOT_CHASE` dietro un pilota. I muri la spingono avanti come già fanno. Il passaggio da un compagno all'altro dura 0,4 secondi. Se non c'è nessuno la camera resta dov'è.
- [ ] **Step 3:** clic sinistro o freccia destra: compagno successivo; clic destro o freccia sinistra: precedente. I tasti del mech non fanno nulla.
- [ ] **Step 4:** plancia: al posto del riquadro centrale, una striscia in basso «Segui Falco · ← → per cambiare», con integrità del compagno. Il riquadro grande torna con l'esito.
- [ ] **Step 5:** prove verdi. Commit «Collaboratori: chi è fuori combattimento segue i compagni».

### Task 2: Rapporto della squadra e uscita di chi ospita

**Files:** Modify `src/field/fieldState.ts`, `src/field/damage.ts`, `src/components/3d/field/FieldDirector.tsx`, `src/lib/missionLog.ts`, `src/components/ui/MissionDebrief.tsx`, `src/store/useCompanyStore.ts` (`requestMission`), `src/components/ui/MissionBar.tsx`, `tests/battaglia.test.ts`, `tests/azienda.test.ts`.

**Interfaces — Produces:**

```ts
// MissionReport guadagna, facoltativo:
squad?: Array<{ seat: number; name: string; callsign: string; kills: number; standing: boolean }>
// FieldRuntime guadagna:
tally: Record<number, number> // ostili abbattuti per posto; lo aggiorna downEnemy
```

- [ ] **Step 1: Test che falliscono.**
  - Due ostili abbattuti dal posto 2 e uno dal posto 1: il rapporto riporta 2 e 1, uguali su chi ospita e sul compagno, anche dopo un cambio di ondata.
  - `standing` è falso per chi è stato espulso; chi si è scollegato resta in elenco con `standing: false`.
  - Da soli `squad` non c'è. Un salvataggio senza `squad` si carica e il rapporto si apre.
  - `requestMission` di chi ospita, a battaglia aperta con altri in campo: la prima pressione avvisa «Se rientri la missione finisce per tutti: premi ancora T», la seconda entro 3 secondi rientra. Per un compagno, e dopo l'esito, basta una.
- [ ] **Step 2:** nel rapporto, sotto i numeri, la sezione «Squadra»: posto, nome, mech, ostili abbattuti, «in piedi» o «fuori combattimento». Il posto davanti al nome distingue gli omonimi; i nomi lunghi si troncano. «Ostili fuori combattimento» in squadra diventa «… dalla squadra».
- [ ] **Step 3:** prove verdi. Commit «Collaboratori: rapporto della squadra».

### Task 3: Tastiera e manuale

**Files:** Modify `src/components/ui/SquadPanel.tsx`, `docs/manuale-operativo.md`, `README.md`, `src/components/ui/HelpOverlay.tsx`.

- [ ] **Step 1:** entrando in una stanza il fuoco va alla sezione *Collaboratori* (`tabIndex={-1}`), uscendone al pulsante *Unisciti*: mai al pulsante *Pronto*, perché un secondo Invio dichiarerebbe pronti per sbaglio.
- [ ] **Step 2:** manuale, nuova sezione «Collaboratori»: ospitare, entrare, pronto, che cosa è in comune e che cosa no, fuori combattimento, uscite, paga. Guida `H` e README: una voce ciascuno. Il README dice che il server online non c'è ancora.
- [ ] **Step 3:** `npm run typecheck`, `npm run build`. Commit «Collaboratori: tastiera e manuale».

### Task 4: Le prove rimaste

Prima di aprire finestre si chiede all'utente. Serve anche che imposti Windows su «Bilanciato»: l'impostazione la cambia solo lui.

- [ ] **Step 1: Due copie vere.** Scontro con 150 ms di rete a scatti; un deposito usato da entrambi; espulsione, camera sul compagno e cambio di compagno con due compagni finti; rapporto uguale sulle due copie; `T` di chi ospita.
- [ ] **Step 2: Da soli.** Incursione dall'inizio alla fine; rientro con un solo `T`.
- [ ] **Step 3: Chiusura dell'app.** Durante la fase 3 un processo di prova è rimasto aperto dopo la chiusura della finestra. Aprire e chiudere l'app dieci volte, con e senza missione in corso, e contare i processi rimasti. Se succede ancora si cerca la causa; se succede anche su `main`, si segnala a parte.
- [ ] **Step 4: Fluidità in «Bilanciato»**, 20 secondi ciascuna: da soli al poligono, da soli in Scontro, 3 compagni con 6 ostili. Obiettivo 60 fps. Se l'ultima non ci arriva, `MAX_ENEMIES` scende a 5, poi a 4; sotto ci si ferma e si portano i numeri all'utente.
- [ ] **Step 5:** revisione finale del ramo intero rispetto a `main`, correzioni, `CHANGELOG.md`. Commit «Collaboratori: chiusura della fase 4».

## Cosa resta alla fase 5

Server online con l'account Cloudflare dell'utente, indirizzo pubblico nell'app, una missione vera fra due case, numero di versione e pubblicazione.
