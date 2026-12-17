# Officina, campo di prova e progressione — progetto

Data: 2026-12-13. Approvato dall'utente in chat ("sì, procedi con il piano fase per fase").

## Perché

L'utente vuole che AEGIS FOUNDRY smetta di essere una vetrina e diventi un'officina credibile: le macchine si costruiscono con materiali veri, si collaudano in un posto che somigli a un fronte, e per costruire robot più forti bisogna guadagnarselo superando i collaudi o indebitandosi con altre aziende. Tutto simulato, compresi i tempi. Tono realistico e militare, niente estetica da gioco per bambini, niente bagliori decorativi.

## Obiettivi

1. **Mech e armi separati.** Il mech è la macchina; le armi stanno in un catalogo a parte e si sostituiscono. Gli attacchi (piloni dorsali, slitte degli avambracci) sono pezzi meccanici ben visibili anche vuoti. Se un mech non ha nessuna arma montata, al centro dello scafo compare un segnale olografico rosso di divieto.
2. **Più dettaglio** su mech e armi: bulloneria, tubazioni, cavi, sensori, culatte, caricatori, alette di raffreddamento. Restando a 60 fps sulla Intel UHD.
3. **Collaudo in un altro ambiente**: una città semidistrutta con un campo d'addestramento allestito tra le macerie. L'hangar resta per il montaggio.
4. **Scheda dedicata per ogni mech**, fuori dalla scena 3D: nome, profilo, ruolo, caratteristiche, qualità di combattimento e specifiche costruttive (distinta materiali, ore di lavoro, fasi). Le informazioni non stanno più nell'hangar: i cartelli a terra vengono tolti.
5. **Progressione e risorse**: barra in alto con data simulata, crediti e materiali; moduli con livello d'accesso; collaudi superati come via per salire; prestiti di materiali da aziende rivali con scadenza e sovrapprezzo; lavori (montaggi, consegne) che richiedono tempo simulato.

## Non obiettivi

- Nessuna rete, account o salvataggio remoto: tutto resta in `localStorage`.
- Nessuna IA nemica o combattimento tra mech: il collaudo resta contro bersagli.
- Il mech non cammina per la città: la marcia resta sul posto.

## Anti-obiettivi

- Bagliori, aloni, colori saturi, interfaccia "da gioco".
- Scendere sotto i 60 fps a regime sulla GPU integrata di riferimento.
- Tempi reali lunghi che obblighino ad aspettare ore: il tempo è simulato e accelerato.

## Approcci considerati

- **Tempo**: (a) tempo reale (ore vere per costruire), (b) orologio simulato accelerato con avanzamento manuale, (c) turni a pulsante. Scelto (b), proposta dell'assistente accettata: un giorno simulato ogni 2 minuti reali mentre l'app è aperta, più un comando "avanza al prossimo evento". Si gioca in una sessione, ma i tempi contano.
- **Città**: (a) scena separata montata al posto dell'hangar durante il collaudo, (b) una zona della stessa scena raggiunta dalla camera, (c) file 3D esterni. Scelto (a): l'hangar e la città non sono mai disegnati insieme, quindi il costo per fotogramma resta quello di uno dei due. Geometria procedurale fusa come l'hangar, niente asset esterni.
- **Scheda**: (a) pannello laterale, (b) pagina a tutto schermo sopra la scena, (c) finestra separata. Scelto (b): spazio per distinta e grafici, la scena 3D si mette in pausa sotto (risparmio di GPU).

## Decisioni di forma

- Fasi in ordine: 1 mech e armi, 2 città, 3 scheda, 4 progressione. Ogni fase si chiude con fps, fisica, build e documentazione verificati.
- Ologramma di divieto: cerchio rosso barrato, linee sottili, leggera scansione orizzontale, senza bloom; solo quando nessun hardpoint ha un'arma (un mech parzialmente armato è normale).
- Materiali: acciaio strutturale, leghe di titanio, elettronica, attuatori, celle energetiche. Ogni modulo ha una distinta in questi materiali, ricavata da massa, tier e categoria.
- Livelli d'accesso: i moduli di tier I–II sono disponibili da subito; tier III richiede un collaudo superato; tier IV e Titan richiedono collaudi superati su più baie o una licenza comprata con reputazione. "Collaudo superato" = bersaglio abbattuto senza cadere e senza avvisi critici.
- Prestiti: tre aziende (nomi inventati), ognuna con materiali in cui è forte, sovrapprezzo e durata; un prestito non restituito in tempo costa reputazione.
- Il montaggio di un modulo richiede tempo simulato e materiali; finché il lavoro non è finito, il pezzo non compare sul mech.

## Lasciato a chi costruisce

Valori numerici esatti (prezzi, durate, rese), nomi delle aziende, layout preciso delle schermate, forma della città: decisi durante il lavoro e scritti nei documenti del progetto.

---

# Aggiornamento: collaudo in campo aperto

Data: 2026-12-13. Approvato dall'utente in chat ("mi piace la tua pianificazione", con le aggiunte sotto).

## Cosa vuole l'utente

- Il collaudo è una missione su una mappa grande di una città distrutta. Si guida il mech in **prima persona**: avanti, indietro, rotazione dello scafo, sguardo e mira con il mouse.
- Due modalità: **poligono** (bersagli piccoli, fissi o mobili, sparsi per la mappa) e **scontro** (mech nemici guidati dal computer che cercano di distruggerti).
- **Danni per zona**: il nucleo colpito toglie potenza, il serbatoio perforato perde resistenza nel tempo, le gambe colpite rallentano, le armi si inceppano o si rompono. Al **15% d'integrità** il mech dichiara di non poter combattere e **espelle** il pilota.
- **Plancia**: bussola, direzione e forza del **vento** (che devia davvero i colpi), stato delle armi, munizioni, minimappa. **Nessuna mira assistita**: le armi puntano dove guarda il mirino, senza compensare caduta e vento.
- **Munizioni limitate** che pesano sul mech; pochi **depositi** sulla mappa dove rifornirsi.
- Il mech arriva sulla mappa appeso con **due cavi** sotto un **elicottero militare a due rotori** in tandem, che lo sgancia e riparte.
- Dopo la missione le **squadre di recupero** riportano i pezzi recuperabili, danneggiati, in officina: si **riparano** con materiali e tempo, oppure, se troppo danneggiati, si **rottamano** e riciclano (rendono una parte dei materiali).
- **Catalogo dei mech**: modelli completi già esistenti, comprati da altre aziende, con tempi di consegna.

## Decisioni

- Fasi: 1 movimento + prima persona + mappa solida + elicottero; 2 mira, vento, munizioni, depositi, danni, guasti, espulsione; 3 mech nemici; 4 recupero, riparazione, rottamazione, catalogo.
- Il mech del giocatore resta quello con la fisica completa (sospensioni, braccia incernierate). Si muove perché i piedi spingono sul terreno: l'attrito dei pad insegue una velocità comandata invece di zero, entro μ·N. Ferma, la simulazione è identica a prima.
- I nemici hanno una fisica più semplice (corpo cinematico che segue le strade), ma lo stesso modello 3D a segmenti, gli stessi colpi e lo stesso modello di danno.
- Mappa di circa 480 × 480 m, a isolati, generata da un seme; edifici con collider; geometria divisa per isolato, così la scheda video scarta quello che non si vede.
- Munizioni: il carico si sceglie prima della missione e il suo peso entra nella massa del mech; nei depositi si torna al carico scelto. Le armi a energia consumano cariche delle celle.
- Un collaudo è certificato se la missione è vinta senza espulsione e la build non ha avvisi critici.
