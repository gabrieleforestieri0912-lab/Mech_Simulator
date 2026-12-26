# Servizio licenze di Mech Simulator

Un piccolo Worker di Cloudflare che consegna da solo la chiave di licenza a chi paga con un **Payment Link di Stripe**. Nessun dato di pagamento passa da qui: li gestisce Stripe. Il Worker legge soltanto l'identificativo dell'acquisto, il suo stato e l'email del cliente, e firma la chiave.

Come funziona:

1. Il cliente paga sul Payment Link. Stripe lo reindirizza a `https://<il-tuo-worker>/ritira?session_id=cs_...`.
2. `GET /ritira` chiede a Stripe se quella sessione è pagata. Solo se lo è, mostra la chiave in una pagina con le istruzioni. La chiave è sempre la stessa per la stessa sessione (la firma Ed25519 è deterministica): la pagina si può ricaricare quante volte si vuole.
3. `POST /stripe-webhook` (facoltativo ma consigliato) riceve `checkout.session.completed` da Stripe e, se hai configurato Resend, manda al cliente una copia della chiave per email. Senza Resend risponde soltanto 200.
4. `GET /` è una pagina fissa senza dati.
5. `POST /richiesta` manda al titolare le richieste di licenza scritte nel programma (vedi «Richieste di licenza dal programma»).

Il programma non dipende dal Worker: l'attivazione della chiave è offline. Se il Worker è fermo, nessuno viene bloccato (vedi «Se il Worker non risponde»).

## Prima di cominciare

- Un account Cloudflare (il piano gratuito basta) e uno Stripe.
- Node.js, per usare `wrangler`.
- La coppia di chiavi di licenza già creata con `node tools/licenze/emetti.mjs --genera`: la privata è in `.licenze-segrete/privata.pem`, la pubblica è già dentro il programma.

## Attenzione: la chiave di firma va su Cloudflare

Perché il Worker possa firmare le chiavi, il contenuto di `.licenze-segrete/privata.pem` deve essere salvato come segreto del Worker. Questo significa che:

- **chiunque abbia accesso ai segreti di quel Worker (o all'account Cloudflare) può emettere licenze valide**;
- quella chiave non si può cambiare senza far fallire tutte le chiavi già vendute: se trapela, le chiavi esistenti restano valide per chiunque e l'unico rimedio è una nuova coppia di chiavi con un nuovo programma.

Perciò:

- usa un **account Cloudflare dedicato** a questo servizio (o almeno protetto), con **autenticazione a due fattori** attiva;
- non dare accesso all'account a nessuno che non debba averlo;
- **la copia offline di `.licenze-segrete/privata.pem` resta la copia principale**: conservane un backup su una chiavetta o in un gestore di password, e non metterla mai nel repository né in una chat. Il Worker ne ha solo una copia da cui firmare;
- nessun comando qui sotto stampa la chiave, ma controlla di non incollarla mai in un terminale condiviso.

## 1. Installare

```powershell
cd licenze-server
npm install
npx wrangler login
```

## 2. Creare il Payment Link in Stripe

Fai prima tutto in **modalità di prova** (interruttore «Modalità test» nel pannello Stripe): i collegamenti e le chiavi di prova non toccano soldi veri.

1. Stripe, **Catalogo prodotti**: crea il prodotto «Mech Simulator» con il suo prezzo (pagamento unico).
2. **Payment Link**, «Nuovo»: scegli il prodotto.
3. **Imposte**: l'IVA la gestisci tu. Se vuoi che Stripe la calcoli, attiva Stripe Tax e indica se il prezzo è comprensivo di imposte; altrimenti lascia le imposte disattivate e tienine conto nel prezzo. Per le fatture o la raccolta dell'indirizzo di fatturazione usa le opzioni del link.
4. Lascia attivo il campo email del cliente (Stripe lo chiede comunque): finisce nella chiave e serve per la copia via email.
5. Scheda **Dopo il pagamento**, «Non mostrare la pagina di conferma» / **Reindirizza i clienti al tuo sito web**: inserisci
   `https://<il-tuo-worker>/ritira?session_id={CHECKOUT_SESSION_ID}`
   (scrivi `{CHECKOUT_SESSION_ID}` proprio così, con le parentesi graffe: Stripe lo sostituisce con l'identificativo dell'acquisto). L'indirizzo del Worker lo conosci dopo il passo 5: puoi creare il link subito e correggere questo indirizzo dopo.
6. Crea il link. Copia l'indirizzo pubblico (`https://buy.stripe.com/...`): è la pagina di acquisto da mettere in `PAGINA_ACQUISTO` nel programma.
7. Facoltativo ma consigliato: copia l'identificativo del link (`plink_...`, lo vedi nei dettagli del link o nell'indirizzo del pannello). Con `STRIPE_PAYMENT_LINK_ID` solo gli acquisti fatti da quel link ricevono la chiave.

