<div align="center">

# Mech Simulator

Officina, montaggio e missioni di mech bipedi con fisica reale

Electron 45 · React 18 · Three.js 0.170 · React Three Fiber 8 · Rapier 1.5 · TypeScript 5.6

**[Scarica per Windows](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/Mech-Simulator-Setup.exe)** · [versione portatile](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/Mech-Simulator-Portable.exe)

**macOS:** [Mac con processore Apple](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/Mech-Simulator-mac-arm64.dmg) · [Mac Intel](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/Mech-Simulator-mac-x64.dmg) · **Linux:** [AppImage](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases/latest/download/Mech-Simulator.AppImage) · [tutte le versioni](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases/releases)

</div>

> **Windows** 10 o 11 a 64 bit. I file non sono firmati: se compare «PC protetto da Windows», scegli *Ulteriori informazioni* e poi *Esegui comunque*.
>
> **macOS** 12 o successivo. L'app non è firmata da uno sviluppatore Apple: al primo avvio macOS la blocca. Apri *Impostazioni di Sistema → Privacy e sicurezza* e scegli *Apri comunque*, oppure da Terminale `xattr -dr com.apple.quarantine "/Applications/Mech Simulator.app"`.
>
> **Linux** a 64 bit. Rendi eseguibile il file (`chmod +x Mech-Simulator.AppImage`) e avvialo; su alcune distribuzioni serve `libfuse2`.
>
> Il simulatore installato su Windows e l'AppImage si tengono aggiornati da soli: quando esce una versione nuova la scaricano e ti avvisano. La versione portatile e quella per macOS avvisano soltanto.

