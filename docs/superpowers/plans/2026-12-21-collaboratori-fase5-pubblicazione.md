# Collaboratori, fase 5: server online e pubblicazione — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Due persone, ognuna a casa propria, fanno una missione insieme con l'app pubblicata.

**Architecture:** Il server di `server/` va su Cloudflare Workers, piano gratuito, all'indirizzo `workers.dev` dell'account dell'utente. L'app compilata lo usa come indirizzo predefinito; in sviluppo resta `localhost`. La versione esce con il flusso di pubblicazione che c'è già.

**Tech Stack:** Cloudflare Workers e Durable Objects, `wrangler` 4, il flusso `.github/workflows/release.yml`.

**Spec:** `docs/superpowers/specs/2026-12-21-modalita-collaboratore-design.md`

## Global Constraints

- Tutti i vincoli dei piani precedenti.
- **Quattro cose le fa solo l'utente:** aprire l'account Cloudflare, scegliere il nome pubblico, fare l'accesso con `wrangler login`, la prova fra due case.
- **Cinque cose si fanno solo dopo un «sì» esplicito, chiesto ogni volta:** pubblicare il server, inviare rami a GitHub, unire a `main`, inviare l'etichetta di versione, cancellare qualcosa online.
- Nessuna chiave o password nel repository, nei messaggi o nei file di configurazione.
- Piano gratuito, senza metodo di pagamento: se il limite finisce il servizio si ferma fino a mezzanotte UTC, non arriva nessun conto.

## Cosa sappiamo di Cloudflare

Letto nella documentazione il 2026-12-21:

- Piano gratuito: 100.000 richieste al giorno, azzerate a mezzanotte UTC; oltre, errore 1027.
- L'indirizzo è `<server>.<nome dell'account>.workers.dev`. Non serve un dominio.
- Il limite di frequenza vale per ogni sede di Cloudflare, non in tutto il mondo, ed è approssimato.

**Da verificare alla pubblicazione**, perché la documentazione non lo dice:

- se il limite di frequenza c'è anche sul piano gratuito. Se la pubblicazione lo rifiuta, si sposta il conteggio in un Durable Object;
- quanto tempo di calcolo ha un messaggio sul piano gratuito: due pagine si contraddicono (10 ms o 30 secondi). Il pacchetto più grande va provato davvero;
- se per registrarsi serve una carta. Se la chiede, ci si ferma e lo si dice all'utente.

## Review Focus

1. Il nome dell'account è visibile a tutti dentro l'app: se è un nome vero, resta pubblico → Task 2, si sceglie prima un nome neutro.
2. Il server è fermo o ha finito il limite: messaggio chiaro, e da soli tutto funziona → Task 1 e 3.
3. Rete aziendale o scolastica che blocca i WebSocket: stesso messaggio, nessuna attesa infinita → Task 1 (scade in 8 secondi, già fatto) e Task 3.
4. Uno ha la versione nuova e l'altro no: «Versioni diverse», non una battaglia sbagliata → Task 4.
5. Pubblicare di nuovo il server mentre qualcuno combatte: le stanze si chiudono → Task 2, si scrive nei documenti di farlo quando non c'è nessuno.

---

### Task 1: Preparare server e app

**Files:** Modify `server/wrangler.jsonc`, `server/src/worker.ts`, `src/store/useRoomStore.ts`, `tests/collaboratori.test.ts`, `docs/sviluppo.md`.

- [ ] **Step 1:** due limiti d'ingresso distinti: `HOST_LIMIT` 5 al minuto per aprire stanze, `ENTRY_LIMIT` 20 al minuto per entrare. Ogni stanza aperta consuma la quota di tutti.
- [ ] **Step 2:** in `wrangler.jsonc`, `workers_dev: true`, `preview_urls: false`, `observability.enabled: false`: niente registri con gli indirizzi di chi si collega.
- [ ] **Step 3:** test che falliscono, poi `relayUrl(dev: boolean, override?: string): string` in `useRoomStore.ts`: l'indirizzo imposto vince; in sviluppo `ws://localhost:8787`; nell'app compilata l'indirizzo pubblico `PUBLIC_RELAY`. Finché `PUBLIC_RELAY` è vuoto, *Ospita* e *Unisciti* sono spenti con la nota «Il server dei collaboratori non è ancora online».
- [ ] **Step 4:** `npx wrangler deploy --dry-run` dentro `server/` riesce. Prove e typecheck verdi. Commit «Collaboratori: server pronto per la pubblicazione».

