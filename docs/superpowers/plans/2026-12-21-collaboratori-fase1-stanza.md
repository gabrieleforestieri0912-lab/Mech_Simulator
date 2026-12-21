# Collaboratori, fase 1: la stanza — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fino a 4 piloti entrano nella stessa stanza con un codice, si dichiarano pronti e partono insieme, con un server che gira in locale.

**Architecture:** `server/` è un Worker Cloudflare con un Durable Object per stanza; la sua logica sta in un modulo puro, provabile con Node. L'app parla con il server attraverso `useRoomStore`, che non conosce la missione; `src/net/squad.ts` collega la stanza a hangar, azienda e campo. Il formato dei messaggi sta in un file solo, usato da entrambe le parti.

**Tech Stack:** TypeScript, React 18, Zustand, `WebSocket` del browser; `wrangler` 4 solo dentro `server/`.

**Spec:** `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`

## Perché solo la fase 1

Il progetto chiede che ogni fase si provi prima della successiva, e la fase 2 dipende dagli fps misurati. Le fasi 2–5 avranno ciascuna il proprio piano, scritto quando la precedente funziona. Finita la fase 1 si parte insieme, ma **in campo non ci si vede ancora**: non va pubblicata agli utenti.

## Global Constraints

- È un simulatore: mai «gioco», «giocare», «giocatore» in testi, commenti e documenti. Si dice «pilota».
- Testi e commenti in italiano, nello stile dei file vicini.
- Nessuna dipendenza nuova nel `package.json` dell'app.
- Massimo 4 piloti. Codice di 6 caratteri, alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, generato con `crypto.getRandomValues`.
- Nome pilota: massimo 20 caratteri. Mai nome, email o altri dati nell'indirizzo di connessione: solo codice e versione.
- Pacchetti oltre 64 KB o più di 40 messaggi al secondo: il server chiude quel collegamento.
- Nessun messaggio per 10 secondi: il pilota è uscito.
- Da soli non si apre nessuna connessione.
- Nessuna pubblicazione online in questa fase.
- Commit: messaggio in italiano, con la riga `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, sul ramo `collaboratori`.

## Review Focus

1. Codice scritto minuscolo, con spazi o trattino (`k7m 4qx`): deve entrare lo stesso → Task 1.
2. Il server non risponde o si spegne: messaggio chiaro, e il collaudo da solo funziona → Task 3.
3. Cambio di mech dopo il «pronto», o mech finito in officina: il pronto cade → Task 4.
4. Uno esce mentre gli altri sono pronti, e resta solo chi ospita: *Avvia* si spegne → Task 2.
5. *Esci* e subito *Ospita*: gli eventi tardivi del vecchio collegamento non toccano la stanza nuova → Task 3.

## File

| File | Compito |
|---|---|
| `src/net/protocol.ts` | formato, limiti, codici d'errore, controllo dei messaggi. Nessun import `@/`: lo usa anche il server |
| `server/src/room.ts` | regole della stanza, pure |
| `server/src/worker.ts` | indirizzi, socket, Durable Object |
| `server/package.json`, `wrangler.jsonc`, `tsconfig.json` | progetto del server |
| `src/store/useRoomStore.ts` | collegamento e stato della stanza |
| `src/net/squad.ts` | lega la stanza a hangar, azienda, campo |
| `src/components/ui/SquadPanel.tsx` | riquadro *Collaboratori* |
| `tests/collaboratori.test.ts` | prove |

---

### Task 1: Formato dei messaggi

**Files:** Create `src/net/protocol.ts`, `tests/collaboratori.test.ts`; Modify `package.json` (script `test`: aggiungere il nuovo file a esbuild e la sua esecuzione in coda).

**Interfaces — Produces:**

```ts
export const MAX_PILOTS = 4
export const MAX_PACKET = 65536
export const MAX_RATE = 40
export const SILENCE_MS = 10000
export const PING_MS = 3000
export const NAME_LIMIT = 20
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CLOSE = { missing: 4404, full: 4403, started: 4409, version: 4426, hostLeft: 4410, abuse: 4429, silent: 4408 } as const
export interface Setup { mode: 'range' | 'skirmish' | 'waves' | 'raid'; map: 'district' | 'industrial'; difficulty: 'easy' | 'normal' | 'hard' }
export interface Profile { name: string; callsign: string; ready: boolean; busy: boolean } // busy: mech in officina
export interface RoomPilot extends Profile { seat: number; host: boolean }
export type ClientMessage = { t: 'profile'; profile: Profile } | { t: 'setup'; setup: Setup } | { t: 'start' } | { t: 'end' } | { t: 'ping' }
export interface RoomSnapshot { t: 'room'; code: string; you: number; pilots: RoomPilot[]; setup: Setup | null; started: boolean }
export function normalizeCode(text: string): string | null
export function showCode(code: string): string
export function parseClient(text: string): ClientMessage | null
export function parseServer(text: string): RoomSnapshot | null
```

- [ ] **Step 1: Test che falliscono**, con la funzione `test` usata in `combattimento.test.ts`:

```ts
test('il codice si legge comunque lo si scriva', () => {
  assert.equal(normalizeCode(' k7m-4qx '), 'K7M4QX')
  assert.equal(normalizeCode('k7m 4qx'), 'K7M4QX')
  assert.equal(normalizeCode('K7M4Q'), null)
  assert.equal(normalizeCode('K7M4Q0'), null, 'lo zero non è nell’alfabeto')
  assert.equal(showCode('K7M4QX'), 'K7M-4QX')
})
test('i messaggi non validi si scartano', () => {
  assert.equal(parseClient('{'), null)
  assert.equal(parseClient('null'), null)
  assert.equal(parseClient('{"t":"altro"}'), null)
  assert.equal(parseClient('{"t":"setup","setup":{"mode":"x","map":"district","difficulty":"easy"}}'), null)
  const long = parseClient(JSON.stringify({ t: 'profile', profile: { name: ` ${'a'.repeat(50)}`, callsign: 'WRAITH', ready: true, busy: false } }))
  assert.equal(long?.t === 'profile' && long.profile.name, 'a'.repeat(20))
  const blank = parseClient(JSON.stringify({ t: 'profile', profile: { name: '  ', callsign: 'WRAITH', ready: true, busy: false } }))
  assert.equal(blank?.t === 'profile' && blank.profile.name, 'Pilota')
  assert.equal(parseServer('{"t":"room","code":"K7M4QX","you":1,"pilots":"x","setup":null,"started":false}'), null)
})
```

- [ ] **Step 2:** `npm test` → fallisce perché `@/net/protocol` non esiste.
- [ ] **Step 3: Implementare** le firme sopra. I due `parse` ricostruiscono l'oggetto campo per campo: i campi sconosciuti non passano. I nomi perdono spazi esterni e caratteri di controllo; anche `callsign` si taglia a 20. Un profilo con `busy: true` ha sempre `ready: false`.
- [ ] **Step 4:** `npm test` → tutto `ok`. `npm run typecheck` → nessun errore.
- [ ] **Step 5:** Commit «Collaboratori: formato dei messaggi della stanza».

### Task 2: Server della stanza

**Files:** Create `server/package.json`, `server/wrangler.jsonc`, `server/tsconfig.json`, `server/src/room.ts`, `server/src/worker.ts`; Modify `.gitignore` (`.wrangler`), `package.json` (script `relay`: `npm --prefix server run dev`), `tests/collaboratori.test.ts`.

**Interfaces — Consumes:** `src/net/protocol.ts`, con percorso relativo. **Produces:**

```ts
// room.ts
export interface Seat { seat: number; host: boolean; version: string; profile: Profile }
export interface RoomState { code: string; seats: Seat[]; setup: Setup | null; started: boolean }
export function admit(room: RoomState, host: boolean, version: string): { seat: Seat } | { close: number }
export function apply(room: RoomState, seat: number, message: ClientMessage): boolean // true: va rispedito lo stato
export function dismiss(room: RoomState, seat: number): 'closed' | 'open' // 'closed' se è uscito chi ospita
export function snapshot(room: RoomState, you: number): RoomSnapshot
export function overRate(stamps: number[], now: number): boolean // aggiunge `now`, tiene l'ultimo secondo
```

Indirizzi: `GET /host?v=<versione>` crea la stanza; `GET /join/<codice>?v=<versione>` entra. Entrambi solo WebSocket; il resto risponde 404.

- [ ] **Step 1: Test che falliscono** in `tests/collaboratori.test.ts`, import da `../server/src/room`:

```ts
const fresh = (): RoomState => ({ code: 'K7M4QX', seats: [], setup: null, started: false })
const ready = (name: string): ClientMessage => ({ t: 'profile', profile: { name, callsign: 'WRAITH', ready: true, busy: false } })

