# Monetizzazione e completamento di Mech Simulator

Approvato dal proprietario il 2026-12-21, nella forma proposta in conversazione. Le parti scritte come «scelta mia» non sono state discusse.

## Perché

Il proprietario vuole che Mech Simulator renda: più funzioni, una simulazione più solida e un modo per farlo pagare (licenza a scadenza, abbonamento o acquisto diretto), con un eventuale accesso con account. Il pubblico immaginato (lettura mia, non smentita): giocatori e appassionati di mech e guerra, non aziende.

## Obiettivi

- Un elenco ordinato delle funzioni mancanti e dei punti lenti o imprecisi della simulazione, e la correzione di quelli più grossi.
- Chi vuole giocare da solo compra una volta una chiave di licenza e gioca offline.
- Chi vuole le stanze online (fino a quattro piloti) paga un piccolo abbonamento, perché lì il costo è reale (il server).
- Chi non ha pagato può provare: 7 giorni del simulatore completo, oppure una versione con due mech e il poligono (scelta mia fra le due: vedi «Prova»).

## Non obiettivi

- Nessun login per giocare da soli. Account solo per l'online.
- Nessun sistema anti-pirateria invasivo (offuscamento pesante, controllo continuo): chi vuole aggirare una chiave offline ci riesce, e il costo di fermarlo supera il guadagno.
- Nessun acquisto dentro il simulatore che dia vantaggi sul campo (niente pay-to-win): le monete dell'azienda simulata restano un meccanismo di gioco.

## Contro cosa si fallisce (anti-obiettivi)

- Un programma che nessuno compra perché la simulazione non convince: per questo il lavoro sul prodotto viene prima del pagamento.
- Una licenza che blocca chi ha pagato (chiave non valida offline, server giù): la chiave si attiva una volta e poi vale 30 giorni senza rete.
- Dati personali raccolti oltre il necessario: per l'online basta l'email.

## Vincoli

- Oggi il codice è pubblico su GitHub con licenza MIT e i programmi si scaricano gratis dalle Release. Con questa base un controllo di licenza locale si aggira ricompilando, e la MIT permette di rivendere. Le versioni già pubblicate (fino alla 1.11.0) restano MIT per sempre: la licenza a pagamento vale dalle versioni successive.
- Gli aggiornamenti automatici passano dalle Release di GitHub (`electron/updates.ts`): con un repository privato vanno spostati su un indirizzo pubblico per i soli pacchetti (un bucket o un sito), o il repository delle Release resta pubblico e separato dal codice.
- Il server delle stanze è già su Cloudflare (`server/`): account e abbonamento vanno lì.
- L'incasso richiede un conto presso un servizio di pagamento intestato al proprietario. Io scrivo il codice; non apro conti né tocco dati bancari.
- Ogni azione verso l'esterno (rendere privato il repository, cambiare la licenza, pubblicare una Release a pagamento, collegare un conto di pagamento) si fa solo dopo una conferma esplicita.

## Approcci considerati

1. **Acquisto unico con chiave per il gioco offline, abbonamento solo per l'online, account solo per l'online.** Scelto. Chi gioca da solo non costa nulla, l'acquisto unico converte meglio dell'abbonamento, e il controllo non aggirabile sta dove c'è un server.
2. **Tutto in abbonamento, con account obbligatorio.** Scartato: il simulatore offline non ha costi ricorrenti, e un account obbligatorio allontana chi vuole solo provarlo.
3. **Gratuito con acquisti dentro (cosmetici, mech)**. Scartato: con una base così piccola l'incasso è incerto, e i mech comprati contraddirebbero l'economia simulata.

## Il progetto, in parti

1. **Verifica e miglioramento del prodotto** (prima): elenco delle funzioni mancanti e dei punti lenti o imprecisi della simulazione, in ordine di importanza, poi correzione dei più grossi. Fisica, economia, missioni, rete, prestazioni.
2. **Licenza:** chiave di licenza verificata da una piccola funzione sul server (firma con chiave pubblica incorporata), attivata una volta via internet e valida 30 giorni senza rete; prova di 7 giorni dal primo avvio. Schermata di inserimento della chiave, stato nelle Opzioni.
3. **Account per l'online:** email e link di accesso, senza password. Il server delle stanze accetta solo chi ha un abbonamento attivo.
4. **Pagamenti:** pagina di acquisto e abbonamento presso un servizio che fa da rivenditore (Lemon Squeezy o Paddle, scelta mia perché gestiscono l'IVA; Stripe resta un'alternativa) e il suo collegamento alla funzione sul server che emette le chiavi.
5. **Distribuzione:** repository del codice privato, licenza non MIT, pacchetti pubblicati a parte; aggiornamenti automatici spostati di conseguenza.

## Prova (scelta mia)

Prima i 7 giorni del simulatore completo dal primo avvio: sono più semplici da spiegare e danno al giocatore il motivo di comprare (ha già dei mech e una partita). La versione ridotta con due mech e il poligono è l'alternativa se la prova a tempo risulta troppo facile da rinnovare reinstallando.

## Cosa resta a chi costruisce

- Prezzi e durata dell'abbonamento: da decidere con il proprietario dopo i primi giorni di vendita.
- Scelta finale del servizio di pagamento e dove ospitare i pacchetti.
- Le funzioni e i punti lenti da correggere: li decide l'elenco della parte 1, non questo documento.
