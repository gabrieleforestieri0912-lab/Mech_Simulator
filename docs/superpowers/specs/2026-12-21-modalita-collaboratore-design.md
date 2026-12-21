# Modalità collaboratore — progetto

Data: 2026-12-21. Stato: **approvato** dall'utente in chat ("Approvo").

Le voci segnate con † sono scelte dell'assistente, non richieste dell'utente: vanno guardate per prime.

## Perché

Due o più persone, ognuna a casa propria, affrontano insieme lo stesso collaudo, ciascuna con il proprio mech.

## Obiettivi

1. Fino a 4 piloti nella stessa missione, collegati via Internet con un codice stanza, senza configurare il router.
2. Ogni pilota vede i compagni muoversi, mirare, sparare e subire danni.
3. Ostili, reparti a terra, bersagli, edifici crollati ed esito sono gli stessi per tutti.
4. Chi è da solo non nota differenze: senza stanza non si apre nessuna connessione.

## Non obiettivi (prima versione)

- Chat, voce, piloti contro piloti, elenco pubblico delle stanze, account.
- Furto dei mech ostili. Lanciarsi, combattere a piedi e risalire sul proprio mech restano.
- Rientrare in una missione dopo aver perso la linea.
- Passaggio della conduzione a un altro pilota se esce chi ospita.
- Protezione dai trucchi: chi entra con il codice è una persona fidata.

## Anti-obiettivi

- Comandi del proprio mech in ritardo per colpa della rete.
- Due piloti che vedono battaglie diverse.
- Crediti, magazzino o salvataggi modificabili da un altro computer.

## Approcci

| | Come funziona | Pro | Contro |
|---|---|---|---|
| **A. Smistamento online, conduce chi ospita** (scelto) | Un piccolo server passa i messaggi; il computer di chi ospita decide ostili ed esito | Funziona da case diverse; server piccolo; riusa la simulazione che c'è | Se chi ospita esce, la missione finisce |
| B. Collegamento diretto fra computer (WebRTC) | Il server serve solo a farli incontrare | Meno ritardo | Con alcune reti domestiche fallisce e serve comunque uno smistamento |
| C. Simulazione sul server | Il server fa girare missione e fisica | Nessuno è indispensabile | La simulazione oggi vive dentro la scena 3D: andrebbe riscritta, e l'hosting costa di più |

Scelto A: è quello proposto e accettato in chat.

### Hosting †