test('la stanza assegna i posti e rifiuta chi non può entrare', () => {
  const room = fresh()
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.missing })
  admit(room, true, '1')
  assert.deepEqual(admit(room, false, '2'), { close: CLOSE.version })
  for (let k = 0; k < 3; k += 1) assert.ok('seat' in admit(room, false, '1'))
  assert.deepEqual(room.seats.map((seat) => seat.seat), [1, 2, 3, 4])
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.full })
  assert.equal(dismiss(room, 2), 'open')
  const back = admit(room, false, '1')
  assert.equal('seat' in back && back.seat.seat, 2, 'il posto libero si riusa')
  assert.equal(dismiss(room, 1), 'closed')
})
test('si parte solo in due o più, tutti pronti, e solo se lo dice chi ospita', () => {
  const room = fresh()
  admit(room, true, '1')
  apply(room, 1, ready('Vega'))
  apply(room, 1, { t: 'setup', setup: { mode: 'range', map: 'district', difficulty: 'easy' } })
  assert.equal(apply(room, 1, { t: 'start' }), false, 'da soli no')
  admit(room, false, '1')
  assert.equal(apply(room, 1, { t: 'start' }), false, 'il secondo non è pronto')
  apply(room, 2, ready('Falco'))
  assert.equal(apply(room, 2, { t: 'start' }), false, 'non ospita')
  assert.equal(apply(room, 2, { t: 'setup', setup: { mode: 'raid', map: 'district', difficulty: 'hard' } }), false)
  assert.equal(room.setup?.mode, 'range')
  assert.equal(apply(room, 1, { t: 'start' }), true)
  assert.deepEqual(admit(room, false, '1'), { close: CLOSE.started })
  assert.equal(apply(room, 1, { t: 'end' }), true)
  assert.equal(room.started, false)
  assert.ok(room.seats.every((seat) => !seat.profile.ready), 'al rientro ci si dichiara di nuovo pronti')
})
test('il limite di messaggi scatta al quarantunesimo nello stesso secondo', () => {
  const stamps: number[] = []
  for (let k = 0; k < 40; k += 1) assert.equal(overRate(stamps, 1000), false)
  assert.equal(overRate(stamps, 1000), true)
  assert.equal(overRate(stamps, 2001), false)
})
```

- [ ] **Step 2:** `npm test` → fallisce: manca `room.ts`.
- [ ] **Step 3: Implementare `room.ts`.** `ping` restituisce `false`. `setup` è vietato a missione partita.
- [ ] **Step 4:** `npm test` → tutto `ok`.
- [ ] **Step 5: Implementare `worker.ts`.**
  - Un Durable Object `Room` (classe SQLite, obbligatoria sul piano gratuito), scelto con `idFromName(codice)`.
  - `/host` genera il codice; se quella stanza ha già qualcuno ne genera un altro, al massimo 5 volte.
  - Un rifiuto accetta il socket e lo chiude subito con il codice di `CLOSE`: il browser non legge gli errori HTTP.
  - Lo stato vive in memoria, con `accept()` normale. Commento nel codice: `shortcut: niente ibernazione, i ping ogni 3 s la impedirebbero comunque`.
  - A ogni messaggio ricevuto si chiudono con `silent` i posti muti da più di `SILENCE_MS`.
  - Oltre `MAX_PACKET` o `overRate`: chiusura `abuse`. Un messaggio che `parseClient` scarta si ignora.
  - Uscito chi ospita: tutti chiusi con `hostLeft`.
  - Limite di 20 ingressi al minuto per indirizzo su `/join` e `/host`, con il rate limiting di Workers dichiarato in `wrangler.jsonc`.
  - `server/package.json`: `dev` = `wrangler dev --port 8787`, `typecheck` = `tsc --noEmit`; dipendenze di sviluppo `wrangler`, `@cloudflare/workers-types`, `typescript` 5.6.3, versioni esatte.
- [ ] **Step 6: Verifica vera.** `npm --prefix server install`, `npm --prefix server run typecheck`, poi `npm run relay` in sottofondo. Con uno script Node temporaneo, fuori dal repository: un ospite e 3 compagni ricevono `room` con 4 piloti; il quinto si chiude con 4403; un codice inventato con 4404; un pacchetto da 70 KB con 4429; chiuso l'ospite, gli altri ricevono 4410; un compagno che smette di mandare ping sparisce entro 14 secondi.
- [ ] **Step 7:** Commit «Collaboratori: server della stanza».

### Task 3: Collegamento dell'app

**Files:** Create `src/store/useRoomStore.ts`; Modify `src/store/useSettingsStore.ts` (`pilotName: string`, `setPilotName(name)`, salvati in `partialize` e ripresi in `merge` con `''` se mancano), `tests/collaboratori.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:**

