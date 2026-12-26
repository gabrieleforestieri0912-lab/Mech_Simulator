# Manuale operativo

Guida pratica all'hangar: cosa mostra ogni pannello, come si monta un mecha e come si conduce un collaudo.

## 1. Avvio

L'app si apre sulla **panoramica**: l'officina vista dal corridoio, con cinque mecha standard a ferro di cavallo e il Titan al centro, dietro di loro. In panoramica non ci sono pannelli: la fila ha tutto lo schermo.

Nell'hangar ci sono solo le macchine. Nome, livello, caratteristiche e qualità di combattimento di ogni mecha stanno nella sua **scheda**: tasto `D` o pulsante **Scheda** in alto (vedi §8). Un mecha senza nessuna arma mostra davanti allo scafo un segnale olografico rosso di divieto.

![Panoramica dell'hangar](assets/overview.jpg)

**All'inizio c'è un solo mech**, il SENTINEL nella baia 03, al centro, con 2.400.000 crediti e materiali per cominciare. Le altre baie sono vuote: si riempiono comprando dal catalogo o importando un progetto 3D (vedi §10). Chi aveva già una partita tiene tutti i suoi mech.

Per lavorare su un mecha **apri la sua baia**: clic su una scheda in alto oppure tasti `1`–`6` (`6` è la Titan). La camera si porta sulla baia e compaiono i pannelli. `O` torna alla panoramica.

Le baie sono indipendenti: ognuna ha il suo loadout, il suo nominativo e il suo bersaglio.

| Baia | Sigla | Mecha di fabbrica | Ruolo |
| --- | --- | --- | --- |
| 1 | `01` | VALKYRIE | assalto |
| 2 | `02` | WRAITH | ricognizione |
| 3 | `03` | GOLIATH | assedio |
| 4 | `04` | SENTINEL | presidio |
| 5 | `05` | REVENANT | sperimentale |
| 6 | `T` | LEVIATHAN | Titan d'assedio |

## 2. Interfaccia

Il simulatore ha due schermate, oltre alla missione.

**Vista dell'hangar**: i sei mech al centro, e attorno tutto quello che serve a mandarli avanti.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Barra in alto: Mech Simulator · baie · Apri il mech · Scheda · Guida      │
│ Seconda barra: data · velocità · crediti · materiali                         │
├───────────────┬──────────────────────────────────────────┬───────────────────┤
│ Officina      │                                          │ Piloti            │
│ Potenziamenti │            HANGAR CON I SEI MECH         │ Droni             │
│ Mercato       │                                          │ Nave appoggio     │
│ Catalogo mech │                                          │ Missioni          │
├───────────────┴──────────────────────────────────────────┴───────────────────┤
│ fps · Qualità · Opzioni │ targhette dei sei mech │ Al combattimento (T)      │
└──────────────────────────────────────────────────────────────────────────────┘
```

Ogni voce ai lati dice in una riga come stanno le cose (lavori in officina, piloti ingaggiati, livello della nave) e apre il suo pannello; `Esc` lo chiude. Le targhette in basso mostrano livello, altezza e pilota di ogni mech: un clic su una targhetta, o sul mech nella scena, apre la sua schermata. **Al combattimento** parte con il mech selezionato.

**Schermata del mech**: l'hangar si spegne e resta il mech sulla sua piattaforma, con il pilota in piedi accanto.

```text
┌───────────────┬──────────────────────────────────────────┬───────────────────┐
│ Nome e classe │                                          │ Armi │ Build      │
│ Valori        │                 IL MECH                  │ Potenzia │ Missione│
│ Pilota        │                                          │                   │
│ Drone         │                                          │ (una scheda       │
│ (o Arsenale)  │                                          │  alla volta)      │
├───────────────┴──────────────────────────────────────────┴───────────────────┤
│ Hangar (O) · ‹ mech › · Arsenale · Scheda tecnica (D) · Al combattimento     │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **A sinistra**: corazza, danno al secondo, massa, riserva d'energia, stabilità, numero di armi e il primo avviso critico; sotto, il pilota assegnato con le sue abilità e il drone di scorta, entrambi da cambiare lì. Con **Arsenale** la colonna diventa l'elenco dei moduli da montare.
- **A destra**: **Armi** (i quattro attacchi), **Build** (nome, livrea, avvisi, salva e carica), **Potenzia** (i pezzi montati e il loro livello) e **Missione** (tipo, mappa, difficoltà, munizioni).
- **In basso**: **Hangar** torna alla vista d'insieme, le frecce passano al mech prima e dopo (anche `←` e `→`).

### Barra in alto
- **Schede delle baie**: `01`–`05` e `T`, con il nominativo del mecha. Un punto rosso segna la baia in collaudo. Cambiare baia interrompe il collaudo in corso.
- **Apri il mech / Hangar** (tasto `O`): passa dalla vista dell'hangar alla schermata del mech selezionato.
- **Stazione** (tasto `S`): la vista dell'intera base dall'alto, non solo del capannone. Vedi §6. Premuta di nuovo (o con **Hangar**, o con `O`) torna alla panoramica.
- **Scheda** del mecha selezionato (tasto `D`).
- **Guida** (tasto `H`).

### Arsenale (schermata del mech, a sinistra)
- Sei categorie: **Armi**, **Gambe**, **Telaio**, **Braccia**, **Reattore**, **Elettronica**.
- Mostra solo i moduli della **classe della baia**: standard nelle baie 01–05, Titan nella baia T.
- **Ricerca** per nome, costruttore, descrizione o id.
- Ogni modulo mostra peso, potenza e corazza. Quelli già montati sono marcati `In uso`.
- **Clic** su un modulo: lo installa (le armi nel primo attacco libero).
- **Trascinamento** di un'arma su una riga della scheda *Armi*: la installa in quell'attacco.
- Durante il collaudo l'arsenale è nascosto: il mecha non si può modificare.

### Registro
Cronologia delle operazioni: installazioni, cambi di baia, avvio e fine dei collaudi, fuoco, stress test, bersaglio abbattuto, salvataggi. Tiene le ultime 48 voci, le più recenti in alto.

### Schede di destra

**Build**
- Nominativo modificabile.
- Livrea: grigio canna di fucile, bianco artico, rosso ossido, verde oliva, nero opaco, sabbia.
- Barre: carico sulle gambe, energia assorbita.
- Valori: stabilità, equilibrio, corazza, rinculo (kN·s), altezza, numero di moduli, baricentro (X, Z).
- **Avvisi**: quello che la build ha fuori dai limiti, con un punto colorato per la gravità.
- Azioni: **Salva**, **Carica**, **Reset**.

**Armi**
- Moduli primari: telaio, gambe, braccia, reattore. Clic su una riga apre la categoria nell'arsenale.
- Le braccia si possono smontare; senza braccia i due attacchi sugli avambracci non esistono.
- Quattro attacchi per le armi: pilone dorsale sinistro e destro, braccio sinistro e destro. Trascina un'arma su un attacco per installarla, clic su un'arma montata per smontarla: torna in magazzino. Sul mecha l'attacco vuoto resta visibile, con i tappi gialli sugli innesti.

**Potenzia**
- I pezzi montati sul mech, ognuno con il suo livello da 1 a 6 e il prezzo del prossimo. Vedi *Potenziamenti* più sotto.

**Missione**
- Prima di partire: stabilità, carico, numero di armi e un avviso se la build è instabile.
- In missione i pannelli lasciano il posto alla plancia; `T` fa rientrare il mech. La scena passa dall'hangar al **campo di prova** in città, con una breve dissolvenza; terminando si torna in hangar.

### Striscia in basso
**fps** reali e i pulsanti **Qualità** e **Opzioni**, nella vista dell'hangar accanto alle targhette dei mech, nella schermata del mech accanto alla partenza. Il numero degli fps prende colore solo quando scende sotto 50.

![Scheda Build con arsenale e registro](assets/build.jpg)

*Vista baia con la scheda Build: a sinistra l'arsenale con le anteprime 3D dei pezzi e il registro, a destra valori e avvisi.*

## 3. Flusso di lavoro consigliato

1. **Apri il mech** (`1`–`6`, o un clic su di lui).
2. **Parti dalla struttura**: nella scheda *Armi* cambia telaio, gambe, braccia o reattore se vuoi un altro profilo.
3. **Installa le armi**: clic nell'arsenale, oppure trascinale su un attacco preciso.
4. **Leggi gli avvisi** nella scheda *Build*: carico sotto il 100%, energia non in deficit, equilibrio e stabilità non critici.
5. **Salva** la build se vuoi poterla richiamare.
6. **Prepara la missione** nella scheda *Missione*: la battaglia fra **Scontro** (mech ostili da eliminare), **Resistenza** (tre ondate) o **Incursione** (tre edifici con la bandiera arancio da demolire); poi la **mappa**, la **difficoltà** e il **carico di munizioni** dal 25 al 100%. Il pannello mostra colpi e peso per arma e la massa in missione.
7. **Parti**. Ci sono due partenze: **Collaudo**, nella schermata di ogni mech, è la pratica (17 bersagli e due mech da addestramento, che sparano a potenza ridotta); **Al combattimento**, nell'hangar, è la battaglia scelta contro mech ostili veri. `T` avvia quella della schermata in cui sei. Quattro elicotteri a due rotori portano il mech appeso, un cavo ciascuno, e lo sganciano sulla piazzola. L'arrivo si vede da fuori, la discesa dal posto di guida: guarda in alto per vedere la macchina. Dopo nove secondi hai i comandi.
8. **Guida e mira** (vedi sotto), poi **rientra** con `T` e **Abbandona**, o aspetta la fine della missione: dopo cinque secondi si torna in hangar.

### Pausa, abbandono e ritirata

- **Pausa**: in missione `Esc`, la perdita del puntatore o una finestra che perde il fuoco aprono il menu **In pausa**: *Riprendi* (`Esc`), *Comandi* (l'elenco dei tasti), *Opzioni* e *Abbandona la missione*. Da soli si fermano fisica, ostili, timer, audio e orologio dell'azienda; in squadra il menu si apre lo stesso, ma la missione continua.
- **Abbandono**: `T` sul campo non abbandona con un tasto solo, apre la conferma. La quota di 12.000 cr non torna, la missione non viene certificata e i danni restano da riparare. Lasciare durante un'espulsione vale come espulsione.
- **Ritirata**: a piedi (o appeso al paracadute) con il mech fuori uso, il menu offre **Ritirata**; dopo 20 secondi lo ricorda anche la plancia. Costa quanto un'espulsione: missione persa e squadra di recupero per 8 ore simulate. Abbandonare in quella situazione vale allo stesso modo.
- **Pilota caduto**: morire a piedi chiude la missione con le stesse conseguenze di un'espulsione.

### Mirare e colpire

Il colpo va dove sta il mirino, se fra la volata e il bersaglio la linea è libera: i servocomandi alzano la canna per la caduta del colpo e il calcolatore di tiro corregge l'ultimo grado. Serve che l'arma abbia finito di ruotare: dopo un colpo d'occhio rapido aspetta un istante. Il numero accanto al mirino è la distanza del punto mirato; se è molto più corta di quella del bersaglio, c'è un ostacolo in mezzo e il colpo prenderà quello. I missili seguono il punto mirato al lancio, accelerano e lasciano una scia di fumo: vanno bene sui bersagli lontani.

### Risorse a bordo, calore e sgancio

Prima di partire si scelgono munizioni, **carburante** (25–100% del serbatoio) e **kit di ricambi** (due lamiere e ventiquattro bulloni ciascuno). Tutto pesa sul mech. In missione la barra in alto mostra munizioni per tipo, batteria, carburante, lamiere e bulloni.

- Il **reattore** brucia carburante, poco da fermi e di più in marcia, e intanto ricarica la **batteria**. Armi a energia e radar consumano batteria. A serbatoio vuoto le gambe vanno a batteria; a batteria scarica il mech si ferma.
- Ai **depositi** si caricano munizioni, il pieno e un kit di ricambi.
- Le armi **scaldano**: la seconda barra di ogni arma è il calore. Da *calda* a *surriscaldata*: oltre, ogni colpo danneggia l'arma, e a salute zero è **fusa** e non spara più. Smettere di sparare la raffredda in una decina di secondi.
- `X` **sgancia** l'arma selezionata: si stacca e cade, con il suo peso e le sue munizioni. Al rientro va sostituita.

### Rapporto e storico

![Rapporto di missione](assets/rapporto.jpg)

Al rientro in hangar compare il **rapporto**: ostili, colpi sparati e a segno, precisione, danni inflitti e subiti, distanza, velocità massima, palazzi crollati, riparazioni, stato di ogni zona e paga. Si chiude con `Esc`. Tutte le missioni restano nella scheda **Missioni**, con i totali di carriera.

### Cosa si salva

Tutto il progresso si salva da solo mentre lo usi: mech e livree, crediti, materiali, magazzino, lavori, prestiti, reputazione, storico. Chiudendo e riaprendo si riparte da lì. Non si salva una missione in corso: se chiudi sul campo, al riavvio il mech è in hangar. Da *Opzioni* → *Partite* (`P`) tieni altre copie, le esporti in un file e le riporti su un altro computer.

### Cabina e schema dei danni

In **cabina** davanti c'è solo il vetro, dalla testa ai piedi. Comandi e strumenti stanno ai lati, in cima ai **braccioli** del sedile, accanto alle cloche.

- **Bracciolo sinistro, schermo esterno**: integrità, schema del mech visto da dietro con il colore di ogni parte (azzurro, ambra, rosso; bianco appena colpita), carburante, batteria e ricambi.
- **Bracciolo sinistro, schermo interno**: mappa con il radar, rotta, velocità, distanza del punto mirato e vento, con la freccia che dice dove spinge i colpi rispetto allo sguardo.
- **Bracciolo destro, schermo esterno**: armi con colpi, stato e calore; quella selezionata è in evidenza.
- **Bracciolo destro, quadranti**: carburante, batteria, calore dell'arma più calda e velocità.
- Sotto gli schermi esterni sei **spie**, tre per lato: nucleo, serbatoio, gambe, calore, batteria, carburante. Ambra è un avviso, rossa lampeggiante è critica e suona la cicala.

Abbassando lo sguardo, sotto le spie si vedono l'orologio di missione con i ricambi, a sinistra, e il quadretto con una spia per arma e le salve di fumogeni, a destra.

Sul **vetro** restano bussola, mirino con la distanza, obiettivo e messaggi; la nave appoggio compare solo quando la salva è pronta o in arrivo. Il vetro si crepa sotto il 75, il 50 e il 30% di integrità. Nella vista esterna (`V`) tutti gli strumenti tornano a schermo, come pannelli.

**Allarme.** Quando l'integrità scende al 30% suona la cicala ogni due secondi e in cabina si accendono le luci rosse, che crescono e calano piano: è il momento di riparare o ritirarsi, perché a zero si viene espulsi. L'allarme cessa quando l'integrità torna sopra il 35%. Si sente e si vede solo dalla cabina: non a piedi, non nella vista esterna, non dopo l'espulsione. Se il sistema chiede meno animazioni la luce resta fissa.


### Distruggere la città

Tutto ciò che ha un collider si può rompere. I colpi consumano palazzi, auto, container e la torre; le esplosioni anche nel loro raggio; camminandoci contro il mech li sfonda. Un palazzo perde i piani alti due volte e poi crolla in un cumulo di macerie, alzando polvere e detriti; dopo, ci si passa sopra. Relitti e alcuni palazzi bruciano.

### Elettronica di bordo

Il sesto modulo (categoria **Elettronica** nell'arsenale, riga *Elettronica* nel montaggio) è il gruppo sensori sul ponte dello scafo. Conta solo in missione:

| Sottosistema | Effetto |
| --- | --- |
| Radar | Gli ostili compaiono su bussola e minimappa entro la sua portata, anche dietro i palazzi. Il cerchio tratteggiato della minimappa la mostra |
| Telemetro laser | La distanza sul reticolo ha il suo errore: ±8% per il SENTRY S1, ±1% per il TALON FC-3 |
| Stabilizzazione | Quanto della dispersione in marcia viene annullata. Fermi non serve |
| Guerra elettronica | Allarga l'errore di mira degli ostili |
| Collegamento dati e cablaggio | Una antenna per canale sullo scafo; il cablaggio entra nella distinta e nelle ore di costruzione |

Consuma decine di kW, non MW: sul bilancio energetico pesa poco, sulla distinta (schede elettroniche) molto. La scheda del mech (`D`) ha una sezione *Elettronica di bordo* con il modulo, i suoi valori e quante schede elettroniche stanno in ogni altro modulo.

### In missione

| Comando | Azione |
| --- | --- |
| Clic sulla scena | Prende il mouse |
| `Esc` | Menu di pausa (e rilascia il mouse) |
| `T` | Abbandona la missione, con conferma |
| Mouse | Sguardo e mira: le armi ruotano verso il punto mirato, entro i limiti delle torrette e delle braccia, e scafo e gambe si girano verso dove guardi |
| `W` / `S` | Avanti e indietro a velocità costante (indietro più piano): al rilascio il mech si ferma |
| `A` / `D` | Di lato, a sinistra e a destra, a poco più di metà della velocità in avanti |
| `←` / `→` | Virata a mano (lo scafo segue già lo sguardo) |
| Clic su un mech (in hangar) | Apre la sua baia per modificarlo |
| `Spazio` | Salto, circa un terzo dell'altezza del mech; un poco di carburante, uno ogni 1,6 secondi |
| `E` o tocco del tasto destro | Aggancia l'ostile più vicino al centro del mirino (entro 12° e 2,3 km), o rilascia l'aggancio: le armi lo seguono con l'anticipo anche se guardi altrove, il telemetro legge la distanza vera |
| Tasto destro tenuto | Ottica: ingrandisce 2,5 volte, il mouse si fa più fine e i colpi si aprono meno |
| Clic sinistro | Fuoco con l'arma selezionata |
| `1`–`4`, rotella, `0` | Sceglie l'arma che spara, da sola; `0` tutte |
| `F` (tenuto) | Fuoco con tutte le armi |
| `V` | Prima o terza persona, come il pulsante in alto |
| `C` | Fumogeni: tre salve, si ricaricano ai depositi |
| `B` | Salva della nave appoggio sull'ostile agganciato, quando la barra «Nave appoggio» è piena |
| `X` | Sgancia l'arma selezionata (prima scegline una con `1`–`4` o la rotella) |
| `R` (tenuto, da fermi) | Ripara la zona più colpita: una lamiera e otto bulloni, quattro secondi |

Nella vista esterna la **plancia** ha in alto la bussola con rotta, depositi e ostili avvistati. A destra stanno minimappa e vento: la freccia dice dove spinge i colpi rispetto allo sguardo. Al centro c'è il reticolo, con le tacche di caduta e la distanza del punto mirato. In basso a sinistra integrità per zona, velocità, massa e munizioni, in basso a destra le armi.

- **Mirino del mech**: il cerchio al centro ha quattro archi, uno per arma, che si svuotano col caricatore e si riempiono mentre ricarica. Sono accesi solo quelli dell'arma scelta. Una croce ambra segna dove punta davvero una canna non ancora in linea; accanto alla distanza compare «fuori gittata» o «troppo vicino» quando l'arma scelta non può arrivarci. In basso al centro la fila delle armi dice quale spara e quali sono perse.
- **Armi colpite**: un'arma è un bersaglio a sé, tua o dell'ostile. Un cannone che la prende in pieno quasi sempre la strappa via o la mette fuori uso, una raffica leggera ci riesce in pochi colpi; allo scafo arriva solo metà del danno. L'arma staccata vola via e resta a terra, col suo peso. Un ostile senza più armi si ritira. Lo scudo no: è fatto per prenderle.
- **Fumogeni** (`C`): quattro granate a ventaglio davanti al mech. La cortina regge undici secondi e nessuno ci vede attraverso, neanche tu: serve a rompere il contatto, riparare o attraversare una strada.
- **Letture di combattimento**: quattro tacche attorno al mirino sono un colpo a segno, rosse se l'ostile è fuori combattimento. L'arco rosso indica da dove è arrivato il colpo che hai preso. Sotto la bussola compare l'ostile inquadrato o colpito, con distanza e integrità.
- **Ostili**: cambiano verso ogni pochi secondi. Sotto il 42% d'integrità lanciano la loro cortina e si allontanano per nove secondi, una volta sola.
- **Mischia**: le lame colpiscono ciò che hanno davanti entro pochi metri.
- **Visiera**: in cabina, alla guida di un mezzo e a piedi riconosce gli ostili e li chiude in un riquadro: mech, carri, soldati, postazioni nei palazzi e bersagli, con nome, distanza e salute. Chi è fuori dallo sguardo ha una freccia sul bordo. `E` (nel mech anche un tocco del tasto destro, sui mezzi il tasto destro) aggancia quello più vicino al centro. Con un mezzo compare il punto d'anticipo e la torre lo segue da sola; i missili del caccia inseguono l'ostile agganciato.
- **Tasti** (`K`): un riquadro elenca i comandi del posto in cui sei. Si apre da solo per qualche secondo ogni volta che cambi posto.
- **Arrivo degli ostili**: li portano gli elicotteri, appesi ai cavi, e li calano a un incrocio. Finché sono appesi non sparano, ma si possono colpire. Gli elicotteri poi ripartono e si perdono nella foschia. Quando arrivano in due uno è un **mech speciale**, quando sono di più gli speciali sono due, sempre diversi: Aracnide, Araldo, Medusa, Demolitore, Falcata, Scorpione o Grifone. Il nome si legge nella visiera, e da soli si possono rubare come gli altri.
- **Nessun aggancio automatico**: si colpisce solo dove si mira. A distanza bisogna alzare il tiro per la caduta e correggere per il vento, i missili più dei proiettili; le armi a energia non risentono del vento.
- **Munizioni**: finite, l'arma tace. Ci si ricarica fermandosi qualche secondo su un **deposito** (riquadri gialli in minimappa), due volte per deposito. Le munizioni pesano: un carico pieno rende il mech più lento e meno stabile.
- **Danni**: un colpo allo **scafo** consuma la struttura, ai portelli posteriori il nucleo (le armi a energia sparano più piano), dietro in basso il **serbatoio** (perde integrità da solo), alle **gambe** rallenta, alle **braccia** rovina le braccia. Le armi danneggiate si inceppano più spesso; a zero sono fuori uso.
- **Espulsione**: sotto il 15% d'integrità la plancia ti avvisa, ma decidi tu se restare o lanciarti con `Z`. Solo a integrità zero il pilota viene espulso da solo e la missione è persa. La vedi dai suoi occhi: il seggiolino parte a razzo sopra il mech, si apre il paracadute, scendi guardandoti attorno con il mouse, poi l'elicottero di recupero ti aggancia con il verricello e ti riporta in hangar.
- **Telaio a terra**: un mech rovesciato si rialza da solo dopo un paio di secondi.

### A piedi

Lanciato col paracadute (`Z`) il pilota tocca terra e combatte a piedi: il mech resta al pilota automatico (`G`) o fermo. Palazzi, muri, auto, chioschi, tralicci, casse e cisterne si vedono e fermano: il pilota li costeggia scivolando lungo il bordo, non li attraversa. Lo stesso vale per il mech, che si ferma contro tutto ciò che sta in piedi (le macerie basse le calpesta). I palazzi crollati non fermano più nessuno. Limite noto: gli ostili, le unità a terra e il pilota rivale attraversano ancora auto e chioschi (la loro ricerca di strada tiene conto solo di palazzi e impianti). Il pilota automatico (`G`) invece aggira ciò che ferma il mech.

- **Plancia del pilota**: in basso a sinistra nome, livello, specialità e tenuta; poi **salute**, **giubbotto** (assorbe gran parte dei colpi leggeri e poco di quelli dei mech, niente delle esplosioni) e **fiato** per lo scatto. Sotto, le statistiche: mira, corpo a corpo, passo e carico, che crescono con il livello e cambiano con la specialità e con la corazza o il telaio da androide; e il libretto della missione (abbattuti, precisione, danni, strada fatta). Ferma al riparo, la salute torna da sola dopo sei secondi senza colpi.
- **Comandi**: clic spara, tasto destro tenuto porta l'arma alla spalla (mira più stretta), `R` ricarica, `F` colpo corpo a corpo, `C` ti accucci, `Spazio` salta, `Maiusc` scatta (consuma fiato), rotella o `1`-`3` cambiano arma, `4` lancia una granata, `5` kit medico, `6` piastra nuova nel giubbotto, `7` stimolante, `E` raccoglie o, se non c'è nulla a terra, aggancia l'ostile, `I` apre lo **zaino**.
- **Salto**: `Spazio` stacca da terra, a un metro e dieci circa d'altezza e per meno di un secondo, con una gravità sua (non quella del mech). Costa un po' di fiato e non si ripete in aria. Si atterra sul terreno o sopra ciò che è basso abbastanza (un muretto, un cumulo di macerie), e si sbatte la testa contro un soffitto. Non basta a scavalcare un palazzo né a uscire dalla mappa. Il passo è più rapido nello scatto: busto in avanti, falcata lunga, ginocchia alte. Il pilota non si cura né sale su un mech mentre salta.
- **Ricarica**: `R` cambia il caricatore e dura quanto il tempo di ricarica dell'arma (più corto con la manualità del pilota). Si vede: l'arma si inclina, la mano sinistra sfila il caricatore, lo porta alla tasca, ne prende uno pieno, lo rimette e tira l'otturatore; col fucile a pompa si infilano le cartucce una per una e si dà un colpo di pompa. A fine ricarica l'arma è pronta. Con le animazioni di Windows disattivate l'arma in prima persona oscilla meno; visto da fuori il pilota si muove come sempre.
- **Zaino**: carabina d'assalto, pistola, coltello, tre granate, due kit medici, una piastra e uno stimolante; il fucile a pompa si trova addosso ai piloti nemici. Ogni oggetto ha il suo peso: oltre il carico che regge, il pilota rallenta. Dallo zaino si impugna, si usa o si lascia a terra. I soldati nemici caduti e i piloti abbattuti lasciano una cassa (`E` per raccoglierla); vicino a un deposito le giberne si riempiono da sole.
- **Mezzi da guidare**: accanto al mech ci sono un fuoristrada e un carro, altri stanno ai depositi, e un caccia aspetta in fondo alla pista sul bordo della mappa. Ci si avvicina e si preme `Z`: il pilota apre, sale e chiude, e si vede sia da fuori sia dai suoi occhi (`V`). `W`/`S` gas (manetta sul caccia), `A`/`D` sterzo (rollio), `Spazio` freno; torre e muso dell'aereo seguono lo sguardo. Clic spara, `1` e `2` o la rotella scelgono l'arma. Fermi su un deposito si riparano e si ricaricano. Contro un muro o un altro mezzo ci si ferma e si ammacca la corazza, ma si resta al posto di guida: si scende solo con `Z`. Un mezzo ha la sua corazza: distrutto quello, il pilota resta ferito. In squadra i mezzi non ci sono.
- **Paracadute**: è una vela che si pilota, sia dal mech sia dal caccia in volo. `A`/`D` tirano un freno e la fanno virare, `W` la fa scendere in fretta, `S` o `Spazio` tira tutti e due i freni: poco prima di toccare spiana la discesa. Tenuti troppo a lungo, la vela stalla. Il vento la sposta, contro un muro ci si fa male, e sopra i 4,6 m/s l'atterraggio toglie salute.
- **Armi nei palazzi**: mitragliatrici dietro i sacchi alle finestre e cannoni da 40 mm sui tetti. Nelle missioni di combattimento alcune sono in mano al nemico e sparano al mech e al pilota: si zittiscono colpendole, o facendo crollare il palazzo. Al collaudo e in squadra sono vuote.
- **Rubare un mech**: ai piedi di un mech ostile `Z` tenta l'abbordaggio. Il mech si ferma e il suo pilota salta giù a difenderlo, con pistola e coltello: se lo abbatti il mech è senza pilota, ti avvicini e con `Z` ti arrampichi in cabina. Da lì lo guidi come il tuo, con i suoi danni, le sue armi, metà serbatoio e il 60% delle munizioni. Il mech che lasci resta parcheggiato dov'era e con `Z` ci risali quando vuoi; il rapporto di fine missione parla sempre del mech della baia. Se ti allontani troppo dal duello, il pilota nemico torna a bordo e il mech riparte.
![Missione di scontro in cabina](assets/test.jpg)

*Dalla cabina del GOLIATH: davanti solo il vetro, strumenti sui braccioli, mani sulle cloche.*

- **Rotazione**: guardando di lato gira prima il busto, poi le gambe lo raggiungono a passi, e le armi puntano solo quando il busto è quasi allineato. Prima di sparare lascia che si assesti.
- **Marcia**: in missione la guida è diretta: il mech prende la velocità comandata subito e si ferma al rilascio, senza cadere; la velocità massima dipende dal carico e dai danni alle gambe, l'accelerazione no. I limiti di ribaltamento valgono nella marcia sul posto dell'hangar (`M`), dove una build con deficit di potenza sulle gambe o fuori equilibrio può cadere anche solo camminando.

### Collaboratori

Fino a quattro piloti affrontano la stessa missione, ognuno con il proprio mech. Serve la connessione a Internet: le stanze passano da un server pubblico, che inoltra i messaggi e non salva nulla. Agli altri arrivano solo il nome che scegli, il tuo mech e ciò che succede in missione.

1. Nella scheda *Missione* scrivi il **tuo nome in squadra**.
2. Uno preme **Ospita** e passa agli altri il codice di sei caratteri (**Copia**). Gli altri premono **Unisciti**, scrivono il codice e **Entra**: maiuscole, spazi e trattino non contano. Serve la stessa versione dell'app.
3. Chi ospita sceglie missione, mappa e difficoltà. Mech, munizioni, carburante e ricambi li sceglie ognuno per sé.
4. Tutti premono **Pronto**, poi chi ospita **Avvia missione**. Cambiare mech toglie il pronto; un mech in officina non può partire.

In campo:

- **In comune**: ostili, reparti, caccia, vento, bersagli, edifici crollati, rifornimenti dei depositi ed esito. I compagni hanno nome e integrità sopra il mech e un segno azzurro su bussola e minimappa.
- **Ostili**: uno in più per ogni pilota oltre al primo, fino a sei insieme, al livello medio della squadra. Mirano al pilota visibile più vicino.
- **Niente fuoco amico**: i colpi attraversano i compagni. I mech invece si urtano.
- **Niente pausa**: menu di pausa, guida e opzioni non fermano la missione. In squadra non si rubano i mech ostili.
- **Fuori combattimento**: resti sul campo e segui i compagni da fuori; `←` `→` o i tasti del mouse passano dall'uno all'altro, il mouse gira attorno. Si rientra tutti insieme, a esito deciso. La squadra perde quando nessuno può più combattere.
- **Uscire**: chi abbandona (`T`, poi *Abbandona*) lascia continuare gli altri. Chi ospita conduce la battaglia: se rientra o si scollega la missione finisce per tutti, e la conferma lo dice.
- **Paga**: ognuno la riceve nella propria azienda, piena se arriva in fondo. A chi è stato espulso non spetta, anche se la squadra vince. Il rapporto elenca la squadra con gli ostili abbattuti da ciascuno.

## 4. Come leggere i valori

| Valore | Cosa significa | Soglie |
| --- | --- | --- |
| **Carico sulle gambe** | Massa totale sulla portata massima delle gambe | oltre 90% attenzione, oltre 100% critico |
| **Energia assorbita** | Consumo di tutti i moduli sulla produzione del reattore | oltre 100% = deficit |
| **Stabilità** | Qualità delle gambe, angolo di ribaltamento, penalità | sotto 58 = instabile |
| **Equilibrio** | Quanto il baricentro è centrato sull'impronta di appoggio | sotto 58 critico, sotto 72 attenzione |
| **Rinculo** | Quantità di moto di un ciclo di fuoco completo, in kN·s | avviso oltre il 60% dell'impulso che ribalta il telaio |

Una build **instabile** non viene bloccata: il collaudo parte comunque. Nessuna caduta è forzata: se le sospensioni sono a fine corsa, il baricentro è al limite o il rinculo è eccessivo, il mecha cede o si ribalta perché la simulazione lo porta lì.

## 5. Il Titan

La baia `T` ospita una classe diversa: un camminatore 1,6 volte più grande degli altri, con un catalogo suo (2 telai, 2 gambe, 2 braccia, 6 armi, 2 reattori). I moduli standard non si montano sul Titan e viceversa.

![La baia Titan](assets/titan.jpg)

In missione va il 25% più veloce degli altri mech e vira il 30% più piano.

## 6. Camera

- **Panoramica**: la camera gira attorno al centro dell'hangar, sempre alla stessa altezza e distanza. Trascina di lato o usa la rotella: 360 gradi. Sopra e sotto non si muove, e non zooma. La parete e le torri che finirebbero davanti spariscono.
- **Stazione** (tasto `S` o pulsante **Stazione** in alto): la base intera vista dall'alto, in diagonale, con il tetto del capannone tolto e le pareti abbassate perché si veda dentro. Si vedono le piattaforme d'atterraggio con le navette, la torre di controllo, la centrale con le torri di raffreddamento, gli hangar gemelli, i portali di montaggio, l'arena di prova, la monorotaia e il muro di cinta. Trascina per girare, la rotella zooma, il tasto destro sposta la vista sul piazzale; la camera non scende mai sotto l'edificio più alto, quindi non entra nei muri né va sotto il pavimento. Sopra ogni baia c'è la sua sigla: un clic sulla sigla o sul mech apre la baia. `S` o **Hangar** riportano alla panoramica, che resta com'è.
- **Vista baia**: di tre quarti e ravvicinata, dal lato libero dai pannelli. Per il Titan è più distante.
- **Regia di collaudo**: entra da sola quando parte un test.
- **Comandi manuali**: in una baia trascina di lato, o usa la rotella, per girare attorno al mech ad altezza e distanza fisse. Niente zoom.

## 7. Qualità grafica

Il pulsante `Qualità` (o il tasto `Q`) cicla **auto → alta → bassa**.

Se il computer ha due schede video, l'app usa da sola quella più potente. Consuma di più: con il portatile a batteria conviene tenerlo collegato alla corrente.

- **auto**: sceglie in base alla scheda video. Il suggerimento sul pulsante dice quale livello è in uso e su quale scheda.
- **alta**: risoluzione fino a quella nativa dello schermo.
- **bassa**: risoluzione 1×.

Luci, ombre morbide e riflessi sono gli stessi nei due livelli.

In tutti i casi la risoluzione della scena 3D si adatta da sola per tenere i 60 fps: se la scheda non regge scende a passi di 0,1 (fino a 0,65) e risale quando può. L'interfaccia resta sempre nitida. La scelta è ricordata tra una sessione e l'altra.

Dettagli in [rendering-e-prestazioni.md](rendering-e-prestazioni.md).

## 8. Suoni

In missione gli spari, le esplosioni, i colpi su corazza e cemento, i passi del pilota e dei mech, le armi da fanteria, il corpo a corpo, i portelli, l'elicottero e il lavoro dell'officina (fondo, martelli, cricchetti, saldatrici, trapani, avvitatore) sono **registrazioni vere** con licenza libera (CC0 e CC BY, autori e fonti in `src/assets/sounds/CREDITS.md`), con un po' di variazione a ogni colpo. Tutto il resto, e ogni suono che non ha un file, è sintetizzato al momento: gli spari di ogni tipo d'arma, i colpi sul bersaglio d'acciaio, sulla corazza e sul cemento, i passi con il ronzio dei servomotori, il generatore del mecha al minimo durante il collaudo e a regime con i motori accesi, il bersaglio e il mecha che crollano. In hangar il generatore tace e si sente lavorare.

Il suono arriva dalla direzione in cui sta la sua sorgente rispetto alla camera, e si allontana con lei. Il tasto `A` lo accende e lo spegne, il volume è in **Opzioni** (`P`); la scelta è ricordata.

## 9. Scheda del mecha

`D` o **Scheda** apre la pagina del mecha selezionato; `D` o `Esc` la chiude. Durante un collaudo non si apre.

- **Profilo**: codice di serie, designazione, dottrina d'impiego, punti di forza e limiti. I sei mecha di fabbrica hanno un profilo scritto; una build modificata ne ha uno ricavato dai moduli e dagli avvisi.
- **Qualità di combattimento**, da 0 a 100: potenza di fuoco (danni al secondo di tutte le armi), gittata, protezione, tenuta, controllo del rinculo, mobilità, autonomia. Sotto ogni barra c'è la cifra da cui viene.
- **Caratteristiche tecniche**, **armamento** per attacco (quelli vuoti in rosso) e un **prospetto** quotato con altezza, quota dell'anca e larghezza d'appoggio.
- **Distinta di costruzione**: materiali totali e per modulo, ore di lavoro, fasi d'officina e giorni con una squadra di otto tecnici su due turni.

## 10. Azienda: tempo, materiali, produzione, prestiti

La seconda barra in alto mostra la **data simulata** (un giorno ogni due minuti, sempre alla stessa velocità; il pulsante *Avanti di 12 ore* porta il tempo avanti di mezza giornata simulata, compiendo lavori e scadenze lungo il tragitto), i crediti, i cinque materiali, la reputazione e il livello d'accesso. A destra apre i pannelli **Mercato**, **Officina**, **Prestiti** e **Licenze**; `Esc` li chiude.

- **Montare un modulo**: dall'arsenale. Se è in magazzino si monta subito. Altrimenti va **prodotto**: la scheda dice tempo e costo della manodopera; servono i materiali della sua distinta e il livello d'accesso. Quando è pronto si monta da solo sul mecha per cui l'hai ordinato. Un modulo smontato torna in magazzino.
- **Ripristina** e **Carica** funzionano solo se i pezzi che mancano al mecha sono in magazzino.
- **Mercato**: ordini di materiali con i giorni di consegna del fornitore.
- **Prestiti**: tre aziende prestano lotti di materiali, da restituire in crediti con un sovrapprezzo entro una scadenza. Un insoluto costa 20 punti di reputazione e chiude il credito per 30 giorni.
- **Licenze e collaudi**: all'inizio si producono solo moduli di tier I e II. Ogni missione costa 12.000 cr; è **certificata** se si chiude con successo, senza espulsione e senza avvisi critici nella build, e paga crediti, materiali e reputazione. Un'espulsione, un pilota caduto o una ritirata restano nel registro come collaudo bocciato. Due mecha di livello 2 certificati in baie diverse e 30 missioni superate danno l'accesso di livello 3; tre di livello 3 e 90 missioni il livello 4; i moduli Titan chiedono anche reputazione 60 e 180 missioni superate.

### Recupero, officina e rottamazione

1. Dopo un'**espulsione** (o un pilota caduto, o una ritirata) parte la squadra di recupero: il mech arriva in officina dopo 8 ore simulate. Un mech che torna con dei danni senza espulsione rientra in elicottero in 2 ore. Nel frattempo la piattaforma è vuota.
2. In **Officina → Mech danneggiati** c'è la perizia: per ogni pezzo la salute e l'intervento. Sopra il 15% si **ripara**, con materiali e ore proporzionali al danno. Sotto si **ricicla e si sostituisce**, con il ricambio dal magazzino se c'è, altrimenti prodotto da zero.
3. **Ripara** consuma materiali e manodopera; i rottami riciclati entrano subito nel conto. Finito il lavoro il mech torna operativo.
4. **Rottama e ricicla** recupera una parte dei materiali di tutto il mech, di più per i pezzi sani. La baia resta **vuota**: si può **ricostruire** lo stesso mech con tutta la sua distinta, oppure comprarne uno.
5. **Al banco** (dalla perizia, o **Banco** nella schermata del mech) aggiusti un pezzo con le tue mani: costa solo i materiali, senza ore né manodopera.

#### Il banco di riparazione

Davanti hai la centralina del modulo, dietro il pezzo vero sul cavalletto. Più il pezzo è rovinato, più guasti ci sono: alcuni si vedono, altri no.

1. **Cacciavite** (`1`): togli le quattro viti e il coperchio si alza.
2. **Tester** (`2`): misura i componenti sospetti. Un guasto nascosto non si può toccare finché non l'hai misurato.
3. **Pinze** (`3`): estrai il pezzo bruciato, inserisci il ricambio, riattacca i cavi staccati.
4. **Saldatore** (`4`): fissa condensatori e circuiti nuovi, ricuci le piste interrotte. I fusibili entrano a incastro.
5. **Dai corrente** (`Invio`): se resta un guasto fa un corto e te ne mostra uno; se è tutto a posto gli impulsi corrono sulle piste, il pezzo si muove ed è riparato.

Trascinando ti sporgi di lato. I componenti si possono scegliere anche dall'elenco a destra, da tastiera. Su un modulo sano il banco è un'esercitazione: i guasti sono finti e non consumi nulla. I pezzi sotto il 15% li può solo sostituire l'officina.

![Perizia in officina](assets/officina.jpg)

*La perizia di un mech espulso: pezzi da riparare e pezzi da riciclare e sostituire, con i due preventivi.*

Finché il mech è in recupero, in perizia o in riparazione non parte in missione e non cambia pezzi; la scheda *Missione* dice perché e porta all'officina.

### Piloti

Ogni mech ha un pilota. **Elio Maran «Brace»** è della casa: guida ogni mech a cui non ne hai assegnato un altro, e non costa niente. Gli altri otto si ingaggiano dal pannello **Piloti** e si assegnano lì o dalla schermata del mech; un pilota guida un mech solo.

- Ogni pilota migliora **danno, corazza, sensori e ricarica** del mech che guida, un punto e mezzo per cento a livello. La **specialità** raddoppia una voce: assalto il danno, difesa la corazza, ricognizione i sensori, tecnico la ricarica.
- Dal livello 3 rende di più gli scudi, dal 5 il reattore, dal 7 i caricatori; al livello 10 è un asso, con un quarto in più su tutto.
- Tre arrivano già esperti e costano di più: **Sunniva Aas «Brina»** (ricognizione, livello 6) e **Ivo Brandt «Incudine»** (assalto, livello 7) portano la corazza da fanteria pesante, l'**Unità A-3 «Argo»** (tecnico, livello 6) è un androide. Ognuno si riconosce dai colori, accanto al mech e in cabina.
- L'**esperienza** si fa in missione: conta chi vince, chi abbatte e chi rientra. Un turno al **simulatore** costa 45.000 cr e porta fino al livello 6; oltre serve il campo.

### Potenziamenti

Dal pannello **Potenziamenti**, o dalla scheda *Potenzia* del mech, ogni modello di pezzo sale dal livello 1 al 6. Un livello costa crediti, materiali e ore d'officina, sempre di più; a lavoro finito vale per tutti gli esemplari di quel modello, montati o in magazzino. Le armi guadagnano danno a ogni livello (gli scudi punti), telai e braccia corazza, le gambe portata, i reattori potenza, l'elettronica portata dei sensori. Gli ostili restano di serie.

### Droni di scorta

Tre modelli, uno per mech, dal pannello **Droni**: **Picchio** ripara la struttura quando nessuno ti colpisce da qualche secondo, **Vespa** spara da solo sull'ostile agganciato o appena colpito, **Scudiero** ricarica gli scudi montati. Il drone vola accanto al mech per tutta la missione.

### Nave appoggio

La **Meridiana** resta in quota sopra il quartiere. Ogni colpo che metti a segno riempie la barra «Nave appoggio» in alto sulla plancia; a barra piena aggancia un ostile e premi `B`: dopo tre secondi arriva una salva di granate nel raggio di una ventina di metri. Le granate non distinguono: se sei addosso al bersaglio le prendi anche tu. Dal pannello **Nave appoggio** si porta fino al livello 4: più granate, più danno, carica più corta.

### Caccia

Negli scontri, ogni minuto o poco più, tre caccia attraversano il campo in fila a bassa quota: li senti arrivare e lasciano una scia scura. Se la pattuglia è **alleata** sgancia razzi a ricerca sugli ostili vicini. Se è **ostile**, più spesso alle difficoltà alte, la plancia avvisa in rosso e i razzi cadono sul punto in cui ti trovi quando sganciano: hai qualche secondo per spostarti. Al collaudo non passano.

### Catalogo mech

**Catalogo mech** elenca cinque modelli completi di tre aziende (Meridian Dynamics, Ferrum Atlas, Korvax Heavy Industries), con livello, giorni di consegna e prezzo. Si paga all'ordine; il mech arriva montato nella **baia selezionata** in alto, e quello che c'era torna smontato in magazzino, o si rottama se è danneggiato. Se nella baia è in corso un lavoro la consegna aspetta. Non servono materiali né livelli d'accesso, ma costa più che costruirlo. Il Titan si vende solo a chi ha la licenza Titan e va nella baia Titan.

### Vendere un mech

In cima a **Catalogo mech** ci sono le tre offerte migliori per il mech della baia selezionata. Un clic e una conferma: i crediti arrivano subito, il mech parte con tutte le sue armi e la baia resta vuota (si può ricostruire in officina con gli stessi pezzi). Le offerte salgono con la reputazione, dall'80% del costo di produzione al costo pieno: comprare o costruire per rivendere non rende. Non si vende un mech in missione, danneggiato o in officina, né l'ultimo rimasto.

### Progetti 3D della tua azienda

In **Progetti 3D** si importano armi e mech disegnati altrove, da un file GLB, GLTF, FBX, OBJ o STL (un file solo, fino a 150 MB e 300.000 triangoli). Un CAD in STEP o IGES va prima esportato in STL o GLB.

1. **Scegli un file 3D** e di' se è un mech intero o un'arma.
2. Scegli il modello di serie che gli dà le **prestazioni**: la forma è quella del file, corazza, peso, potenza e costo sono quelli del modello scelto.
3. Gira il modello finché guarda dalla parte della freccia. Per un mech regola l'altezza delle anche e la larghezza delle gambe finché cosce, stinchi e piedi prendono i colori giusti. Cingoli, ruote e zampe particolari: **Corpo unico**, che si sposta senza piegarsi.
4. **Importa**. Il mech si ordina dal Catalogo al costo di produzione e arriva in un giorno; l'arma si produce e si monta dall'arsenale.

I file restano su questo computer: non seguono una partita esportata, e in squadra gli altri vedono il modello di serie. Dove il progetto manca, il mech torna alla forma di fabbrica della sua baia.

### Verniciatura

Cambiare livrea nella scheda *Build* è un lavoro d'officina: il costo e le ore dipendono dalla massa del mech (circa 6 ore più un'ora per tonnellata). Durante la verniciatura il mech non parte e non cambia pezzi. Le armi tengono la finitura di fabbrica.

## 11. Opzioni e salvataggi

**Opzioni** (tasto `P` o pulsante nella striscia in basso) ha due schede. In missione mostra solo la seconda e mette in pausa, tranne che in squadra con altri collaboratori.

- **Partite**: salva la partita in corso con un nome, la ricarica, la esporta in un file o ne importa uno. Sono file nella cartella dati dell'app (`partite`). A ogni avvio, e prima di caricare, importare o ricominciare, l'app tiene una copia automatica; restano le ultime cinque. In più la partita in corso si riscrive nel file *Ultima sessione* ogni due minuti, quando chiudi il simulatore e prima di installare un aggiornamento. Se all'avvio la memoria interna dell'app è vuota, la partita riparte da sola dal file più recente.
- **Video, audio e comandi**: schermo intero (`F11`, funziona da qualunque schermata; nell'anteprima del browser non c'è), campo visivo da 60° a 110°, ombre sì/no (spente costano meno alla scheda video), volume generale e tre volumi separati (effetti, ambiente, allarmi), sensibilità dello sguardo, asse verticale invertito per mouse e levetta, tasti di missione. Un tasto già usato da un'altra azione si scambia con il suo. In fondo la riga **Percorso guidato** con *Rivedi dall'inizio*.
- **Nome dell'hangar**: alla prima partenza il simulatore chiede come si chiama il tuo hangar (al massimo 20 caratteri). Il nome compare in alto e sull'insegna del portone. *Senza nome* lascia tutto com'è; si cambia in *Opzioni* → *Partite*, e resta lo stesso cambiando partita.
- **Primo avvio guidato**: al primo avvio, dopo la copertina e quando la licenza non blocca, una scheda in basso a sinistra con un anello attorno al controllo da usare guida in sei passi, dalla scelta di una baia al rientro dal collaudo. I passi si segnano da soli quando compi l'azione; *Salta il percorso* lo chiude per sempre.
- **Se qualcosa va storto**: una schermata di errore spiega cosa è successo, con *Riprova* e *Copia il rapporto* (senza il tuo nome utente nei percorsi); gli errori vanno anche nel file `errori.log` nella cartella dati. Vedi [troubleshooting](troubleshooting.md#errori-e-registro).
- **Gamepad**: levetta sinistra marcia e virata, destra sguardo, grilletto destro fuoco, sinistro tutte le armi, dorsali cambio arma, A ripara, B sgancia, Y vista, Start opzioni.

Pulsanti della scheda *Build*:

- **Salva** scrive il loadout della baia su questo computer (`localStorage`, chiave `aegis.mechbay.builds.v1`).
- **Carica** ripristina l'ultimo loadout salvato per la baia attiva, dopo aver verificato che telaio, gambe e reattore esistano.
- **Ripristina** riporta la baia alla configurazione di fabbrica. Né *Ripristina* né *Carica* cambiano la livrea: è un lavoro d'officina.
- Lo stato delle baie e la baia attiva si salvano da soli (`aegis-hangar-state-v1`), come lo stato dell'azienda (`aegis.mechbay.company.v1`).
- Alla riapertura l'app è in hangar: una missione in corso non si riprende. Mech danneggiati, lavori d'officina e acquisti in arrivo restano salvati con l'azienda.

## 12. Comportamenti da conoscere

- **Una sola missione alla volta**, con il mech della baia aperta.
- **In missione la tastiera è del pilota**: i numeri scelgono le armi, non le baie. Restano attivi solo `Esc`, `T`, `H`, `Q` e `P`.
- **Modifiche bloccate in missione**: niente installazioni, smontaggi o caricamenti.
- **Gli ostili non barano**: sparano solo se ti vedono e con la linea di tiro libera, e perdono le tue tracce dopo qualche secondo dietro un palazzo. Non correggono il vento.
- **Finestra che perde il fuoco**: da soli la missione va in pausa; in squadra continua.

## 13. Problemi rapidi

| Sintomo | Soluzione |
| --- | --- |
| fps bassi | `Q` fino a *bassa*; chiudi altri programmi che usano la scheda video |
| Immagine 3D sgranata | la risoluzione adattiva è scesa: vedi sopra. Il suggerimento sul pulsante Qualità dice quale scheda video è in uso: con due schede deve essere quella dedicata |
| Il mecha si ribalta subito | È una build instabile: controlla carico, equilibrio e stabilità |
| I colpi non arrivano | Mira più in alto per la caduta e controvento; guarda le tacche del reticolo |
| `T` non parte | Il mech è in officina o la baia è vuota: la scheda *Missione* dice perché |
| Il mouse non muove lo sguardo | Fai clic sulla scena per prenderlo |
| I tasti non rispondono | Il cursore è in un campo di testo: clic fuori o `Esc` |
| Non carica la build | Serve prima un salvataggio per quella baia |
| Non trovo un modulo | L'arsenale mostra solo la classe della baia aperta |

Altri casi in [troubleshooting.md](troubleshooting.md).

![Guida a schermo intero](assets/help.jpg)

*La guida `H`: i passi operativi, le scorciatoie, i comandi del pilota e quelli della camera.*