![Panoramica dell'hangar](docs/assets/overview.jpg)

> **English.** Mech Simulator is a 3D desktop app (Electron, React Three Fiber, Rapier physics)
> where you assemble, inspect and pilot a bipedal mech built in a military workshop. Every change
> to chassis, legs, arms, reactor and weapons affects mass, power, centre of mass and stability:
> an overloaded build can actually tip over in the hangar; in the field guided driving keeps it upright.
> Download it above, or run it from source with `npm install` and `npm run dev`.

Mech Simulator è un'applicazione desktop 3D in cui si monta, si controlla e si porta in missione un mech bipede costruito dentro un'officina militare. Sei baie indipendenti (cinque camminatori standard in prima fila e un **Titan** al centro, dietro di loro), 58 moduli, sei livree e una simulazione fisica reale: ogni modifica a telaio, gambe, braccia, reattore, elettronica e armamento cambia massa, potenza, baricentro, stabilità e comportamento in collaudo.

L'obiettivo è rendere leggibile il rapporto causa/effetto tra progetto e fisica: una build sovraccarica o sbilanciata può davvero ribaltarsi in hangar; in missione la guida diretta la tiene in piedi.

---

## Indice

- [Caratteristiche](#caratteristiche)
- [Avvio rapido](#avvio-rapido)
- [Comandi](#comandi)
- [Struttura del progetto](#struttura-del-progetto)
- [Come funziona in 60 secondi](#come-funziona-in-60-secondi)
- [Documentazione](#documentazione)
- [Requisiti](#requisiti)
- [Stato del progetto e limiti noti](#stato-del-progetto-e-limiti-noti)
- [Licenza](#licenza)

---

## Caratteristiche

### Hangar e presentazione
- **6 baie**: cinque standard a ferro di cavallo (`01`–`05`) attorno alla **baia Titan** (`T`), al centro e più indietro. Ogni baia ha la sua piattaforma; le informazioni sul mecha stanno nella sua **scheda**, non nell'hangar.
- Il **Titan** è una classe a sé: 1,6 volte la scala degli altri, quasi 29 metri, moduli dedicati.
- **Bipedi e un quadrupede**: i mech camminano su due gambe, con articolazioni e piedi dei loro modelli; ARACHNE Q-4 trotta su quattro zampe a X, con le diagonali che si muovono insieme.
- **Armi componibili**: ogni arma è montata con i pezzi di un kit (castello, canna, bocca, alimentazione, ottica) che si agganciano tutti fra loro; un'arma nuova è una riga di catalogo.
- **Una faccia per ogni scafo**: la cabina sta sul muso, sotto le armi dorsali, ed è nel modello. È lì che sta la camera in prima persona.
- **Macchine da lavoro, non giocattoli**: la vernice si scrosta a scaglie sugli spigoli fino all'acciaio, gli snodi sono unti, le gambe infangate. Scritte di servizio, numero di reparto, taniche e telo arrotolato, diversi sui due lati. I materiali e le animazioni sono spiegati nella [guida ai mech](docs/guida-mech.md).
- **Mech modellati per il simulatore**: quattordici modelli originali (fortezza, elicottero su zampe, cavaliere, ricognitore, contraerea, corazzata a vapore, granchio a quattro zampe, Tempra T-1, Araldo A-6, Medusa M-8, Demolitore D-9, Falcata F-7, Scorpione S-4 e Grifone G-8), divisi nei pezzi del rig: le gambe camminano con la cinematica inversa e su ogni attacco si vede l'arma montata.
- **Peso vero**: aperta una baia il mech si accende, cede sulle gambe e si rialza; respira, calibra le armi, sfiata vapore. Quando gira, il busto parte dopo il bacino e si assesta con un rimbalzo.
- **Mech alti come palazzi**: i leggeri 11–12 metri, medi e pesanti 15–18, il Titan quasi 29. Attorno ai piedi lavorano operai a grandezza vera, con tute e caschi di sei colori, fra ponteggi, autotreni e piazzali di container: un uomo arriva alla caviglia di un mech.
- **Idraulica che lavora**: i martinetti delle gambe si allungano e si accorciano a ogni passo. Ogni piede resta piantato nel suo punto finché non fa un passo vero: avanti, indietro, di lato o girando sul posto. Gira prima il busto, poi le gambe lo raggiungono e le armi puntano.
- **Componenti vivi**: radar che girano, ventole del vano motore che salgono di giri, sensori che brandeggiano, spie verdi che respirano e ambra che lampeggiano, e ogni tanto un connettore dell'elettronica, del vano motore o della cabina che **scarica scintille** con uno schiocco. In missione le scintille aumentano con i danni.
- **Armi con la loro finitura** di fabbrica (grafite, ceramica, verde militare, cerakote, acciaio azzurrato), qualunque sia la livrea del mech. Riverniciare un mech è un **lavoro d'officina**: costa crediti e ore, durante le quali il mech resta fermo.
- **Mech e armi separati**: il mecha è la macchina, le armi un catalogo a parte che si monta su interfacce d'attacco standard (flangia bullonata, innesto rapido, connettore, tubi idraulici), sempre visibili anche vuote. Un mecha senza nessuna arma mostra davanti allo scafo un segnale olografico rosso di divieto.
- **Dettaglio meccanico**: portelli d'ispezione, file di rivetti, fasci idraulici, tubi lungo le gambe; sulle armi freni di bocca, alette di raffreddamento, tamburi e nastri di munizioni, telemetri, culatte e adattatori d'attacco.
- **Stazione Mech Simulator** attorno al capannone: il portone del Titan è aperto sul piazzale, con le piattaforme d'atterraggio e le navette da sbarco, la torre di controllo con il radar, due hangar gemelli con i pannelli solari, i portali di montaggio, l'arena di prova, la centrale a fusione con le torri di raffreddamento, la monorotaia sopraelevata, il muro di cinta e le montagne.
- **Capannone di 210 × 265 m, alto 56 m**: capriate, condotte, un carroponte che sposta turbine sopra il Titan, bracci robot che saldano, ventilatori e lampeggianti, torri ombelicali accanto alle baie e container impilati lungo le pareti.
- **Sei sagome diverse**: scafi a scatola smussata, a goccia, a cupola, a tamburo e a cittadella, gambe carenate in modo diverso per modulo, lamiere curve dove serve.
- **Materiali consumati**: sui mecha vernice con sporco che cola, graffi, giunti fra le lamiere e rivetti; acciaio nudo per perni e steli dei pistoni. Pavimento in cemento con macchie d'olio, segni di pneumatici e crepe; oggetti dell'officina sporchi sui bordi e alla base.
- Luce delle lampade a campana, una pozza per baia, ombre morbide e riflessi sul metallo. Tone mapping AgX, colori spenti come in fotografia. Niente bagliori, niente post-processing.
- L'app si apre sulla **panoramica** con tutti e sei i mecha schierati; scegliendo una baia compaiono i pannelli di lavoro.
- **Vista baia** di tre quarti con transizioni interpolate da `camera-controls`.
- **Barra del titolo integrata**: niente barra di sistema, i pulsanti della finestra stanno nella barra superiore scura (a destra su Windows e Linux, a sinistra su macOS), che si trascina per spostare la finestra.

![La baia Titan](docs/assets/titan.jpg)

### Assemblaggio
- **102 moduli**: 86 di classe standard (21 telai, 20 gambe a due o quattro zampe, 18 braccia, 19 armi, 4 reattori, 4 elettroniche) e 16 di classe Titan (2 telai, 2 gambe, 2 braccia, 6 armi, 2 reattori, 2 elettroniche). L'arsenale mostra solo i moduli della classe della baia.
- **Anteprime 3D**: ogni scheda dell'arsenale, del montaggio, della scheda del mech, del catalogo e dell'officina mostra il pezzo o il mech veri, fotografati dal modello 3D. Anche i cinque materiali hanno la loro immagine (lamiere e trave, lingotti, scheda elettronica, cilindro idraulico, celle).
- **Elettronica di bordo**: sesto modulo, con radar, telemetro laser, stabilizzazione delle armi, guerra elettronica e collegamento dati. In missione decide fin dove vedi gli ostili, quanto è esatta la distanza letta, quanto disperdono i colpi in marcia e quanto sbagliano la mira gli ostili.
- **6 livree** opache: grigio canna di fucile, bianco artico, rosso ossido, verde oliva, nero opaco, sabbia.
- Equipaggiamento con **clic** o **drag & drop** su uno dei quattro hardpoint (`leftShoulder`, `rightShoulder`, `leftHand`, `rightHand`).
- Nominativo personalizzabile, costo build, salvataggio/caricamento locale e reset di fabbrica.
- Blocchi di sicurezza: nessuna modifica mentre il collaudo è in corso.

### Diagnostica
- Massa totale e **carico strutturale** rispetto al limite delle gambe.
- **Bilancio energetico** (consumo vs. produzione del reattore).
- **Centro di massa** calcolato sui componenti reali.
- **Stabilità** ed **equilibrio**, con avvisi su tre livelli di gravità.
- Riepilogo di corazza, rinculo cumulato, altezza e numero di moduli.
- Registro operativo e notifiche.

### Collaboratori
- Fino a **quattro piloti nella stessa missione**, con una stanza e un codice di sei caratteri: stessi ostili, stessi edifici, stesso esito, ognuno con il mech e la paga della propria azienda.
- Serve la connessione a Internet: il server delle stanze (`server/`) è su Cloudflare, non salva nulla e non tiene registri. Da soli l'app non ne ha bisogno. Vedi [manuale](docs/manuale-operativo.md#collaboratori) e [architettura](docs/architettura.md).

### Primo avvio e errori
- **Un hangar a tuo nome**: alla prima partenza scegli come si chiama; il nome sta in alto e sull'insegna del portone.
- **Percorso guidato di sei passi** al primo avvio, saltabile e richiamabile dalle Opzioni (`P`): dalla scelta di una baia al rientro dal collaudo, con un anello attorno al controllo da usare.
- **Opzioni** (`P`): schermo intero (`F11`), campo visivo, ombre, volumi di effetti, ambiente e allarmi, asse verticale invertito, tasti di missione.
- **Errori**: una schermata spiega cosa è successo, con «Riprova» e «Copia il rapporto» (senza dati personali); gli errori finiscono nel registro `errori.log` e la finestra riparte dopo un crash. Vedi [docs/troubleshooting.md](docs/troubleshooting.md#errori-e-registro).

### Collaudo fisico
- Simulazione **Rapier** con passo fisso a 60 Hz e loop indipendente dal frame rate.
- Massa, baricentro e inerzia dal **modello delle masse** di catalogo, senza densità arbitrarie.
- **Sospensioni attive** sulle gambe: un raggio per punto di appoggio, molla-smorzatore, attrito e controllo d'assetto entro i limiti degli attuatori.
- Braccia su **giunti rotoidali con servo** che cedono al rinculo e tornano in mira.
- **Rinculo reale**: quantità di moto del proiettile applicata alla volata.
- Nessuna caduta forzata: una build cede o si ribalta solo se la fisica lo comporta.
- Proiettili con gravità, vento e **raycast contro i collider reali** (nessun tunnelling anche a frame bassi).
- Traccianti, vampe di volata, scintille e scuotimento della camera.

### Missione sul campo

![Scontro in terza persona](docs/assets/terza-persona.jpg)

- Al rientro un **rapporto** mostra com'è andata; resta nello **storico** delle missioni, salvato con la partita.

- **Due partenze**: «Al combattimento», dall'hangar, è la battaglia contro mech ostili; «Collaudo», dalla schermata di ogni mech, è la pratica con quel mech.
- Alla partenza **quattro elicotteri da trasporto a due rotori** portano il mech appeso, un cavo ciascuno, sopra un quartiere semidistrutto di **1,6 × 1,6 km** e lo sgancia sulla piazzola.
- Si guida il mech **in prima o in terza persona** (`V`, o il pulsante in alto): `W`/`S` avanti e indietro, `A`/`D` passo laterale, le frecce `←`/`→` virano, e il mouse muove lo sguardo: **scafo e gambe si girano verso dove guardi**. Un bipede arriva a una **settantina di km/h**, meno se carico o danneggiato. La velocità massima dipende dal carico e dai danni; accelerazione, frenata e virata non cambiano con la massa, e il mech non cade mentre lo guidi (i limiti di ribaltamento, calcolati dall'appoggio dei piedi e dall'altezza del baricentro, valgono in hangar).
- **Pilota automatico e lancio**: `G` lascia il mech al computer, che cerca l'ostile più vicino e spara da solo; `Z` lancia il pilota col paracadute, che resta a terra a piedi mentre il mech combatte. Vicino al mech `Z` riporta a bordo.
- **A piedi** il pilota ha una carabina (clic per sparare, `R` per ricaricare) e una salute sua: i colpi dei mech lo uccidono in fretta, anche di striscio, e gli ostili mirano a lui quando è più vicino del mech. `V` lo mostra in terza persona.
- **Visiera che riconosce i nemici** nel mech, alla guida e a piedi: riquadri su mech, carri, soldati e postazioni con nome, distanza e salute, aggancio con `E` e punto d'anticipo. `K` mostra i **tasti** del posto in cui sei.
- **Mezzi da guidare**: fuoristrada, carri armati e un caccia, con forze vere (gomme, cingoli, portanza e stallo), corazza e armi proprie; si sale con `Z`, con l'animazione in prima e in terza persona. Il **paracadute** è una vela che si pilota e sente il vento.
- **Palazzi veri da vicino**: finestre con il loro vano, infissi, balconi, impianti sui tetti, mitragliatrici e cannoni appostati che il nemico usa e che si possono distruggere.
- **Soldati e carri** combattono accanto ai mech: alleati vicino al pilota, nemici che avanzano dagli ingressi degli ostili. Mirano all'ostile più vicino, aggirano i palazzi e sparano carabine e granate.
- **Combattimento**: il mirino conferma i colpi a segno, un arco rosso dice da dove ti sparano, una scheda mostra distanza e integrità dell'ostile inquadrato. Gli ostili vacillano quando li colpisci, fumano quando sono malridotti e, sotto il 42%, si coprono e si ritirano. Con `C` lanci i **fumogeni**: attraverso la cortina non vede nessuno.
- **Orizzonte**: oltre il quartiere la città continua con torri, gru e colonne di fumo fino alle colline, sotto un cielo di nuvole. La torre televisiva e la centrale servono a orientarsi.
- **Mira manuale con calcolatore di tiro**: le armi puntano dove guarda il pilota, non sul nemico. I servocomandi compensano la caduta dei colpi e, quando la canna è entro 8° dalla linea di tiro, il calcolatore corregge l'ultimo grado: il colpo va sul mirino se la linea è libera. Il **vento** cambia direzione e forza durante la missione e devia i colpi, i missili più dei proiettili.
- **Missili veri**: escono lenti dal tubo, accendono il motore, accelerano fino a 140 m/s, si dirigono sul punto mirato e lasciano una **scia di fumo** chiaro con la fiammata del motore. Volano fino a 9 secondi. Le gittate delle armi vanno da 220 a 450 m (480 per l'obice Titan).
- **Plancia**: bussola con rotta e marcatori, vento, minimappa con edifici, depositi e ostili avvistati, integrità per zona, armi con munizioni e stato.
- **Città piena di mezzi veri**: auto e furgoni abbandonati in strada, autotreni attorno all'hangar, carri armati a cuscino d'aria fermi nei depositi e droni di scorta con il loro modello, modelli originali del progetto.
- **Mech speciali** fra gli ostili, in collaudo e in battaglia: il ragno a quattro zampe e i sei d'assalto (Araldo, Medusa, Demolitore, Falcata, Scorpione, Grifone), estratti a sorte. Si combattono, e con `Z` si possono rubare e guidare.
- **Collaudo** con 17 bersagli piccoli, fissi e su rotaia, e due mech da addestramento. Tre battaglie: **Scontro**, con tre mech ostili guidati dal computer; **Resistenza**, tre ondate di ostili sempre più numerose; **Incursione**, tre edifici da demolire mentre gli ostili li difendono. Gli ostili pattugliano le strade, ti cercano, tengono la distanza e sparano solo se ti vedono. Non correggono il vento. Arrivano **appesi agli elicotteri**, che poi si allontanano sbiadendo nella foschia.
- **Danni per zona**: struttura, nucleo, serbatoio, gambe e braccia. Un serbatoio perforato perde integrità da solo, un nucleo colpito toglie potenza alle armi a energia, gambe danneggiate rallentano. Le armi si **danneggiano, si inceppano o si distruggono**.
- **Munizioni limitate**: si sceglie il carico prima di partire (25–100%). Ogni colpo pesa e la massa entra nella fisica. Si ricarica solo fermandosi su uno dei **tre depositi**, due volte ciascuno.
- Il rischio lo decide il pilota: sotto il **15% di integrità** la plancia avvisa, ma l'**espulsione** scatta da sola solo a integrità zero. In prima persona, con il seggiolino a razzo, il paracadute e l'elicottero di recupero. Un telaio a terra si rialza da solo.
- **Cabina vera**: in prima persona si sta seduti in un abitacolo 3D, con le mani sulle cloche. Davanti c'è solo il vetro, dalla testa ai piedi; schermi e quadranti stanno sui braccioli. Le spie si accendono con i guasti, il vetro si crepa e sotto il 30% di integrità suona l'**allarme** con le luci rosse. Nella vista esterna (`V`) gli stessi strumenti tornano a schermo.
- **Barra di missione** al posto di baie e materiali: munizioni per tipo, batteria, carburante, lamiere e bulloni.
- **Carburante e batteria**: il reattore consuma carburante e ricarica la batteria; le armi a energia e l'elettronica vanno a batteria. A serbatoio vuoto si va a batteria, a batteria scarica il mech si ferma. Si fa il pieno ai depositi.
- **Riparazioni in campo**: tenendo `R` da fermi, una lamiera e otto bulloni rimettono a posto la zona più colpita (il serbatoio si tappa).
- **Armi che saltano**: un'arma colpita, tua o dell'ostile, molto probabilmente si stacca e cade a terra o smette di funzionare. Un ostile disarmato si ritira.
- **Armi che scaldano**: ogni colpo scalda la canna; oltre il surriscaldamento ogni colpo la danneggia e alla fine **si fonde**. `X` **sgancia** l'arma selezionata, che cade a terra.
- **Banco di riparazione 3D**: la centralina del pezzo danneggiato aperta davanti a te, con fusibili, condensatori, circuiti, cavi e piste da misurare, cambiare e saldare a mano.
- **Distruzione**: palazzi, auto, container e la torre si danneggiano con i colpi, con le esplosioni nel loro raggio e camminandoci contro. I palazzi perdono i piani alti a pezzi e poi crollano in un cumulo di macerie, con polvere e detriti; crollati, ci si passa sopra. Le esplosioni lanciano schegge di cemento, i relitti e alcuni palazzi bruciano con fiamme e colonne di fumo spinte dal vento.
- **Cielo fisico** con il sole dove sta la luce delle ombre, foschia che sfuma i palazzi lontani, riflessi del cielo sul metallo, ombre del sole su un riquadro di circa 110 m attorno al mech.
- **Suoni**: in missione il generatore e il ronzio dei motori delle gambe seguono il mech e salgono con la velocità; a ogni passo il tonfo, l'olio negli ammortizzatori e il fine corsa; urti contro i muri, esplosioni, crolli, l'arma che si sgancia e il metallo che fonde. La cabina sobbalza a ogni passo.

### Scheda del mecha
- Tasto `D` o pulsante **Scheda**: una pagina per il mecha selezionato, fuori dalla scena.
- Profilo con codice di serie, dottrina d'impiego, punti di forza e limiti.
- **Qualità di combattimento** da 0 a 100 ricavate dai moduli: potenza di fuoco, gittata, protezione, tenuta, controllo del rinculo, mobilità, autonomia.
- Caratteristiche tecniche, armamento per attacco e prospetto quotato.
- **Distinta di costruzione**: materiali per modulo, ore di lavoro, fasi d'officina e giorni con una squadra di otto tecnici.

### Azienda e progressione
- **Vista dell'hangar**: attorno ai mech stanno Officina, Potenziamenti, Mercato, Catalogo, Progetti 3D, Piloti, Droni, Nave appoggio e Missioni, ognuno con il suo stato; in basso la fila dei mech e la partenza. Un clic su un mech apre la sua **schermata**: lui da solo con il pilota accanto, valori a sinistra, armi, build, potenziamenti e missione a destra.
- **Piloti**: nove, di quattro specialità (assalto, difesa, ricognizione, tecnico); due in corazza pesante e un androide. Fanno esperienza in missione o al simulatore e migliorano danno, corazza, sensori e ricarica del mech che guidano, fino al livello 10.
- **Potenziamenti**: ogni modello di pezzo sale fino al livello 6 con crediti, materiali e ore d'officina.
- **Droni di scorta** (riparazione, armato, scudi) e **nave appoggio**, che a carica piena mette una salva sull'ostile agganciato (`B`).
- Seconda barra in alto: **data simulata** (un giorno ogni due minuti, sempre alla stessa velocità, e un solo pulsante *Avanti di 12 ore*), crediti, cinque materiali (acciaio, titanio, elettronica, attuatori, celle), reputazione e livello d'accesso.
- Un modulo che non è in magazzino si **produce**: costa materiali e manodopera e richiede tempo simulato; quando è pronto si monta da solo sul mecha per cui è stato ordinato. I moduli smontati tornano in magazzino.
- **Accesso ai moduli**: all'inizio solo tier I e II. Il livello 3 si ottiene certificando in collaudo due mecha di livello 2 in baie diverse e superando 30 missioni, il livello 4 con tre mecha di livello 3 e 90 missioni; la licenza Titan chiede il livello 4, reputazione 60 e 180 missioni superate. Il vincolo regola la produzione di pezzi nuovi e la licenza Titan, non l'acquisto di mech completi dal catalogo.
- Un collaudo è **certificato** se la missione si chiude con successo, senza espulsione e senza avvisi critici nella build: paga crediti, materiali e reputazione.
- Dopo un'espulsione la **squadra di recupero** riporta in officina i pezzi salvabili in 8 ore simulate; un mech solo danneggiato rientra in elicottero in 2. L'officina fa la **perizia pezzo per pezzo**: ripara quello che si può riparare con materiali e ore proporzionali al danno, ricicla e sostituisce quello che è distrutto. In alternativa il mech si **rottama e ricicla** e la baia resta vuota finché non lo si ricostruisce.
- **Catalogo mech**: modelli completi venduti da altre aziende, con la foto di ognuno, pagati all'ordine e consegnati nella baia scelta dopo 4–14 giorni.
- **Mercato** con fornitori e tempi di consegna, **prestiti** di materiali da tre aziende con sovrapprezzo e scadenza: un insoluto costa reputazione e chiude il credito per un mese.

### Suoni
- **Registrazioni con licenza libera e suoni sintetizzati in tempo reale** con Web Audio: spari, esplosioni, impatti, passi, armi da fanteria, portelli, elicottero e tutto il lavoro dell'officina sono registrazioni (CC0 e CC BY, in `src/assets/sounds/CREDITS.md`); ogni suono senza file è sintetizzato: spari (balistici, missili, armi a energia), impatti sui bersagli d'acciaio, sulla corazza e sul cemento, passi pesanti con il ronzio dei servomotori, turbina del generatore al minimo e a regime, crollo del bersaglio e del mecha.
- Riverbero di un capannone di lamiera, posizione stereo e distanza calcolate dalla camera.
- Officina registrata dal vero: due fondi di fabbrica in ciclo, più martelli, cricchetti, saldatrici, trapani e metallo spostato, vicini e lontani.
- Tasto `A` o pulsante **Audio** nella barra in basso per accendere e spegnere; la scelta viene ricordata. Le **Opzioni** (`P`) hanno tre volumi: effetti, ambiente, allarmi.

### Prestazioni
- **60 fps con una scheda video dedicata; con una integrata la risoluzione scende per restare fluidi** (misurati 41–55 fps nelle scene più pesanti sulla Intel UHD, 60 pieni sulla GeForce RTX 3050). Misure in [docs/rendering-e-prestazioni.md](docs/rendering-e-prestazioni.md). Con due schede video usa quella dedicata.
- Tre luci, ombre morbide VSM congelate quando nulla si muove, mappa d'ambiente generata all'avvio, nessun post-processing. La luce di soffitto e pareti laterali, che non ricevono ombre, è cotta nel colore.
- **Batch statico**: le centinaia di pezzi di un mecha si fondono in una dozzina di mesh; l'hangar in poche geometrie con colore per vertice.
- Qualità **auto / alta / bassa** con rilevamento della GPU: cambia la risoluzione massima.
- **Risoluzione adattiva** che tiene i 60 fps e ignora gli inciampi isolati.

---

## Avvio rapido

Requisiti: **Node.js 20+** (consigliato 22 LTS) e npm.

```bash
npm install
npm run dev
```

`npm run dev` avvia Electron con hot reload del renderer tramite `electron-vite`.

Per provare la build di produzione:

```bash
npm run build
npm start
```

`npm run build` esegue prima il typecheck di main/preload e renderer, poi genera `out/`.

### Script disponibili

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | Avvia l'app in sviluppo con HMR |
| `npm run typecheck` | Typecheck separato di `electron/` e `src/` |
| `npm run build` | Typecheck + build di produzione in `out/` |
| `npm test` | Prove automatiche di azienda, salvataggi, mappe e marcia |
| `npm run dist` | Build e pacchetti per il sistema su cui gira (Windows: installer e portatile; macOS: dmg; Linux: AppImage) in `release/` |
| `npm start` | Avvia l'anteprima della build già generata |
| `npm run preview` | Alias di `electron-vite preview` |

> L'installer non è firmato: Windows mostra l'avviso di SmartScreen. Per firmarlo vedere [docs/sviluppo.md](docs/sviluppo.md#7-packaging).

---

## Comandi

| Tasto | Azione |
| --- | --- |
| `1`–`6` | Apre la schermata di un mech (`6` è il Titan) |
| `O` | Schermata del mech / vista dell'hangar |
| `S` | Vista dell'intera stazione dall'alto (di nuovo `S` per tornare all'hangar) |
| `D` | Scheda del mecha selezionato |
| `T` | Al combattimento dall'hangar, collaudo dalla schermata del mech; in missione, rientro |
| `Q` | Qualità grafica: auto → alta → bassa |
| `P` | Opzioni: partite, schermo intero, campo visivo, ombre, volumi, tasti |
| `F11` | Schermo intero (anche dalle Opzioni) |
| `A` | Audio acceso / spento |
| `H` | Apre/chiude la guida |
| `Esc` | Chiude guida, scheda, pannelli dell'azienda e notifiche |

**In missione:**

| Comando | Azione |
| --- | --- |
| `W` / `S` | Avanti e indietro a velocità costante |
| `A` / `D` | Di lato, a sinistra e a destra |
| `←` / `→` | Virata a mano |
| `Spazio` | Salto |
| `E` o tocco del destro | Aggancia l'ostile nel mirino |
| Destro tenuto | Ottica del mirino, 2,5 volte |
| Mouse | Sguardo e mira, dopo un clic sulla scena (`Esc` rilascia il puntatore); il mech si gira verso dove guardi |
| Clic sinistro | Fuoco con l'arma selezionata |
| `1`–`4`, rotella, `0` | Sceglie l'arma che spara da sola, `0` tutte |
| `F` | Fuoco con tutte le armi |
| `V` | Prima o terza persona |
| `C` | Fumogeni, tre salve |
| `B` | Salva della nave appoggio sull'ostile agganciato, a barra piena |
| `K` | Tasti del posto in cui sei: mech, auto, carro, caccia, a piedi, paracadute |
| `X` | Sgancia l'arma selezionata |
| `R` (tenuto) | Riparazione in campo, da fermi |

**Camera in hangar:** gira attorno all'hangar, o al mech della baia aperta, trascinando di lato o con la rotella. Altezza e distanza sono fisse, niente zoom.

---

## Struttura del progetto

```text
Mech_Simulator/
├─ electron/
│  ├─ main.ts                 # finestra, switch anti-throttling, link esterni
│  └─ preload.ts              # bridge minimale (platform + versioni)
├─ src/
│  ├─ App.tsx                 # layout, dock a schede, scorciatoie globali
│  ├─ avvio.ts                # mostra la foto iniziale, poi carica main.tsx
│  ├─ main.tsx                # bootstrap React e font
│  ├─ index.css               # design system (Tailwind + componenti)
│  ├─ components/
│  │  ├─ 3d/                  # scena, camera, fisica, effetti, materiali
│  │  │  ├─ HangarScene.tsx   # Canvas, Physics, risoluzione adattiva
│  │  │  ├─ Lighting.tsx      # luci, ombre, mappa d'ambiente
│  │  │  ├─ HangarEnvironment.tsx # capannone e segnaletica, geometrie fuse
│  │  │  ├─ BayPlatform.tsx   # piattaforma
│  │  │  ├─ city/             # campo di prova in città: rovine, allestimento, cielo
│  │  │  ├─ DisarmedHologram.tsx # segnale di arma mancante
│  │  │  ├─ StaticBatch.tsx   # fusione delle mesh per materiale
│  │  │  ├─ staticGeometry.ts # solidi con colore per vertice
│  │  │  ├─ mecha/            # mecha statico/fisico, sospensioni, tiro, stress
│  │  │  ├─ MechaModel.tsx    # composizione modulare del modello
│  │  │  ├─ parts/            # Chassis, Legs, Arm, Reactor, Weapon, MountInterface, Armor, Greebles
│  │  │  ├─ ProjectileSystem.tsx # volo dei proiettili e impatti
│  │  │  ├─ TestRange.tsx     # stage fisico, recinto, bersaglio
│  │  │  ├─ CameraRig.tsx     # preset camera baia/panoramica/collaudo
│  │  │  ├─ FX.tsx            # scintille, vampe, onde d'urto
│  │  │  ├─ SoundBridge.tsx   # collega eventi e camera al motore audio
│  │  │  └─ materials.ts      # materiali condivisi per livrea
│  │  └─ ui/                  # TopBar, ResourceBar, Arsenale, Build, Montaggio, Collaudo,
│  │                          # MechDossier, CompanyPanel, Registro, Toast, Boot, Guida, primitives
│  ├─ audio/engine.ts         # suoni sintetizzati, riverbero, motore del mecha, ambiente
│  ├─ data/
│  │  ├─ partsCatalog.ts      # 102 moduli + mount + resolver
│  │  ├─ defaultBays.ts       # loadout di fabbrica delle 6 baie
│  │  ├─ mechProfiles.ts      # profili dei sei mecha di fabbrica
│  │  └─ bays.ts              # layout, classi, bersagli
│  ├─ lib/
│  │  ├─ stats.ts             # calcolo deterministico della build
│  │  ├─ textures.ts          # scritte a stencil, segnale di divieto, aloni
│  │  ├─ production.ts        # materiali, distinte, ore e fasi di costruzione
│  │  ├─ economy.ts           # tempo simulato, accessi, mercato, prestiti, premi
│  │  ├─ combat.ts            # qualità di combattimento
│  │  ├─ surfaces.ts          # vernice consumata, lamiera, cemento, sporco
│  │  ├─ events.ts            # bus di eventi (fuoco, impatti, scuotimento)
│  │  ├─ palette.ts           # livree
│  │  ├─ names.ts             # naming dei muzzle
│  │  └─ format.ts            # formattazione numeri/tempo + damping
│  ├─ sim/                    # modello fisico puro: rig, masse, sospensioni,
│  │                          # cinematica delle gambe, balistica
│  ├─ dev/frameProbe.ts       # sonda del costo di un fotogramma (solo sviluppo)
│  ├─ store/
│  │  ├─ useHangarStore.ts    # stato baie, registro, toast, persistenza
│  │  ├─ useCompanyStore.ts   # azienda: tempo, cassa, magazzino, lavori, prestiti, collaudi
│  │  ├─ useQualityStore.ts   # qualità grafica e rilevamento GPU
│  │  └─ useAudioStore.ts     # audio acceso/spento e volume
│  └─ types/mecha.ts          # modello di dominio tipizzato
├─ electron.vite.config.ts
├─ tailwind.config.js
└─ package.json
```

---

## Come funziona in 60 secondi

1. **Scegli una baia** con `1`–`6` o dal selettore in alto: dalla panoramica si passa alla baia e compaiono i pannelli.
2. **Equipaggia** i moduli dall'Arsenale a sinistra: clic per installare, drag & drop per scegliere l'hardpoint.
3. **Leggi la diagnostica** nella scheda *Build*: carico, potenza, baricentro, stabilità e avvisi.
4. **Prova il mech** con *Collaudo*, nella sua schermata. Nella scheda *Missione* scegli battaglia, mappa e munizioni.
5. **Parti** dall'hangar con *Al combattimento* (`T`): gli elicotteri sganciano il mech, poi guidi e miri tu. Il tasto `H` riassume i comandi.
6. **Rientra** con `T`, oppure a missione finita. Se il mech torna danneggiato, la perizia è in *Officina*.

Il flusso completo è descritto in [docs/manuale-operativo.md](docs/manuale-operativo.md).

---

## Documentazione

| Documento | Contenuto |
| --- | --- |
| [docs/README.md](docs/README.md) | Indice e mappa della documentazione |
| [docs/architettura.md](docs/architettura.md) | Processi, componenti, flusso dati, persistenza |
| [docs/manuale-operativo.md](docs/manuale-operativo.md) | Uso passo-passo, UI, comandi, camera, qualità |
| [docs/fisica.md](docs/fisica.md) | Rapier, collider, stabilità, rinculo, proiettili |
| [docs/dati-e-catalogo.md](docs/dati-e-catalogo.md) | Modello di dominio, catalogo completo, baie, salvataggi |
| [docs/rendering-e-prestazioni.md](docs/rendering-e-prestazioni.md) | Come si arriva a 60 fps: luci, batch, ombre, risoluzione adattiva, misure |
| [docs/sviluppo.md](docs/sviluppo.md) | Convenzioni, estensioni, debug, packaging |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Problemi comuni e soluzioni |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Come contribuire |
| [CHANGELOG.md](CHANGELOG.md) | Cronologia delle modifiche |

---

## Requisiti

- **Node.js 20+** e npm 10+
- **Windows 10/11**, macOS 12+ o Linux con driver grafici aggiornati
- WebGL 2 funzionante
- Una scheda video dedicata dà 60 fps a risoluzione piena; con una GPU integrata (riferimento: Intel UHD) il simulatore gira, ma la risoluzione scende e nelle scene più pesanti si misurano 41–55 fps

L'app non richiede rete: tutto gira in locale e i salvataggi usano `localStorage`.

---

## Stato del progetto e limiti noti

Il progetto è **completo e utilizzabile** come simulatore/portfolio, ma non è un prodotto commerciale. In particolare:

- Un solo mech dell'utente alla volta è in missione; i mech ostili sono corpi cinematici che seguono le strade, non simulati con le sospensioni come quello del pilota.
- Auto, chioschi, tralicci, casse e cisterne fermano il mech e il pilota a piedi, ma non gli ostili, le unità a terra e il pilota rivale di un abbordaggio: la loro ricerca di strada (`blocked()`) legge solo i palazzi e gli impianti, quindi li attraversano ancora.
- I mezzi da guidare e le armi appostate nei palazzi non ci sono in squadra: la rete non ne trasmette la posa.
- I proiettili sono punti materiali con gravità, vento e raycast, non corpi rigidi: colpiscono ma non spostano il bersaglio.
- Le esplosioni degli ostili feriscono il pilota solo se lo centrano: il loro fuoco è tarato così.
- In missione la guida è diretta: la velocità comandata si impone allo scafo e i giroscopi lo tengono in piedi, quindi massa e inerzia non contano nell'accelerazione, nella frenata e nella virata (la velocità massima sì, dipende dal carico) e un Titan si guida come un mech leggero. I limiti di ribaltamento valgono in hangar, dove un bipede alto con i piedi corti non frena più in fretta di circa 1 m/s² senza cadere. In marcia il controllo d'equilibrio tiene a terra, per la fisica, anche il piede in volo; il passo si vede solo nella posa del modello.
- La stazione attorno al capannone è scenografia con la luce cotta: non ci si cammina e non proietta ombre.
- I detriti e le particelle sono solo visivi: non urtano il mech.
- Il tempo simulato scorre solo con l'app aperta. I progressi dell'azienda sono in `localStorage`, come le build.
- Su uno schermo a frequenza alta (per esempio 165 Hz) la risoluzione adattiva tiene la scena sotto la risoluzione piena: i fotogrammi si allineano a multipli di 6 ms invece che di 16,7.
- Una parte dei suoni è sintetizzata, non registrata: ogni suono che non ha un file, come il generatore e i servomotori.
- Sulla GPU integrata di riferimento la raffica del Titan e l'ingresso in una baia abbassano per qualche secondo la risoluzione della scena (fino all'80%) per restare fluidi.
- Negli stress test i bipedi leggeri (baie 01, 02 e 05) possono cadere: è l'esito della simulazione, non un difetto.
- I test automatici (`npm test`) coprono azienda, danni, salvataggi, mappe e marcia; interfaccia e missioni si verificano a mano.
- I salvataggi sono locali (`localStorage` più i file delle partite), senza cloud né account. Versione di sviluppo e app installata hanno partite in corso separate, ma vedono gli stessi file.
- Il gamepad comanda solo in missione: l'hangar si usa con mouse e tastiera.

Dettagli e possibili estensioni in [docs/sviluppo.md](docs/sviluppo.md#10-roadmap-tecnica).

---

## Repository

Dalla versione 1.12.0 il codice è proprietario (vedi [Licenza](#licenza)) e il repository del codice è destinato a diventare privato. I pacchetti e gli aggiornamenti si pubblicano nel repository [`mech-simulator-releases`](https://github.com/gabrieleforestieri0912-lab/mech-simulator-releases). Le istruzioni qui sotto servono a chi lavora sul progetto con il permesso del titolare.

```bash
git clone https://github.com/gabrieleforestieri0912-lab/Mech_Simulator.git
cd Mech_Simulator
npm install
npm run dev
```

Il repository non contiene `node_modules`, `out/` né artefatti di build: si rigenerano con `npm install` e `npm run build`.

---

## Licenza

Mech Simulator è un software proprietario: tutti i diritti sono riservati e il programma è concesso in licenza d'uso, non venduto (vedi [LICENSE](LICENSE) e il contratto di licenza d'uso incluso nell'installatore). Le versioni **fino alla 1.11.0 inclusa** sono state pubblicate sotto licenza MIT e restano sotto licenza MIT per sempre: il testo è in [LICENSE-MIT-fino-alla-1.11.0.txt](LICENSE-MIT-fino-alla-1.11.0.txt). Le licenze delle librerie, dei caratteri, dei modelli e dei suoni di terzi sono in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

Tutti i modelli 3D sono originali del progetto, disegnati con gli script di [tools/modelli/blender](tools/modelli/README.md#modelli-originali); l'elenco è in [src/assets/models/CREDITS.md](src/assets/models/CREDITS.md).

Mech Simulator è un progetto dimostrativo: nomi, marchi e callsign sono di fantasia.