```ts
interface RoomStore {
  status: 'off' | 'connecting' | 'open'
  room: RoomSnapshot | null
  error: string | null
  open: (target: { code: string } | 'host', version: string, profile: Profile) => void
  send: (message: ClientMessage) => void
  leave: () => void
}
export const useRoomStore
export const RELAY_URL: string // import.meta.env?.VITE_RELAY_URL ?? 'ws://localhost:8787'
export function closeReason(code: number): string
export function inSquad(): boolean // room !== null
export function isHost(room: RoomSnapshot): boolean
```

- [ ] **Step 1: Test che falliscono**, con un `FakeSocket` messo in `globalThis.WebSocket` che registra gli invii e offre `open()`, `receive(text)`, `drop(code)`:
  - `'aperto il collegamento parte il profilo e arriva la stanza'`: dopo `open()` il primo invio è `{ t: 'profile', … }`; dopo `receive` di uno snapshot valido `status === 'open'` e `room.code === 'K7M4QX'`.
  - `'la caduta della linea si spiega e libera la stanza'`: `drop(1006)` → `status 'off'`, `room null`, `error === closeReason(1006)`.
  - `'il vecchio collegamento non tocca la stanza nuova'`: `open`, `leave`, `open`; poi `receive` e `drop(4410)` sul **primo** socket → `status` resta `'connecting'`, `error null`.
  - `'uscire di propria volontà non è un errore'`: `leave()` → `error null`.