Cloudflare Workers con Durable Objects: ogni stanza è un oggetto. Dalla [pagina dei prezzi](https://developers.cloudflare.com/durable-objects/platform/pricing/), letta il 2026-12-21, il piano gratuito comprende 100.000 richieste e 13.000 GB-s al giorno; 20 messaggi in entrata contano come una richiesta, quelli in uscita non si pagano.

Stima: 4 piloti × 15 messaggi al secondo = 216.000 messaggi l'ora, cioè circa 10.800 richieste: **circa 9 ore al giorno di stanza piena, sommando tutte le stanze**. Oltre il limite il servizio può rispondere con errori fino alle 00:00 UTC. Il piano a pagamento parte da 5 $ al mese.

L'account lo apre l'utente e la pubblicazione avviene solo con il suo consenso.

## Cosa vede il pilota

Nella scheda *Collaudo*, sopra la scelta della missione:

```
COLLABORATORI
[ Da solo ]  [ Ospita ]  [ Unisciti ]

Stanza  K7M-4QX   [Copia]
 1  Vega     GOLIATH     ospita    pronto
 2  Falco    REVENANT              pronto
 3  Lince    WRAITH                in officina
[ Pronto ]                [ Avvia missione ]
```

- **Ospita** crea il codice. **Unisciti** chiede il codice. Il nome mostrato si scrive lì e si ricorda; l'email non viene mai usata.
- Chi ospita sceglie missione, mappa e difficoltà; gli altri le vedono bloccate. Munizioni, carburante e ricambi li sceglie ognuno per sé.
- *Avvia missione* si accende con almeno due piloti e tutti pronti. Chi ha il mech in riparazione non può dichiararsi pronto.
- Cambiare mech o baia toglie il «pronto».
- Errori spiegati a parole: codice inesistente, stanza piena, missione già partita, versione diversa, server non raggiungibile.

In campo: nome e integrità sopra il mech dei compagni, loro posizione su bussola e minimappa, un messaggio quando uno viene espulso o si scollega.

## Regole della missione

- **Partenza:** piazzole affiancate attorno a quella attuale †, libere da edifici su entrambe le mappe. Lo sgancio parte insieme per tutti.
- **Fuoco amico:** assente. I colpi e le esplosioni dei piloti non danneggiano i compagni; i colpi li attraversano.
- **Ostili:** uno in più per ogni pilota oltre al primo, in ogni gruppo o ondata, con un massimo di 6 mech ostili insieme †. Al poligono niente ostili. Il loro livello segue la media della squadra †. Soldati e carri restano quanti sono oggi †.
- **Bersaglio degli ostili:** il pilota visibile più vicino. Cambiano solo se un altro è più vicino di almeno un quarto, per non oscillare †.
- **Depositi:** i rifornimenti sono in comune †.
- **Pilota fuori combattimento:** dopo l'espulsione, o se cade a piedi, guarda i compagni con la camera esterna e passa dall'uno all'altro.
- **Vittoria:** come oggi, per tutta la squadra. **Sconfitta:** quando nessun pilota è più in campo.
- **Esito personale:** chi arriva in fondo riceve la paga piena nella propria azienda; chi è stato espulso ha l'esito «espulso» anche se la squadra vince, come oggi †. Usura, recupero e certificazione seguono le regole attuali. Il rapporto conta gli abbattimenti della squadra; colpi, danni e distanza sono personali.
- **Pausa:** in squadra non esiste. Aprire guida o opzioni lascia la missione in corso e lo dice a schermo.
- **Uscita volontaria o linea persa:** per chi esce la missione è interrotta. Gli altri continuano. Se esce chi ospita, si chiude per tutti come interrotta, senza bocciatura.

## Architettura

### Chi decide cosa

| Cosa | Decide | Gli altri |
|---|---|---|
| Marcia, mira, armi, munizioni, danni subiti da un pilota | il computer di quel pilota | mostrano la posizione ricevuta |
| Mech ostili, soldati, carri, caccia, vento, ondate | chi ospita | mostrano |
| Danni a ostili, reparti, bersagli, edifici | chi ospita | chiedono e ricevono il risultato |
| Depositi, obiettivi, fine missione | chi ospita | ricevono |
| Fumo, scintille, polvere, macerie | ognuno per sé | — |

### Colpi

Ogni colpo nasce una volta sola e viaggia come evento (`fireBus` ha già tutti i dati). Ogni computer lo fa volare e lo disegna, ma il danno lo calcola uno solo:

- **colpo di un pilota:** il suo computer stabilisce cosa ha preso e manda il danno a chi ospita, che lo applica e restituisce danno inflitto ed eventuale abbattimento. Si colpisce quello che si vede;
- **colpo ostile su un pilota:** decide il computer del pilota colpito;
- **colpo ostile o di appoggio su reparti ed edifici:** decide chi ospita;
- **granate a grappolo:** si aprono solo sul computer di chi le ha sparate, e le bombette viaggiano come colpi nuovi, perché la loro dispersione è casuale.

Un evento arrivato dalla rete non va mai rispedito: il colpo porta il segno di chi lo possiede. Un missile a ricerca porta con sé quale pilota insegue.

### Messaggi

- **Stato** 15 volte al secondo: un pacchetto per computer. I compagni e gli ostili si mostrano con circa 120 ms di ritardo, interpolando fra due stati.
- **Eventi** (colpi, danni, crolli, ondate, fumogeni, fine missione): raccolti e spediti nello stesso pacchetto, in ordine, senza perderne.
- JSON †: con questi numeri basta. Si passa al binario solo se le misure lo chiedono.
- **Coordinate relative al centro della mappa.** Oggi la mappa si monta attorno alla baia scelta, quindi piloti di baie diverse hanno coordinate diverse: si convertono in un punto solo, all'ingresso e all'uscita dalla rete.
- **Orologio:** quello di chi ospita; gli altri si allineano, perché rotaie dei bersagli e caccia dipendono dal tempo di missione.

### Pezzi nuovi

- `server/`: lo smistamento. Crea la stanza, assegna i posti, timbra il mittente, inoltra, avvisa delle uscite. Non conosce la missione e non salva nulla.
- `src/net/`: connessione, formato e controllo dei messaggi, stato della stanza. Usa il `WebSocket` già presente nel browser: nessuna dipendenza nuova nell'app.
- Un componente per i mech dei compagni: corpo cinematico, `MechaModel` e passo di `stepGait`, come gli ostili di oggi. Si vedono anche a piedi. Del drone di un compagno si vedono solo i colpi †.
- Il riquadro *Collaboratori* nella scheda *Collaudo*.

### Pezzi che cambiano

- `FieldDirector`: separare la fase **del pilota** da quella **della missione**. Oggi l'espulsione ferma tutto; se viene espulso chi ospita, ostili e regole devono continuare.
- `Enemies`, `units`, `airstrike`: scegliere fra più piloti e, sui computer ospiti, limitarsi a mostrare.
- `enemyRoster`: livello della squadra, e nomi sufficienti per 6 ostili (oggi sono 4).
- `ProjectileSystem`, `damage`, `destruction`: distinguere chi applica il danno, secondo la tabella sopra.
- `PhysicsMecha`, sgancio ed elicottero: partenza dalla piazzola assegnata.
- `FieldCamera`, `FieldHud`, `instruments`: spettatore, nomi, compagni sulla minimappa.
- `hijack`: furto disattivato in squadra.
- `HangarScene`: niente pausa in squadra.

## Sicurezza e riservatezza

- Codice di 6 caratteri da un alfabeto senza lettere ambigue, generato in modo crittografico; tentativi limitati per indirizzo.
- Il server rifiuta pacchetti oltre 64 KB, più di 40 messaggi al secondo per pilota e il quinto pilota.
- Ogni messaggio ricevuto viene controllato prima dell'uso: numeri finiti, moduli presenti nel catalogo, nomi di massimo 20 caratteri mostrati come testo semplice. Un messaggio non valido si scarta.
- Solo chi ospita può mandare ostili, danni confermati ed esito.
- Dalla rete non si tocca mai l'azienda: la paga la calcola il computer di ciascuno, con le regole attuali.
- Viaggiano solo nome scelto, equipaggiamento e dati di missione.

## Guasti

- Nessun messaggio per 10 secondi: il pilota è considerato uscito.
- Server irraggiungibile: messaggio chiaro, e il collaudo da solo funziona sempre.
- Versioni diverse dell'app: ingresso rifiutato con l'invito ad aggiornare.

## Prestazioni

Obiettivo: i 60 fps di oggi sulla scheda grafica integrata di riferimento, con 4 piloti e 6 ostili. È il rischio maggiore: oggi in scena ci sono al massimo 4 mech ostili più il proprio. Se la misura non regge si abbassa prima il tetto degli ostili, poi il dettaglio dei compagni lontani.

## Fasi

Ognuna si prova da sola prima di passare alla successiva.

1. **Stanza:** server in locale, codice, elenco piloti, pronto, avvio insieme.
2. **Compagni in campo:** al poligono ci si vede muovere, mirare e sparare, con bersagli condivisi. Qui si misurano gli fps.
3. **Battaglia comune:** ostili, reparti, caccia, danni, edifici, depositi, ondate.
4. **Chiusura:** espulsioni, spettatore, esito, paga, uscite e linea persa.
5. **Pubblicazione:** server online con l'account dell'utente, documenti e novità della versione.

## Prove

- Test automatici: codifica e controllo dei messaggi, conversione delle coordinate fra baie diverse, scelta del bersaglio, numero di ostili, regole di vittoria e sconfitta.
- Test del server: posti, quinto pilota, uscita di chi ospita, pacchetti non validi.
- Due copie dell'app sullo stesso computer con cartelle dati separate, collegate al server locale, con ritardo di rete simulato di 150 ms.
- Fps misurati nell'app Electron, non nel pannello del browser.
- Prima del rilascio, una missione vera fra due case: questa la può fare solo l'utente.

## Lasciato a chi costruisce

Forma esatta dei messaggi, posizione delle piazzole, aspetto delle etichette sui compagni, taratura del ritardo d'interpolazione.