### Task 2: Mettere online il server

- [ ] **Step 1 (utente):** apre un account gratuito su `dash.cloudflare.com`, senza inserire carte. In *Workers & Pages* sceglie il sottodominio: **un nome neutro**, per esempio `mech-simulator`, perché sarà visibile a tutti nell'app.
- [ ] **Step 2 (utente):** nel proprio terminale:

```powershell
npx --prefix server wrangler login
```

- [ ] **Step 3:** `wrangler whoami` conferma l'accesso. Si dice all'utente nome del server, account e indirizzo, e **si chiede il sì**. Poi `npm --prefix server run deploy` (script nuovo: `wrangler deploy`).
- [ ] **Step 4:** contro l'indirizzo pubblico si ripetono le prove del server delle fasi 1 e 4: quattro posti e il quinto rifiutato, codice inventato, versione diversa, muto, ospite che esce, raffica di ingressi, pacchetto da 60 KB. Si misura andata e ritorno di un messaggio: sotto 150 ms.
- [ ] **Step 5:** l'indirizzo va in `PUBLIC_RELAY`. In `docs/sviluppo.md`: come ripubblicare, farlo quando non c'è nessuno collegato, come guardare gli errori (`wrangler tail`), come spegnere tutto (`wrangler delete`). Commit «Collaboratori: server online».

### Task 3: L'app compilata contro il server vero

Prima di aprire finestre si chiede all'utente.

- [ ] **Step 1:** due copie compilate, collegate al server pubblico: stanza, Scontro completo, rapporto. Poi con la rete del server bloccata: messaggio chiaro entro 8 secondi e missione da soli.
- [ ] **Step 2:** quota consumata da quella missione, letta dall'utente nel pannello di Cloudflare o con il suo permesso, confrontata con la stima del progetto (circa 10.800 richieste l'ora a stanza piena). Se è più del doppio si cerca il perché prima di pubblicare.
- [ ] **Step 3:** misura degli fps in «Bilanciato», se l'utente l'ha impostato, rimasta dalla fase 4.

### Task 4: Versione 1.10.0

- [ ] **Step 1:** `version` 1.10.0 in `package.json` e nel lock, `CHANGELOG.md` con la data, README e manuale senza le note «il server pubblico non c'è ancora». Commit «Mech Simulator 1.10.0: collaboratori».
- [ ] **Step 2:** `npm run build`, tutte le prove, `npm run dist`; si apre `release/win-unpacked` e si entra in una stanza dal server pubblico.
- [ ] **Step 3: Prova fra due case (utente).** **Si chiede il sì** per dare a un amico `Mech-Simulator-Portable.exe` 1.10.0 prima della pubblicazione: lo consegna l'utente. Una missione intera; si annotano scatti, ritardi, messaggi strani. Quello che emerge si corregge qui.
- [ ] **Step 4: Unire a `main`. Si chiede il sì.** Se nel frattempo `main` è cambiato si unisce prima `main` nel ramo e si rifanno le prove.
- [ ] **Step 5: Pubblicare. Si chiede il sì**, ricordando che la versione arriva da sola a tutti quelli che hanno l'app installata. Poi `git push origin main`, etichetta `v1.10.0` e il suo invio. Si segue il flusso su GitHub finché la Release ha tutti i pacchetti, `latest.yml` compreso.
- [ ] **Step 6:** si scarica l'installer dalla Release e se ne confronta l'impronta con `SHA256SUMS.txt`.

## Se qualcosa va storto

- **Il server dà problemi:** `wrangler rollback` torna alla versione di prima. L'app da soli non ne risente.
- **La versione 1.10.0 ha un difetto grave:** si pubblica una 1.10.1. Le versioni già installate non tornano indietro da sole.
- **Troppe persone per il piano gratuito:** si decide con l'utente fra il piano da 5 $ al mese e un limite di stanze contemporanee.

## Chiusura del progetto

Con la fase 5 si confrontano gli obiettivi del progetto uno per uno e si elencano all'utente quelli non raggiunti, fps compresi.