- [ ] **Step 2:** `npm test` → fallisce.
- [ ] **Step 3: Implementare.** Ping ogni `PING_MS`, fermato alla chiusura. Se il collegamento non si apre in 8 secondi si chiude come irraggiungibile. Testi di `closeReason`:

| Codice | Testo |
|---|---|
| 4404 | Nessuna stanza con questo codice |
| 4403 | La stanza è piena: al massimo quattro piloti |
| 4409 | La missione è già partita |
| 4426 | Versioni diverse: aggiornate tutti Mech Simulator |
| 4410 | Chi ospitava è uscito: stanza chiusa |
| 4429 | Troppi tentativi: riprova fra un minuto |
| altri | Server dei collaboratori non raggiungibile. Il collaudo da solo funziona come sempre |

- [ ] **Step 4:** `npm test` e `npm run typecheck` → puliti.
- [ ] **Step 5:** Commit «Collaboratori: collegamento alla stanza».

### Task 4: Riquadro e partenza insieme

**Files:** Create `src/net/squad.ts`, `src/components/ui/SquadPanel.tsx`; Modify `electron.vite.config.ts` (renderer) e `.claude/vite.web.config.mjs` (`define.__APP_VERSION__` dal `package.json`), `src/vite-env.d.ts`, `src/App.tsx` (`useSquad()`), `src/components/ui/TestPanel.tsx`, `src/store/useCompanyStore.ts` (`requestMission`), `src/components/3d/HangarScene.tsx` (`held`), `src/components/ui/OptionsPanel.tsx` (titolo), `tests/collaboratori.test.ts`.