## 3. Creare una chiave Stripe in sola lettura

Non usare la chiave segreta completa.

1. Stripe, **Sviluppatori, Chiavi API, Crea chiave con restrizioni** (restricted key). Nome: «licenze».
2. Permessi: **Checkout Sessions: Lettura**. Tutto il resto «Nessuno».
3. Copia la chiave (`rk_test_...` in prova, `rk_live_...` in produzione). Ti serve al passo 5.

## 4. Il webhook (copia della chiave per email)

Se non vuoi mandare email, salta questo passo e il passo con Resend: la pagina `/ritira` basta.

1. Stripe, **Sviluppatori, Webhook, Aggiungi endpoint**.
2. Indirizzo: `https://<il-tuo-worker>/stripe-webhook`.
3. Evento da ascoltare: `checkout.session.completed` (se accetti anche pagamenti che si completano più tardi, come l'addebito SEPA, aggiungi `checkout.session.async_payment_succeeded`).
4. Copia il **segreto di firma** (`whsec_...`).
5. Per le email serve un account [Resend](https://resend.com) con un dominio verificato e una chiave API (`re_...`) con permesso di invio.

## 5. Configurare e pubblicare il Worker

Apri `wrangler.jsonc` e compila i valori non segreti in `vars`:

| Valore | Cosa metterci |
| --- | --- |
| `PAGINA_DOWNLOAD` | indirizzo `https://` da cui scaricare il simulatore (se vuoto, la pagina non mostra il pulsante) |
| `EMAIL_ASSISTENZA` | l'indirizzo a cui scrive chi ha problemi con la chiave |
| `STRIPE_PAYMENT_LINK_ID` | `plink_...` del Payment Link (facoltativo) |
| `EMAIL_MITTENTE` | per le email, per esempio `Mech Simulator <licenze@tuodominio.it>` (dominio verificato su Resend) |

Poi imposta i segreti, uno alla volta (il comando chiede di incollare il valore; nulla resta nella cronologia del terminale):

```powershell
npx wrangler secret put STRIPE_SECRET_KEY        # la chiave con restrizioni rk_test_... del passo 3
npx wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_... del passo 4
npx wrangler secret put RESEND_API_KEY           # re_... (solo se vuoi le email)
```

La chiave di firma si passa da file, senza stamparla:

```powershell
Get-Content -Raw ..\.licenze-segrete\privata.pem | npx wrangler secret put LICENZA_CHIAVE_PRIVATA
```

Rileggi l'avviso sopra: da questo momento la chiave di firma è anche su Cloudflare.

Pubblica:

```powershell
npx wrangler deploy
```

Il comando stampa l'indirizzo del Worker (`https://mech-simulator-licenze.<tuo-account>.workers.dev`). Mettilo nell'indirizzo di reindirizzamento del Payment Link (passo 2) e in quello del webhook (passo 4).

## 6. Provare in modalità di prova, prima di vendere

1. Con Stripe in **modalità test** e le chiavi `rk_test_...` / `whsec_...` di prova, apri il Payment Link di prova.
2. Paga con la carta `4242 4242 4242 4242`, una scadenza futura qualsiasi, CVC e CAP qualsiasi.
3. Stripe ti porta sulla pagina `/ritira`: devi vedere la chiave. Incollala in Mech Simulator (Opzioni, Licenza, Attiva) e controlla che si attivi.
4. Ricarica la pagina: deve mostrare la stessa chiave.
5. Se hai attivato le email, controlla che arrivi la copia; nel pannello Stripe, Webhook, l'endpoint deve mostrare consegne riuscite (200).
6. Prova anche un pagamento rifiutato (carta `4000 0000 0000 0002`) e l'apertura di `/ritira?session_id=cs_test_finto`: non devono mai mostrare una chiave.
7. Quando tutto funziona, ripeti la configurazione in **modalità reale**: Payment Link reale, chiave `rk_live_...`, webhook reale con il suo `whsec_...` (sono due insiemi separati: rilancia i `wrangler secret put` con i valori reali) e il nuovo `plink_...` in `STRIPE_PAYMENT_LINK_ID`. Poi `npx wrangler deploy`.

## Richieste di licenza dal programma

`POST /richiesta` riceve il modulo «Richiedi la licenza» del programma e lo manda per email a `EMAIL_RICHIESTE` (`src/lib/richiesta.ts`), con «Rispondi» diretto a chi l'ha scritto. Non emette chiavi e non serve Stripe. Al massimo cinque richieste al minuto per indirizzo.

1. Crea un account gratuito su Resend **con lo stesso indirizzo di `EMAIL_RICHIESTE`**: senza un dominio verificato Resend spedisce solo a quello, ed è ciò che serve qui. Lascia `EMAIL_MITTENTE` vuoto.
2. `npx wrangler secret put RESEND_API_KEY` e `npx wrangler deploy`.
3. Scrivi `https://<il-tuo-worker>/richiesta` in `SERVER_RICHIESTE` (`src/lib/richiesta.ts`) e ricostruisci il programma.

Per le sole richieste la chiave di firma e quelle di Stripe **non vanno caricate** su Cloudflare.

## Emettere, rilasciare di nuovo o annullare una chiave a mano

Il Worker e lo strumento `tools/licenze/emetti.mjs` usano la stessa chiave di firma e lo stesso formato, quindi producono chiavi equivalenti.

- **Rimandare la chiave a un cliente che l'ha persa**: apri `https://<worker>/ritira?session_id=<id della sessione>` (l'identificativo `cs_...` lo trovi nel pagamento, in Stripe) e mandagli la chiave che mostra. È sempre la stessa chiave dell'acquisto.
- **Rilasciare una chiave a mano** (regalo, assistenza, Worker fuori uso): `node tools/licenze/emetti.mjs --id regalo-nome --email nome@esempio.it`. Scegli un `--id` che si riconosca; per un acquisto Stripe usa come `--id` l'identificativo `cs_...`. Lo strumento mette la data di adesso, quindi il testo della chiave sarà diverso da quello della pagina `/ritira`, ma vale ugualmente.
- **Rimborso**: rimborsa il pagamento da Stripe. La chiave già consegnata resta tecnicamente valida, perché l'attivazione è offline e il programma non ha un elenco di chiavi annullate. Finché il controllo online resta spento (`CONTROLLO_ONLINE_ATTIVO` in `src/lib/licenza.ts`) una singola chiave già in giro non si può annullare. Dopo un rimborso la pagina `/ritira` di quella sessione continua a mostrare la chiave finché Stripe segna l'acquisto come pagato: se non vuoi che succeda, elimina o disattiva il Payment Link e tieni nota dell'identificativo.

## Se il Worker non risponde

- Chi ha già una chiave non è toccato: l'attivazione e l'uso sono offline.
- Chi ha appena pagato vede, al posto della chiave, la pagina «Riprova fra un momento» (503): può ricaricare la pagina più tardi, la chiave arriva comunque, perché dipende solo dall'identificativo dell'acquisto. Se hai attivato le email, Stripe riprova il webhook per qualche giorno e la copia arriva appena il Worker torna a funzionare.
- Se il guasto dura, apri il pannello Cloudflare (Workers, `mech-simulator-licenze`, registri e stato) e rilancia `npx wrangler deploy`; controlla che i segreti ci siano ancora (`npx wrangler secret list`).
- Nel frattempo puoi consegnare le chiavi a mano con `tools/licenze/emetti.mjs` (vedi sopra), usando come `--id` l'identificativo dell'acquisto.

## Privacy e registri

I registri del Worker sono disattivati (`observability` in `wrangler.jsonc`). Il codice scrive nei log solo identificativi degli eventi di Stripe ed esiti («chiave consegnata», «email inviata»), mai chiavi né indirizzi email.

## Sviluppo

```powershell
npm run typecheck      # controllo dei tipi del Worker
npm run dev            # prova in locale su http://localhost:8788 (servono i segreti in un file .dev.vars, ignorato da git)
```

I test (chiave compatibile con quella del programma, firma del webhook, `/ritira` con Stripe finto) sono in `tests/chiaviServer.test.ts` e girano con `npm test` dalla radice del progetto.