**Interfaces — Consumes:** Task 1 e 3. **Produces:**

```ts
// squad.ts
export function ownProfile(ready: boolean): Profile // nome dalle impostazioni, mech della baia attiva, busy da bayBlock
export function canStart(room: RoomSnapshot): boolean // almeno 2 piloti, tutti pronti
export function host(): void
export function join(text: string): string | null // errore se il codice non è valido
export function setReady(ready: boolean): void
export function useSquad(): void // collega gli store finché l'app è aperta
```

- [ ] **Step 1: Test che falliscono:**
  - `canStart`: falso con un pilota pronto, falso con due di cui uno no, vero con due pronti.
  - `requestMission` con stanza aperta e `started: false`: `testMode` resta falso e l'avviso è «In squadra si parte insieme: dichiarati pronto». Con `started: true` parte. Senza stanza parte come oggi.
- [ ] **Step 2:** `npm test` → fallisce.
- [ ] **Step 3: Implementare `squad.ts` e il blocco in `requestMission`** (solo in partenza: il rientro con T resta libero). Il blocco sta lì perché i punti che lo chiamano sono quattro. `useSquad`:
  - chi ospita manda `setup` all'apertura e a ogni cambio di missione, mappa o difficoltà; gli altri applicano quello ricevuto a `useFieldStore`;
  - se cambiano baia attiva, `loadout` o blocco d'officina, si rimanda il profilo con `ready: false`;
  - `started` da falso a vero: `requestMission(activeBay)`, una volta sola;
  - quando il mech di chi ospita torna in hangar si manda `end`.
- [ ] **Step 4: Implementare `SquadPanel`**, in testa a `TestPanel`, come nel disegno del progetto: `seg` *Da solo / Ospita / Unisciti*, campo nome (`field`, `maxLength` 20), campo codice, elenco piloti, *Copia*, *Pronto*, *Avvia missione*, *Esci*. Errori in un elemento `role="status"`. *Copia* usa `navigator.clipboard` e conferma con `notify`. In stanza il pulsante dell'elicottero sparisce, e per chi non ospita missione, mappa e difficoltà sono `disabled`.
- [ ] **Step 5: Niente pausa in squadra.** In `HangarScene`, `held` vale solo se `room` è nullo; il titolo delle opzioni in squadra è «Opzioni, la missione continua».
- [ ] **Step 6:** `npm test`, `npm run typecheck` → puliti.
- [ ] **Step 7: Verifica nell'app.** `npm run relay`, poi due copie dell'app con `--user-data-dir` diversi (il blocco della seconda copia dipende da quella cartella). Controllare: ingresso con codice minuscolo; elenco uguale; missione bloccata per il compagno; cambio di mech che toglie il pronto; *Avvia* spento quando il compagno esce; partenza insieme; opzioni aperte senza pausa; server spento con messaggio chiaro e collaudo da solo funzionante. Una schermata del riquadro per l'utente.
- [ ] **Step 8:** Commit «Collaboratori: riquadro della stanza e partenza insieme».

### Task 5: Documenti

**Files:** Modify `docs/architettura.md` (stanza, chi importa cosa, server), `docs/sviluppo.md` (`npm run relay`, `VITE_RELAY_URL`, due copie dell'app), `CHANGELOG.md` (sezione «Non pubblicato», dicendo che in campo i compagni non si vedono ancora).

- [ ] **Step 1:** Scrivere le tre parti. Il manuale operativo si aggiorna alla fase 4, quando la modalità è utilizzabile.
- [ ] **Step 2:** `npm run build` → riesce.
- [ ] **Step 3:** Commit «Documenti: stanza dei collaboratori».

## Fasi successive

| Fase | Il piano si scrive quando | Cosa deve già funzionare |
|---|---|---|
| 2. Compagni in campo | la stanza regge | partenza insieme, posto assegnato |
| 3. Battaglia comune | gli fps con 4 piloti sono misurati | posizioni e colpi condivisi |
| 4. Chiusura | ostili ed edifici coincidono | danni decisi da chi ospita |
| 5. Pubblicazione | una missione intera riesce in locale | account Cloudflare dell'utente |
