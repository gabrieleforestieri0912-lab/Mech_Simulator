# Changelog

Tutte le modifiche rilevanti del progetto. Formato basato su [Keep a Changelog](https://keepachangelog.com/it/1.1.0/), versioning [SemVer](https://semver.org/lang/it/).

## [Non pubblicato]

### Aggiunto
- **Richiesta di licenza dal programma** (`lib/richiesta.ts`, `ui/RichiestaForm.tsx`): modulo nella schermata di fine prova e in Opzioni. L'email parte dal programma, attraverso FormSubmit.
- **Progetti 3D delle aziende** (`lib/modello3d.ts`, `data/progetti.ts`, `ui/ProgettiPanel.tsx`): armi e mech importati da GLB, GLTF, FBX, OBJ e STL. Il mech si taglia in scafo, cosce, stinchi e piedi e cammina con le sue misure.
- **Vendita dei mech ad altre aziende** (`sellMech`, `buyerOffers`): tre offerte per ogni mech, più alte con la reputazione.
- **Si comincia con un solo mech**, il SENTINEL nella baia al centro, e le altre baie vuote. Le partite già iniziate non cambiano.
- **Pioggia a caso** (`lib/weather.ts`, `3d/Rain.tsx`): ogni tanto il cielo si copre e piove, nelle mappe e fuori dall'hangar, con pozzanghere, superfici bagnate, gocce sui vetri e il suo suono. La squadra vede lo stesso tempo, anche se un computer si blocca per qualche secondo.
- **Post processing** (`3d/post.ts`): aloni, colore per luogo, vignettatura, grana e gocce sul vetro, su qualità alta.
- **Una cabina per ogni mech** (`cabine.glb`, `cabinGeometry.ts`, `CockpitInterior.tsx`): ventuno abitacoli diversi, modellati in Blender, con schermi, lancette, spie e crepe vive. Un mech rubato mostra la sua. Le quattro più buie (Scorpione, Arachne Q-4, Pike, Titan) sono schiarite da `CABIN_LIGHT`.
- **Mezzi da guidare** (`sim/vehicles.ts`, `field/fleet.ts`, `field/boarding.ts`, `3d/field/Fleet.tsx`, `ui/RideHud.tsx`): fuoristrada, carro e caccia con forze vere, danni, munizioni e plancia. Si sale e si scende con `Z`, animati in prima e in terza persona.
- **Paracadute pilotabile** (`sim/parachute.ts`, `field/bailout.ts`): vela con portanza, resistenza, vento, freni e stallo.
- **Salute, zaino ed equipaggiamento del pilota** (`equipaggiamento.glb`, `assets/dotazione/`, `ui/PilotHud.tsx`): armi e oggetti con il loro modello, animazioni più ricche.
- **Palazzi veri da vicino e armi appostate** (`palazzi.glb`, `field/buildingPlan.ts`, `field/emplacements.ts`, `3d/field/Buildings.tsx`, `buildingWalls.ts`): vani, infissi, balconi e impianti in 3D; mitragliatrici alle finestre e cannoni sui tetti, con il nemico alle armi negli scontri.
- **Hangar in movimento** (`macchine.glb`, `3d/HangarMachines.tsx`, `hangarMotion.ts`, `hangarJobs.ts`): carroponte con carico, un robot di saldatura per baia, ventilatori, lampeggianti, passo degli operai in sei pose.
- **Serie storica nel catalogo** (`*-storico.glb`, `skinRigsStorici.json`): i mech di terzi fino alla 1.12.0 restano in vendita solo lì, con i loro crediti.
- **Armi componibili** (`weapons.glb`, `parts/weaponKit.ts`, `parts/WeaponModel.tsx`, `WeaponKit`): castelli, canne, bocche, alimentazioni, ottiche e lanciatori con attacchi uguali per tutti. Le 20 armi del catalogo sono montate con questi pezzi; un'arma nuova è una voce con il suo `kit`.
- **Mech Tempra T-1** (`tempra.glb`, telaio, gambe e braccia in `partsCatalog.ts`, offerta in `mechCatalog.ts`): modello originale, con attacchi liberi su braccia e spalle. Le coppie di telaio e gambe provate salgono a 214 e reggono tutte.
- **Sei mech d'assalto** (`araldo`, `medusa`, `demolitore`, `falcata`, `scorpione`, `grifone.glb`, `tools/modelli/blender/assalto.py`): Araldo A-6, Medusa M-8, Demolitore D-9, Falcata F-7, Scorpione S-4 e Grifone G-8, in catalogo, nell'arsenale a pezzi e fra gli ostili speciali (`SPECIAL_FOES`). Le coppie di telaio e gambe provate salgono a 424.
- **Cinque armi a più canne** (`armi.py`, `weaponKit`): Tridente T-3, Quadriga Q-4, Diade B-2, Bombarda S-9 e Gemella G-10, montabili su ogni mech che ha l'attacco della loro taglia.
- **Palazzi, capannoni, silos e chioschi più ricchi** (`field/fieldMap.ts`): cornicioni, balconi in asse con le finestre, portoni, pluviali, torrini, tetti sporgenti, saracinesche, scale. La pianta della mappa non cambia.

- **Visiera di puntamento** (`field/visor.ts`, `ui/Visor.tsx`): nel mech, su ogni mezzo e a piedi riconosce mech, carri, soldati, postazioni e bersagli, con nome, distanza e salute; aggancio con `E`, punto d'anticipo, frecce per chi è fuori dallo sguardo. La torre dei mezzi e i missili del caccia seguono l'agganciato.
- **Tasti a schermo** (`ui/KeysCard.tsx`, tasto `K`): i comandi del posto in cui sei, aperti da soli a ogni cambio di posto.
- **Mech ostili portati in elicottero** (`field/delivery.ts`, `Helicopter.tsx`, `haze.ts`): arrivano appesi ai cavi in ogni battaglia e nel collaudo; le macchine ripartono e sbiadiscono nella foschia.
- **Mappa arredata** (`furnish` in `field/fieldMap.ts`): rimesse, container, alberi, pali con i cavi, lampioni, sacchi e barriere in strade e cortili; raddoppiati soldati e carri.
- **Mirino e ottica del mech** (`ui/Visor.tsx`, `FieldCamera.tsx`): un arco per arma con caricatore e ricarica, segno di dove punta una canna non in linea, gittata; tasto destro tenuto per ingrandire. L'arma che spara da sola si sceglie con `1`–`4` o la rotella, e si vede in basso.
- **Armi che saltano o si guastano** (`field/weaponLoss.ts`, `3d/field/FallenWeapons.tsx`): colpita in pieno un'arma si stacca e cade o smette di sparare, del pilota come degli ostili; chi resta disarmato si ritira.
- **Banco di riparazione 3D** (`lib/bench.ts`, `3d/BenchScene.tsx`, `ui/BenchScreen.tsx`): si apre la centralina di un pezzo danneggiato e la si aggiusta a mano con cacciavite, tester, pinze e saldatore.

- **Schermate di caricamento** (`ui/BootScreen.tsx`, `assets/caricamento/`): all'avvio, andando al collaudo o in battaglia e al rientro, con la foto del luogo, la missione, il mech e un consiglio. Restano almeno tre secondi, tranne in squadra.

### Modificato
- **L'officina si sente davvero** (`audio/engine.ts`, `assets/sounds/`): sottofondo, martelli, cricchetti, saldatrici, trapani e avvitatori dell'hangar sono registrazioni, al posto dei suoni sintetizzati.
- **Ambienti rifatti in Blender** (`tools/modelli/blender/`): hangar, banco di riparazione, base esterna, oggetti e auto delle mappe, terreni, facciate, cieli e orizzonte sono modelli e texture originali con la luce cotta, al posto di quelli costruiti dal codice. Su qualità bassa gli arredi delle mappe hanno un terzo dei triangoli.
- **Camera dell'hangar** (`CameraRig.tsx`, `orbit.ts`): gira attorno all'hangar o al mech sul solo piano orizzontale, ad altezza e distanza fisse; anche la rotella gira.
- **Il ragno a quattro zampe combatte** (`3d/field/enemyRoster.ts`): al posto del colosso immobile in piazza, un Aracnide Q-4 arriva fra gli ostili in collaudo e in battaglia, si combatte e si può rubare. Tolto il relitto dalle due mappe.
- **Collaudo e battaglia separati** (`field/missions.ts`, `HangarHub.tsx`, `MechScreen.tsx`): «Collaudo», dalla schermata di ogni mech, è la pratica con bersagli e due mech da addestramento; «Al combattimento», dall'hangar, è la battaglia contro mech ostili. Il poligono non è più una missione a sé.
- **L'espulsione la decide il pilota** (`FieldDirector.tsx`): sotto il 15% d'integrità c'è solo l'avviso, da sola scatta a zero.
- **Animazioni del pilota rifatte** (`3d/field/pilotRig.ts`, `OnFoot.tsx`, `Mates.tsx`): il piede a terra non scivola, tallone e punta, bacino, peso che si sposta da fermi, busto inclinato in curva e in accelerazione, passi quando ci si gira, caduta sulle ginocchia.
- **Si carica solo ciò che si vede** (`Buildings.tsx`, `FieldMap.tsx`, `vehicles.ts`): palazzi e auto dettagliati si costruiscono attorno alla camera, uno per fotogramma, e si buttano allontanandosi; da lontano un'auto sono poche decine di triangoli. Stessa inquadratura: da 886.000 a 474.000 triangoli.
- **L'hangar si muove anche con le animazioni di Windows disattivate**: prima operai, camion e mech restavano fermi. Restano spenti i lampi, e ridotti i movimenti di camera e dell'arma in prima persona.
- **Tutti i modelli di terzi sostituiti con originali** (`tools/modelli/blender/`): camion, carri, droni, caccia, elicottero, impianti, colosso, operai, pilota e soldato, e i sette mech `ironclad`, `battle`, `tl22`, `military`, `camo`, `pvo` e `ragno3`, ridisegnati da zero con le stesse articolazioni. I crediti nella guida dell'app riguardano la serie storica e i suoni.
- **Armi sempre visibili**: i mech non hanno più armi fisse nel modello; su braccia e spalle si vede l'arma montata. I perni di alcune armi si sono spostati di poco.

### Corretto
- **Armi del mech precedente ancora appese** dopo aver cambiato mech o arma in baia (`StaticBatch.tsx`): la figura fusa ora si rifà a ogni montaggio.
- **Cosce e stinchi che non comparivano** se il modello finiva di caricarsi dopo la fusione (`SkinParts.tsx`, `StaticBatch.tsx`).
- **Miniature con le sole armi** per i modelli caricati a richiesta (`ThumbnailStudio.tsx`): la foto aspetta il modello.
- **Fuoristrada che non sterzava** a gas aperto (`sim/vehicles.ts`).
- **Primo urto che buttava fuori il pilota** (`field/fleet.ts`): il mezzo si ferma e si ammacca, chi guida resta al volante.
- **Mezzi che si attraversavano**: carri, auto e mezzi parcheggiati sono solidi (`field/fleet.ts`).
- **Avvio lungo mezzo minuto a 30 fotogrammi al secondo** (`SceneWarmup.tsx`): con il risparmio energetico su uno schermo a 165 Hz ogni fotogramma dura 36,4 ms, appena oltre la soglia, e la copertina aspettava fino al limite di 30 secondi.

## [1.12.0] — 2026-12-21

### Aggiunto
- **Il tuo hangar ha un nome** (`ui/NomeHangar.tsx`, `useSettingsStore.ts`, `3d/HangarEnvironment.tsx`): alla prima partenza il simulatore chiede come si chiama l'hangar, prima del percorso guidato; il nome sta in alto al posto di quello del programma e sull'insegna del portone. Si può lasciare senza nome e si cambia in Opzioni → Partite. Chi aggiorna riceve la domanda una volta.
- **Pausa di missione, abbandono con conferma, ritirata** (`ui/PauseMenu.tsx`, `field/pause.ts`, `store/usePauseStore.ts`, `field/outcomes.ts`, `field/sight.ts`, `field/depot.ts`): `Esc`, la perdita del puntatore o del fuoco aprono «In pausa» (da soli si fermano fisica, ostili, timer, audio e orologio dell'azienda; in squadra la missione continua); `T` sul campo chiede conferma; a piedi con il mech fuori uso c'è «Ritirata», e la morte a piedi è «Pilota caduto», con le conseguenze di un'espulsione. Corretti anche: pilota automatico che portava il percorso nella missione dopo, danni e abbattimenti degli alleati accreditati al pilota, scoppi e fendenti attraverso i muri, obiettivi dell'incursione demoliti dal fuoco nemico, deposito che consumava i rifornimenti stando fermi.
- **Licenza e prova** (`src/lib/licenza.ts`, `electron/licenza.ts`, `electron/chiavePubblica.ts`, `LicenzaScreen.tsx`, `useLicenzaStore.ts`, `tools/licenze/emetti.mjs`): il simulatore completo si prova 7 giorni dal primo avvio; poi chiede una chiave di licenza, firmata con Ed25519 e verificata offline con la chiave pubblica incorporata, senza account né rete. La chiave si incolla anche con spazi, a capo e caratteri invisibili. Stato e prova stanno in `licenza.json` nella cartella dati; il tempo non torna indietro, quindi portare indietro l'orologio non allunga la prova. A prova finita la schermata di inserimento copre il simulatore e non si parte in missione; in Opzioni → *Partite* c'è la riga *Licenza* con i giorni rimasti e il campo per la chiave. Il controllo online dei 30 giorni senza rete è pronto ma **spento** (`CONTROLLO_ONLINE_ATTIVO = false`) finché non c'è un server: senza server chi ha pagato non deve mai restare bloccato, quindi per ora una chiave valida non scade. Nel browser di sviluppo, dove non c'è l'app, il controllo non esiste. Lo strumento `tools/licenze/emetti.mjs` crea la coppia di chiavi (`--genera`) ed emette le chiavi (`--id`, `--email`); la privata sta in `.licenze-segrete/`, ignorata da git. La chiave pubblica è ancora un segnaposto vuoto: va generata la coppia vera prima della prima uscita, o ogni chiave viene rifiutata. Vedi [docs/sviluppo.md](docs/sviluppo.md#8-licenza-prova-e-chiavi).
- **Rifiniture della licenza e controllo di rilascio** (`tools/licenze/controlla-rilascio.mjs`, `App.tsx`, `electron/main.ts`, `useCompanyStore.ts`): il flusso di rilascio si ferma se `CHIAVE_PUBBLICA_PEM` o `PAGINA_ACQUISTO` sono vuote, perché un'app costruita così bloccherebbe tutti dopo 7 giorni. Con la schermata della licenza sopra il resto dell'app è `inert` (Tab, puntatore e lettori di schermo non lo raggiungono; il fuoco parte dal campo della chiave) e rifiutare una partenza mostra «Serve la licenza per partire: inseriscila nella schermata.»; il testo della chiave è limitato a 4096 caratteri e il prefisso `MECH-` vale anche in minuscolo. I 30 giorni senza rete si contano con l'ora vera del computer, non con la più alta mai vista. In sviluppo (`npm run dev`, app non impacchettata) la licenza è finta e non blocca mai; `MECH_LICENZA=1` attiva la logica vera. `emetti.mjs` avverte se la cartella della chiave privata sta nel repository senza essere ignorata.
- **Schermata di errore, rapporto senza dati personali, registro e ripresa dopo un crash** (`ErrorBoundary.tsx`, `lib/errorReport.ts`, `lib/erroriFinestra.ts`, `electron/registro.ts`, `electron/ripresa.ts`): un errore non lascia più lo schermo nero, ma una schermata che spiega, con «Riprova» e «Copia il rapporto»; il rapporto toglie il nome utente dai percorsi (`~`) e taglia la traccia a 4000 caratteri. `window.onerror` e `unhandledrejection` finiscono nel registro con un avviso non bloccante ogni 10 s; alla perdita della grafica (`webglcontextlost`) compare una banda e, dopo 8 s, il pulsante per riavviare. Il processo principale scrive `errori.log` nella cartella dati (tetto di 512 KB, riparte tenendo le ultime righe) e, su `render-process-gone`, ricarica la finestra una volta: il secondo crash entro 60 s mostra la pagina di errore, per non ciclare. Documenti in `docs/troubleshooting.md`.
- **Tutte le 186 coppie di telaio e gambe provate** (`tests/marcia.test.ts`, `UNSTABLE_PAIRS` in `data/partsCatalog.ts`): la prova mette in piedi da ferme per 8 s ogni coppia che l'arsenale lascia montare (14 × 13 standard più 2 × 2 Titan, anche fra modelli diversi e con i quadrupedi), con le braccia, il reattore e le armi di fabbrica della classe. Con i vecchi modelli cinque coppie si ribaltavano in avanti e l'arsenale le vietava con il motivo scritto; dopo la sostituzione dei sei modelli per la licenza (vedi sotto) reggono tutte, quindi `UNSTABLE_PAIRS` è vuoto e il meccanismo (divieto in arsenale, avviso critico) resta, provato in `tests/azienda.test.ts` con un divieto temporaneo.
- **Schermo intero, campo visivo, ombre, tre volumi e asse invertito** (`OptionsPanel.tsx`, `useSettingsStore.ts`, `electron/main.ts`): la scheda «Video, audio e comandi» ha l'interruttore dello schermo intero (`F11`, da qualunque schermata), il campo visivo da 60° a 110°, le ombre sì/no, i volumi di effetti, ambiente e allarmi (moltiplicati dal volume generale) e l'asse verticale invertito per mouse e levetta. `clampSettings` porta nei limiti ogni valore letto dal file e i campi mancanti prendono i valori di partenza: i salvataggi vecchi si caricano senza errori.
- **Primo avvio guidato di sei passi** (`lib/guida.ts`, `store/useGuidaStore.ts`, `ui/PrimoAvvio.tsx`, attributi `data-guida`): una scheda in basso a sinistra e un anello attorno al controllo da usare accompagnano dalla scelta di una baia al rientro dal poligono. I passi si segnano da soli quando lo stato del simulatore mostra l'azione fatta; il percorso si salta in qualsiasi momento, non riparte dopo il completamento o il salto, e un archivio rovinato vale come primo avvio. Nelle Opzioni la riga «Percorso guidato» con «Rivedi dall'inizio».
- **Vista «Stazione»** (tasto `S` e pulsante, `3d/StationCamera.tsx`, `3d/stationView.ts`): inquadra dall'alto in diagonale tutta la base (piattaforme, torre, centrale, hangar gemelli, arena, monorotaia, muro di cinta), con giro, zoom e spostamento a terra. L'occhio resta sempre sopra l'edificio più alto (72 m o più), il tetto del capannone è tolto e le pareti sono abbassate; le sigle e i mech delle baie si cliccano. Costo: 179 draw call contro 168 della panoramica.
- **Collisioni dei solidi della mappa per pilota e mech** (`field/solids.ts`, `3d/field/FieldMap.tsx`, `3d/mecha/collision.ts`, `3d/field/FieldCamera.tsx`): un solo elenco di solidi (palazzi, impianti, auto, chioschi, tralicci, casse, cisterne, macerie alte) da cui nascono i collider del mech e gli urti del pilota a piedi, che ora scivola lungo i bordi e non esce dalla mappa. Le misure delle auto vengono da `carBounds` in `vehicles.ts`, la stessa fonte del loro disegno. I collider di auto, chioschi e tralicci stanno nel mondo fisico solo attorno al mech (`PropWindow`): il passo fisico costa 0,4 ms invece di 1,9. Il pilota automatico (`field/autopilot.ts`) li aggira con un percorso fra le celle libere e un passo di lato se resta bloccato.
- **Salto, scatto e ricarica del pilota, e pilota più dettagliato** (`field/footMotion.ts`, `3d/field/pilotRig.ts`, `3d/field/pilotGear.ts`, `3d/field/OnFoot.tsx`): a piedi `Spazio` salta (1,1 m, gravità propria, non in aria, soffitti, atterraggio su cime basse), e scatto e ricarica hanno animazioni proprie, ridotte con «riduci il movimento». Il corredo è disegnato in codice: visiera, respiratore, cuciture, protezioni, cintura, zaino e strisce.
- **Detriti irregolari** (`field/debrisShapes.ts`, `field/FieldEffects.tsx`): i frammenti non sono più cubi ma otto forme generate in codice con seme fisso (massi, schegge, lastre spezzate, lamiere piegate, profilati a L, tubi spezzati, vetri rotti), in otto mesh istanziate nello stesso serbatoio fisso da 420 pezzi. Il miscuglio dipende da ciò che si rompe (palazzo, oggetto metallico, esplosione, asfalto) e i pezzi si adagiano secondo l'inclinazione, senza scatti.
- **Nuova icona** (`build/icon.svg`, `tools/icona/genera.mjs`): un monogramma M in un esagono, blu notte, neutro e ambra, senza effetti. Lo strumento la rasterizza con Electron in `icon.png` e `icon.ico`; Windows usa l'`.ico`.

### Modificato
- **Sei modelli 3D sostituiti per la licenza** (`data/partsCatalog.ts`, `data/skinRigs.json`, `assets/models/`, `data/credits.ts`): `riot`, `arctic`, `x10`, `ragno2`, `dva` e `treader` non si potevano vendere (licenza NonCommercial, design di terzi, provenienza incerta). I loro pezzi (VIPER, SHRIKE, SCOUT, HERON, SERAPH, KODIAK-3, TAURUS-6, BASTION SIEGE, HYDRA, CITADEL-1, COLOSSUS T-BIPED, RAMPART, PALADIN D-1, TREADER T-1, ARACHNE Q-4) portano un modello tenuto: nomi, statistiche, prezzi, offerte e baie restano uguali. Tutti i modelli rimasti sono CC BY 4.0 con credito completo nella guida dell'app (Guida → Crediti) e in `CREDITS.md`; una prova controlla che ogni `.glb` e ogni suono siano accreditati; anche i suoni CC BY 3.0 (e, in un elenco ripiegabile, i CC0) compaiono nella guida.
- **Progressione economica a 30, 90 e 180 missioni** (`lib/economy.ts`, `useCompanyStore.ts`, `tools/economia/carriera.mjs`, `tests/economia.test.ts`): il livello 3, il 4 e la licenza Titan chiedono 30, 90 e 180 missioni superate (contatore `certified`), oltre ai collaudi per baia; il blocco mostra solo i requisiti che mancano, anche nel catalogo del Mercato. Il livello per baia si ricorda in `certifiedBays`, ricostruito dai salvataggi vecchi, e chi ha già un livello lo tiene. Lo script simula una carriera con gli store veri: 2,0 ore al livello 3 e 12,0 ore alla licenza Titan (prima 0,13 e 0,20); la prova è in `npm test`.
- **Un solo pulsante «Avanti di 12 ore»** (`useCompanyStore.ts`, barra dell'azienda): l'orologio corre sempre alla velocità normale, senza moltiplicatori né pausa; `advanceHours(12)` porta il tempo avanti di dodici ore simulate eseguendo lavori e scadenze come il tempo normale. I salvataggi con la velocità salvata si caricano alla velocità normale.
- **Pavimento e auto della mappa più dettagliati** (`3d/field/groundTextures.ts`, `3d/field/vehicles.ts`): il suolo ha una piastrella per mappa, asfalto nel distretto e cemento a lastre nella zona industriale, con crepe, buche, rattoppi, tombini, griglie, frecce, linee d'arresto, frenate e olio, più una tinta a bassa frequenza nei vertici che rompe la ripetizione. Le auto abbandonate sono disegnate in codice, con cabina, vetri, ruote a tasselli, fari, targhe e carico di furgoni e pick-up; `cars.glb` e i suoi crediti sono tolti. Costo di GPU invariato, meno triangoli in missione.
- **Testi pubblici allineati alle misure** (`README.md`, `docs/`): 60 fps con una scheda video dedicata e, con una integrata, la risoluzione scende per restare fluidi (misurati 41–55 fps nelle scene più pesanti sulla Intel UHD); le modalità sono quattro (Poligono, Scontro, Resistenza, Incursione); la panoramica costa 168 draw call e 626.000 triangoli; in missione la guida diretta tiene il mech in piedi e il ribaltamento resta in hangar. L'elenco della verifica del 21 dicembre segna come fatte le voci 1, 2, 3, 5, 6, 9, 11 e 12.
- **Nuova fonte degli aggiornamenti, licenza proprietaria e firma pronta** (`package.json`, `electron/updates.ts`, `.github/workflows/release.yml`, `tools/rilascio/`, `tools/licenze-terze/`, `build/entitlements.mac*.plist`, `LICENSE`, `docs/sviluppo.md`): dalla 1.12.0 il simulatore cerca gli aggiornamenti nel repository dei soli pacchetti `mech-simulator-releases`, non più in quello del codice (`build.publish` e `DOWNLOAD_PAGE`); per i simulatori fino alla 1.11.0, che leggono ancora il repository del codice, la 1.12.0 si pubblica anche lì (job `transizione`, solo per `v1.12.0`), poi il codice potrà diventare privato: il percorso con i comandi, le prove e il ripristino è in «Pubblicare le versioni e gli aggiornamenti». Il flusso di rilascio pubblica con il segreto `RELEASES_TOKEN`, pubblica con lo script `pubblica-release.sh` (su una Release già creata sostituisce i file invece di fallire), mette le novità del changelog nelle note e si ferma se `LICENSE` ha ancora il segnaposto `[DA COMPILARE]` o se gli aggiornamenti puntano altrove. La licenza passa da MIT a **proprietaria** dalla 1.12.0 (`LICENSE`, `package.json` → `SEE LICENSE IN LICENSE`; contributi esterni non più accettati senza accordo scritto): le versioni fino alla 1.11.0 restano MIT per sempre (`LICENSE-MIT-fino-alla-1.11.0.txt`), e `THIRD-PARTY-NOTICES.txt`, generato da `tools/licenze-terze/genera.mjs` leggendo le licenze delle dipendenze, dei caratteri, dei modelli e dei suoni, viaggia con l'installatore insieme a `LICENSE.txt`. La firma è pronta ma spenta finché non ci sono i certificati: `tools/rilascio/electron-builder.config.cjs` aggiunge, solo se i segreti esistono, la firma di Windows con Azure Artifact Signing o con `CSC_LINK`, e per macOS la firma Developer ID con hardened runtime, i permessi minimi di Electron e la notarizzazione (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`); senza segreti la build resta quella di prima (macOS con firma ad hoc, ora con il hardened runtime spento perché con la firma ad hoc rifiutava i framework di Electron) e un segreto mancante non rompe mai la costruzione.
- **Guscio dell'app più chiuso, controllo automatico e pacchetto più pulito** (`electron/main.ts`, `electron/guscio.ts`, `electron/mittente.ts`, `src/index.html`, `electron.vite.config.ts`, `.github/workflows/ci.yml`, `package.json`): finestra in `sandbox`, Content-Security-Policy nella build, permessi web negati salvo puntatore, schermo intero e «copia», canali IPC solo dalla pagina dell'app, collegamenti esterni solo verso i siti in elenco. Nel pacchetto niente menu né strumenti di sviluppo, e ricarica e zoom sono bloccati. La finestra scende fino a 1280 × 640 e non supera l'area di lavoro (prima il minimo di 1280 × 760 usciva dai portatili). Gli errori dell'aggiornamento vanno in `errori.log`; su macOS `Cmd+Q` esce davvero. Il renderer è minificato (da 35,5 a 33,8 MB di JavaScript, quasi tutto modelli). Tipi, prove e build girano a ogni push; nel pacchetto entrano solo le tre cartelle della build, le categorie di macOS e Linux sono quelle di un programma didattico, non di un gioco, e le pagine di riferimento puntano al repository dei pacchetti.

### Corretto
- **Difetti dell'interfaccia trovati dall'audit** (`ConfirmDialog.tsx`, `lib/conferma.ts`, `lib/focus.ts`, `lib/format.ts`, pannelli in `components/ui/`, `index.css`): spese e azioni che non si annullano (rottamazione, ordine di un mech, prestito, ripristino di fabbrica, riverniciatura, e ogni acquisto da 20.000 cr in su) chiedono conferma con costo, saldo dopo, consegna e conseguenze, con il fuoco su «Annulla»; i pannelli sopra la scena prendono il fuoco, lo trattengono con Tab, rendono inerte lo sfondo e alla chiusura lo restituiscono, e le schede si scorrono con le frecce; un comando spento dice perché («Mancano 40.000 cr», «Serve reputazione 25 (oggi 20)»); numeri sempre con il separatore delle migliaia, crediti sempre in «cr» che non va a capo, tempi in mm:ss, «mech» al posto di «mecha», etichette di stato con la maiuscola; i nomi lunghi vanno su due righe invece di troncarsi; sotto 1440 px i materiali hanno il nome breve, i tasti stanno nei suggerimenti e la fila delle baie con «Al combattimento» sta su una riga; il contatore degli fps è nascosto finché non si accende «Mostra fps» nelle Opzioni; il magazzino e l'officina vuoti portano ad arsenale e mercato, e le anteprime in preparazione pulsano.
- **L'equipaggio entra nella firma della copia su disco** (`lib/saves.ts`): `saveLive` e `backup` decidevano se riscrivere guardando solo hangar, azienda e progetti, quindi un cambio dei soli piloti, potenziamenti o droni non arrivava su disco e andava perso con `localStorage`. Ora anche l'equipaggio fa parte della firma e del confronto.
- **Salto dei quadrupedi** (`tests/marcia.test.ts`): i 6,02 e i 9,55 di altezze di ARACNIDE e COLOSSO erano un errore della prova, non della simulazione: i raggi delle sospensioni vedevano anche i collider del mech (gruppo di collisione del mondo invece di `SUSPENSION_QUERY`, usato dall'app) e i quadrupedi si appoggiavano su sé stessi. Con i gruppi veri saltano 1,56 e 1,62 altezze del modello, come i bipedi; la prova ha ora un tetto di 2,2.
- **Giro a 360° in baia anche per il Titan più grande** (`3d/orbit.ts`, `tests/orbita.test.ts`): la camera si fermava dopo circa un giro e mezzo, per un limite pensato per il portone e la parete. Ora il giro è libero per ogni mech, e la distanza minima e l'inclinazione massima si ricavano dall'ingombro di gambe, corpo e canne a ogni angolo, e si adattano cambiando un pezzo.
- **Il cognome nei percorsi del rapporto** (`lib/errorReport.ts`) non resta più, e la chiusura non aspetta i 10 secondi del salvataggio con la pagina di errore aperta.

## [1.11.0] — 2026-12-21

### Aggiunto
- **Tutti i mech da modelli 3D** (`data/skins.ts`, `data/skinRigs.json`, `parts/SkinParts.tsx`, `assets/models/`): ogni telaio, paio di gambe e braccia è ora un modello 3D tagliato nei pezzi del rig, al posto delle forme disegnate in codice. Sette modelli nuovi (battle_mech, mech_tl-22, riot_mech, Arctic Bull Warrior, military_mech, heavy combat mech X-10, mech_model_2) più l'Ironclad: ognuno con le sue gambe che camminano in cinematica inversa, il suo scafo con la cabina e le sue armi, che dove ci sono si puntano e sparano dalle loro canne. Via 2.000 righe di scafi, gambe e braccia procedurali.
- **Il ragno è un mech**: ARACHNE Q-4 (`legs-arachne-q4`, `chassis-arachne-q4`, `arms-arachne-q4`) da mech_model_2, un quadrupede a quattro zampe a X con due cannoni lunghi sul dorso. Le quattro gambe hanno ognuna i suoi pezzi (`thigh-q0`…) e la loro anca e il loro piede nel rig (`SkinRig.quad`); trotta con le diagonali insieme. In catalogo come Aracnide Q-4.
- **`tools/modelli`**: lo strumento che taglia un modello intero nei pezzi del rig, con regole scritte a mano per ogni modello (`specs/`), le viste per controllarlo senza aprire l'app e il rapporto con le misure per il rig. Vedi il suo README.
- **Cinque mech in più, con il davanti verificato uno per uno** (orientamento, canne, cabina e punta dei piedi): HAWK M-1 (mech_model), PIKE P-0 (mech_pvo), PALADIN D-1 (dva_mech, che nel catalogo non porta il nome del personaggio), TREADER T-1 (jake_parker_concept_mech_model, con i cingoli al posto dello stinco) e ARACHNE Q-6 COLOSSUS, il ragno a quattro zampe della scultura ZBrush: lo stesso colosso del relitto nella mappa, in versione dettagliata e tagliata in zampe. Telaio, gambe e braccia di ciascuno, offerte nel Catalogo mech (Hawk M-1, Pike P-0, Paladin D-1, Treader T-1, Colosso Q-6).

- **Allarme d'integrità** (`field/alarm.ts`): al 30% la cicala si ripete ogni due secondi e in cabina si accendono le luci rosse, che crescono e calano piano; cessa sopra il 35%. Solo dalla cabina: non a piedi, non nella vista esterna, non dopo l'espulsione. Con meno animazioni richieste dal sistema la luce resta fissa.
- **Schermata di caricamento anche fra hangar e campo** (`lib/passage.ts`, `SceneWarmup.tsx`): entrando e uscendo da un collaudo la stessa copertina dell'avvio, con l'avanzamento vero, copre il montaggio della scena e la compilazione degli shader. In entrata c'era un fotogramma da 3,6 secondi. Da soli la missione aspetta che il campo sia pronto; in squadra la partenza resta comune e la copertina si toglie al più tardi prima della fine dello sgancio.

### Modificato
- **Nomi e caratteristiche dei pezzi e dei mech restano quelli di sempre**: AEGIS-7 BASTION, VIPER-9 STILETTO, KODIAK-3 COLOSSUS e gli altri hanno lo stesso nome, la stessa massa, corazza, costo, portata e stabilità; cambia solo il modello, e con lui la sagoma dello scafo, l'altezza dell'anca e l'appoggio dei piedi, ricalcolati sulle articolazioni di ogni modello. Offerte del catalogo e mech di fabbrica sono quelli di prima.
- **Misure delle gambe dai modelli** (`tools/modelli/cut.mjs`): la caviglia a riposo sta sotto le anche e il piede centrato sulla caviglia, così la massa dello scafo cade nell'appoggio (`supportMargin` allarga quello fisico); l'anca è abbassata del 15-30% rispetto al modello perché il ginocchio resti piegato e il passo arrivi sempre al piede.
- **Cabina a vetro libero** (`cabinGeometry.ts`, `CockpitInterior.tsx`): davanti al pilota c'è solo il vetro, dalla testa ai piedi. Via cruscotto, montanti centrali e bordo del casco; schermi, quadranti e cloche stanno in cima ai braccioli. Sul vetro restano mirino, bussola, obiettivo e messaggi. Le mani sulle cloche sono di nuovo modellate intere, nei colori del pilota.
- **Mech più nitidi e dettagliati**: sui portatili con due schede video l'app usa quella dedicata (`force_high_performance_gpu` in `electron/main.ts`). La vernice (`getWornPaint`) passa da 512 a 1024 punti e si ripete la metà: lamiere di tono diverso, portelli, prese d'aria, bulloni e scritte. Portello e bulloni in rilievo sugli spallacci. Via le righe di scansione sopra la scena.

### Corretto
- **La barra di caricamento restava allo 0% e poi saltava**: chi misurava l'avanzamento stava dentro lo stesso `Suspense` che aspettava i modelli, quindi nasceva a caricamento finito, e ogni modello in arrivo faceva rifare da capo la scena. Ora la scena si monta a passi quando i modelli ci sono tutti, la barra non torna indietro e scorre anche mentre la pagina lavora. Il rumore delle texture si calcola quattro volte più in fretta.
- **La scena restava a risoluzione ridotta** dopo il primo cambio di vista: a ogni render del `Canvas` R3F rimetteva il suo `dpr` e la regolazione adattiva non se ne accorgeva (`AdaptiveResolution` in `HangarScene.tsx`).

## [1.10.0] — 2026-12-21

### Aggiunto
- **Stanza dei collaboratori** (`src/net/`, `useRoomStore.ts`, `SquadPanel.tsx`, `server/`): nella scheda Missione si apre una stanza o ci si entra con un codice di sei caratteri, fino a quattro piloti; chi ospita sceglie la missione, ognuno si dichiara pronto con il proprio mech e si parte insieme. Il server è su Cloudflare; in sviluppo si usa quello locale (`npm run relay`).
- **Compagni in campo** (`net/mates.ts`, `field/Mates.tsx`): al poligono i piloti della stanza partono da piazzole affiancate e si vedono camminare, mirare e sparare, con nome e integrità sopra il mech e un segno azzurro su bussola e minimappa. I bersagli sono in comune, il fuoco amico non c'è.
- **Battaglia in comune** (`net/battle.ts`, `net/claims.ts`, `field/squad.ts`, `field/mission.ts`): Scontro, Resistenza e Incursione in squadra, con gli stessi ostili, reparti, caccia, edifici, depositi ed esito per tutti. Un ostile in più per ogni pilota oltre al primo, fino a sei insieme, al livello medio della squadra; mirano al pilota visibile più vicino. Chi è fuori combattimento aspetta gli altri sul campo. In squadra i mech ostili non si rubano.
- **Chi è fuori combattimento segue i compagni** (`field/spectator.ts`) con la camera esterna, e il rapporto di missione elenca la squadra con gli ostili abbattuti da ciascuno. Chi ospita, per rientrare a battaglia aperta, preme `T` due volte: la missione finisce per tutti.

### Modificato
- **I mech ostili si disegnano come figure fuse** (`fused` in `StaticBatch.tsx`): in uno Scontro da soli le chiamate di disegno scendono da 579 a 392 per fotogramma.

### Corretto
- **Chiusura immediata**: chiudendo mentre una missione si carica, la finestra restava aperta fino a due secondi e mezzo e la partita poteva non arrivare nel suo file. Ora sparisce subito e il salvataggio finisce dietro, con un'attesa massima di dieci secondi (`electron/main.ts`, `electron/flush.ts`).

## [1.9.0] — 2026-12-19

### Aggiunto
- **Tre piloti nuovi** (`data/crew.ts`): Sunniva Aas «Brina», ricognizione, livello 6, in corazza bianca da neve; Ivo Brandt «Incudine», assalto, livello 7, in corazza nera con l'imbraco rosso; l'Unità A-3 «Argo», tecnico, livello 6, un androide. Ognuno ha i suoi colori accanto al mech, in cabina e a piedi (`pilotPalette` in `figures.ts`) e il suo ritratto nel pannello Piloti.
- **Soldati e carri armati** (`field/units.ts`, `field/Units.tsx`): nelle missioni di combattimento scendono in campo reparti a terra, alleati e nemici. Quattro soldati e un carro stanno con il pilota, sei soldati e due carri nemici avanzano dagli ingressi degli ostili. Ognuno punta l'ostile più vicino che vede (mech, pilota a piedi o reparto), gli va incontro aggirando i palazzi e spara quando lo ha a tiro: i soldati con la carabina, i carri con granate che scoppiano. Un soldato cade come il pilota, un carro regge qualche colpo di mech e poi brucia. Soldato di Jungle Jim con la sua camminata; carri di kraytay, Joanthan To, samt2510 e Jeyhun1985 (CC BY 4.0).
- **Impianti abbandonati nelle piazze**: un cementificio (Metazeon) e due serbatoi del carburante (ittoKubashi7), solidi come i palazzi (CC BY 4.0).
- **Combattimento a piedi** (`field/infantry.ts`, `field/OnFoot.tsx`): sceso a terra il pilota ha una carabina (10 colpi al secondo, caricatore da 30, riserva di 150, `R` per ricaricare, clic per sparare) e una salute sua, che torna piano dopo sei secondi senza colpi. I colpi dei mech sono fatti per i mech: un proiettile pesante in pieno toglie quasi metà della salute, un missile o uno scoppio vicino è fatale, e anche i colpi che passano entro due metri o battono a terra accanto feriscono. Gli ostili mirano al pilota quando è più vicino del mech o il mech non combatte più. Con `V` lo si vede in terza persona; se cade, la missione finisce. Salute e munizioni sulla plancia.
- **Pilota automatico e lancio col paracadute** (`field/autopilot.ts`, `field/bailout.ts`): con `G` il mech si guida da solo, si gira verso l'ostile (o il bersaglio) più vicino, lo tiene a distanza di tiro e spara; con `Z` il pilota si lancia, il paracadute da assalto lo posa a terra in pochi secondi e il mech continua a combattere col pilota automatico, o gli resta vicino se non c'è nessuno a tiro. A piedi si corre con `WASD` e si guarda col mouse, i muri fermano; vicino al mech `Z` riporta a bordo. Se il mech va fuori combattimento con il pilota a terra si ferma e basta. Tasti nuovi nelle opzioni, avvisi sulla plancia.
- **Schermata di caricamento vera** (`BootScreen.tsx`, `SceneWarmup.tsx`, `useBootStore.ts`): la copertina d'avvio aspetta che modelli e texture siano caricati, compila tutta la grafica in una volta e tiene coperto l'hangar finché i fotogrammi sono regolari e le anteprime del catalogo sono fatte, con una barra d'avanzamento. Dopo trenta secondi si entra comunque. Se c'è una versione nuova la propone lì, prima di entrare (Aggiorna ora o Più tardi); in hangar resta il pulsante in alto.
- **Tre telai nuovi**, disegnati in codice come gli altri (`ChassisModel.tsx`, `rig.ts`): SHRIKE-6 HARRIER, leggero, un cuneo stretto proteso in avanti con la trave di coda e due oblò a fessura; CORVUS-8 BROADSIDE, medio, scafo basso a T con le armi dorsali sulle ali e la cabina incassata; TAURUS-6 BREACHER, pesante, gobba corazzata e sperone d'acciaio sul muso.
- **Gambe a zampa inversa** HERON R-BIPED (`legType: 'reverse'`): il ginocchio piega all'indietro, la cinematica ha un verso del ginocchio (`bend`), martinetti e ginocchiera stanno dalla parte giusta. Corrono più delle altre, scartano meno di lato e reggono poco carico.
- **Quattro armi nuove**: VAMPA F-6, lanciafiamme con un getto di fiamme al posto del tracciante e il suo rombo; FOLGORE E-5, plasma a carica che fa pieno danno solo se si aspetta un secondo e mezzo fra un colpo e l'altro; SCIAME G-12, mortaio a grappolo la cui granata si apre in sei bombette sopra il bersaglio; ARIETE H-1, un razzo pesante, lento, con un'esplosione larghissima. Hanno modelli loro (`flamer`, `hive`, `ram`; il FOLGORE usa `plasma`).
- **Tre mech nel catalogo**: SR-3 Scorridore (Meridian Dynamics, 11,4 m), Bordata FB-5 (Ferrum Atlas, 15,2 m) e Cuneo KX-6 (Korvax, 16,7 m). Si comprano dal Catalogo mech; i loro pezzi si producono e si potenziano come gli altri.
- I test di marcia fanno camminare, spingere, rovesciare e rialzare anche i tre mech nuovi.
- **Ironclad GR-1, il primo mech da un modello 3D importato**: «Mech gameready» di Dmitriev Nikita (CC BY 4.0) tagliato nei pezzi del rig (`data/skins.ts`, `parts/SkinParts.tsx`, `assets/models/ironclad.glb`). Telaio, gambe e braccia IRONCLAD: le gambe camminano con le articolazioni del modello, le mitragliatrici rotanti delle braccia e il lanciatore sopra la spalla si puntano e sparano dalle loro canne. Ridotto da 48 a 4 MB. Si compra dal Catalogo mech (Ferrum Atlas, 997.000 cr) ed è nei test di marcia.
- **Il relitto del colosso**: un gigante a quattro zampe con tre cannoni sul dorso, fermo nella piazza più vicina alla zona di sgancio in tutte e due le mappe; fa da riparo e da punto di riferimento e non si demolisce. Modello di Moon dong hwa (CC BY 4.0), semplificato da 391.000 a 39.000 triangoli (`assets/models/colossus.glb`, `Monument` in `FieldMap.tsx`).
- **Auto, camion, droni e carri armati veri** (tutti CC BY 4.0, autori in `assets/models/CREDITS.md`): le auto abbandonate nelle strade della missione vengono dal «Generic passenger car pack» di Comrade1280 (dieci modelli, uno per isolato e per posto, bruciate scurite); gli autotreni attorno all'hangar dal «Truck» di ROY; i droni di scorta hanno un modello per mestiere (Picchio di Ida Faber, Vespa di Lukas Bobor, Scudiero di Leksandr) e ondeggiano in volo; in ogni deposito c'è un carro armato a cuscino d'aria fermo, lo «Stormbringer-H4» di Treva, solido. Tutti ridotti a poche migliaia di triangoli con il colore nei vertici: da 165 MB a 1,1 MB. Le auto non proiettano ombra: costano mezzo millisecondo per fotogramma.

### Modificato
- **Il pilota da un modello vero** (`pilotPoses.ts`, `assets/models/pilot.glb`): accanto al mech e seduto in cabina c'è «Mech Pilot UN.» di gueriero (CC BY 4.0), con tuta di volo, imbracatura e casco; si colora con i colori di ogni pilota come prima. La posa seduta è ricavata piegando anche e ginocchia. Sulle cloche ci sono il suo avambraccio e il suo guanto (`pilotArms.ts`), e da fuori lo si vede seduto in ogni cabina: il vetro del tettuccio ora è semitrasparente (qualche decimo di millisecondo con sei mech in vista).
- **Passi in cabina senza scatti** (`FieldCamera.tsx`): il passo era un colpo secco che abbassava gli occhi fino a mezzo metro; ora è una molla smorzata che scende di 10-25 cm e torna. Gli occhi seguono lo scafo filtrati in quota, perché i rimbalzi delle sospensioni non arrivino alla testa, e tra un passo di fisica e l'altro il moto si prolunga con la velocità dello scafo (`field.player.velocity`), così l'avanzata è continua anche quando la fisica fa due passi in un fotogramma e nessuno nel successivo.

## [1.8.0] — 2026-12-18

### Aggiunto
- **Scala vera** (`lib/scale.ts`): un'unità di scena vale 3,3 m. I mech leggeri sono alti 11–12 m, medi e pesanti 15–18 m, il Titan quasi 29 m; persone, camion, container, ponteggi, palazzi, strade e distanze di tiro sono rifatti su quella misura.
- **Vista dell'hangar** (`HangarHub.tsx`): attorno ai sei mech stanno Officina, Potenziamenti, Mercato e Catalogo a sinistra, Piloti, Droni, Nave appoggio e Missioni a destra, ognuno con il suo stato in una riga; in basso la fila dei mech e «Al combattimento».
- **Schermata del mech** (`MechScreen.tsx`, `Showroom.tsx`): scelto un mech l'hangar si spegne e resta lui sulla sua piattaforma, con il pilota in piedi accanto. A sinistra valori, pilota e drone; a destra Armi, Build, Potenzia e Missione; in basso Hangar, mech precedente e successivo, Arsenale, Scheda tecnica e partenza.
- **Piloti** (`data/crew.ts`, `useCrewStore.ts`): sei piloti di quattro specialità. Elio Maran «Brace» è della casa e pilota ogni mech che non ne ha uno suo; gli altri si ingaggiano. Fanno esperienza in missione o al simulatore e, fino al livello 10, migliorano danno, corazza, sensori, ricarica, scudi, reattore e caricatori.
- **Potenziamento dei pezzi** (`data/tuning.ts`): ogni modello di pezzo sale fino al livello 6 con crediti, materiali e ore d'officina; il livello vale per tutti gli esemplari. Gli ostili restano di serie.
- **Droni di scorta** (`field/support.ts`, `Escort.tsx`): Picchio ripara, Vespa spara sull'ostile agganciato, Scudiero ricarica gli scudi. Uno per mech.
- **Nave appoggio Meridiana**: si carica con il danno inflitto; a barra piena `B` mette una salva sull'ostile agganciato. Quattro livelli.
- **Caccia in passaggio** (`field/airstrike.ts`, `Jets.tsx`): ogni minuto o poco più tre F-14 attraversano il campo in fila a bassa quota, con la scia scura dei motori e il rombo che sale e cala. Alleati, lasciano razzi a ricerca sugli ostili; ostili, li lasciano dove sta il pilota quando sganciano, dopo un avviso sulla plancia. Al poligono non passano. Modello di Muhamad Mirza Arrafi (CC BY 4.0, `assets/models/jet.glb`), ridotto da 34 MB a 340 KB.
- **Operai e pilota da un modello** (`figures.ts`, `assets/models/figure.glb`): le persone dell'hangar vengono da «Workmen» di Dakta.Grower.Nzl (CC BY 4.0), a grandezza vera, con tute e caschi di sei colori e in pose diverse. Dalla stessa figura, seduta e con la tuta di volo, viene il pilota che si vede in cabina guardando in basso.
- **Clic sul mech**: in hangar un clic su un mech apre la sua schermata; al passaggio del puntatore un anello ne segna la piattaforma (`BayPicker.tsx`).
- **Espulsione in prima persona** (`field/ejection.ts`, `Ejection.tsx`): il seggiolino parte a razzo sopra il mech, si apre il paracadute a spicchi, il pilota scende guardandosi attorno liberamente, l'elicottero di recupero arriva, lo aggancia con il verricello e lo riporta in hangar.
- **Elicotteri con un modello vero**: il CH-47 di Muhamad Mirza Arrafi (CC BY 4.0, `assets/models/chinook.glb`) al posto di quello disegnato in codice. Sono più piccoli e ne servono quattro per portare un mech, uno per golfare; le pale sono pezzi del modello che girano attorno ai loro mozzi, in versi opposti. Lo stesso modello recupera il pilota espulso.
- **Rialzo da solo**: un telaio caduto resta a terra due secondi e mezzo, poi gli attuatori lo raddrizzano. In missione una caduta non espelle più il pilota.

### Modificato
- **Cabina a telaio aperto** (`cabinGeometry.ts`): via i fianchi alti e il tetto pieno; restano i bracci articolati fino al parabrezza, il sedile, le colonne con gli schermi rossi e le pedane.
- I pannelli di destra (Build, Montaggio, Collaudo) e l'arsenale stanno ora nella schermata del mech; la partita salvata comprende piloti, livelli dei pezzi, droni e nave.

### Corretto
- **Cavi dell'elicottero**: mech, elicottero e cavi si aggiornavano in momenti diversi dello stesso fotogramma e i cavi restavano indietro. Ora si agganciano ai golfari sul ponte del mech e lo seguono.
- **Mech appeso**: è un pendolo sotto il gancio. Resta indietro quando l'elicottero parte, va avanti quando frena, oscilla e ruota piano sui cavi, e rimbalza appena quando la discesa cambia passo.

## [1.7.0] — 2026-12-18

### Aggiunto
- **macOS e Linux**: il flusso di pubblicazione costruisce anche i `dmg` per Mac con processore Apple e Intel e l'AppImage per Linux, e li allega alla stessa Release. L'AppImage si aggiorna da sola come il simulatore installato su Windows; su macOS il simulatore avvisa e apre la pagina di download. Su macOS i pulsanti della finestra stanno a sinistra della barra superiore.
- **Movimento laterale**: `A` e `D` spostano il mech di lato, a poco più di metà della velocità in avanti; sul gamepad la levetta sinistra. La virata a mano passa a `←` e `→`: lo scafo segue già lo sguardo.

## [1.6.1] — 2026-12-18

### Modificato
- **Crollo dei palazzi** (`FieldMap.tsx`): muri e solai cadono come pezzi rigidi, con la gravità. I muri si rovesciano verso dentro o verso fuori e sprofondano nel cumulo lasciando un moncone, i solai cadono quasi piatti, e il crollo attraversa il palazzo da un lato all'altro. Nei cedimenti i muri si spezzano a quote diverse e le finestre della parte rimasta non si schiacciano. Polvere dove ogni pezzo tocca terra, macerie che restano a lungo.
- Flusso di pubblicazione su `actions/checkout@v7` e `actions/setup-node@v7`, che girano su Node 24; anche la costruzione usa Node 24.

### Corretto
- **Mech che cadevano in missione**: in guida diretta i giroscopi riportano lo scafo dritto dopo un urto, un rinculo o una marcia contro un palazzo (`UPRIGHT_RATE` in `sim/suspensionSolver.ts`). Test con spinta laterale e muro su tutti e sei i mech.

## [1.6.0] — 2026-12-17

### Aggiunto
- **Catalogo d'armi a caricatori**: dieci armi standard al posto delle otto di prima, ognuna con taglia, caricatore e ricarica. Raffica L-12 e M-24 (mitragliatrici che accelerano dopo tre secondi e mordono gli scudi), Falco L-20 e M-40 (mitragliatrici a lunga gittata), Vortice S-3 (missili a ricerca, serve l'aggancio), Rovo R-4 (salve di razzi), Grandine A-9 (artiglieria a parabola), Egida (scudo), Maglio P-8 (fucile a pompa), Dardo C-11 (cannone di precisione). Le armi di prima diventano la nuova più simile nei salvataggi.
- **Taglie degli attacchi**: un'arma si monta solo su un attacco della sua taglia o più grande; l'hangar spiega perché rifiuta.
- **Scudi** anche sugli ostili: la scheda dell'ostile inquadrato mostra i punti che restano.
- **Aggancio** (`E` o clic destro, levetta destra premuta): l'ostile più vicino al centro del mirino resta agganciato; le armi lo seguono con l'anticipo ovunque guardi il pilota. Riquadro rosso sulla visiera.
- **Salto** (`Spazio`, levetta sinistra premuta): circa un terzo dell'altezza del mech; gli attuatori incassano l'atterraggio.
- **Cabina chiusa**: si guarda fuori solo dal parabrezza; fianchi, tetto e paratia sono pareti di strumenti con schermi, manopole, levette, tastierini e spie accese, e un fascio di cavi ad arco sul tetto.

### Modificato
- **Marcia a velocità costante**: con `W` il mech va subito alla sua velocità, al rilascio si ferma (guida diretta in `sim/suspensionSolver.ts`).
- **Busto quasi istantaneo**: lo scafo segue lo sguardo fino a 3 rad/s, le armi brandeggiano a 4,5 rad/s.
- **Camera dell'hangar**: in panoramica sta ferma davanti alla fila e si gira su se stessa, quanto basta a vedere tutti e sei i mech. Niente zoom né spostamenti, in panoramica e nelle baie.
- **Cabine esterne** incassate nel muso (`COCKPIT_SEAT` in `sim/rig.ts`): il tettuccio dei caccia esce dal naso, la cupola dal muso tozzo, la torretta dal tamburo, il ponte dalla plancia della cittadella. Tolti il muso a cuneo staccato davanti al tettuccio, gli anelli d'ormeggio e i fari a sbalzo.
- **Gambe sovraccariche o sottoalimentate** (`sim/suspension.ts`, `sim/suspensionSolver.ts`): gli attuatori lavorano oltre la targa invece di cedere e il mech marcia più piano; i cali di potenza tolgono spinta ai passi, non sostegno.

### Aggiunto
- **Partita su file continua**: *Ultima sessione* si riscrive ogni due minuti, alla chiusura e prima di installare un aggiornamento; se all'avvio la memoria interna è vuota, la partita si ripristina dal file più recente.
- Test di marcia di ogni scafo su ogni paio di gambe.

### Corretto
- Alcuni mech non camminavano: con gambe leggere sotto uno scafo pesante restavano fermi, con il reattore in deficit cadevano nei cali di potenza.
- **Cabina in prima persona** disegnata sopra il mondo (`CockpitInterior.tsx`): corazze, spalle e armi del mech non la attraversano più. La maniglia d'uscita gialla, che galleggiava fuori dal finestrino, è sul montante.

### Rimosso
- Edifici dentro l'hangar.

## [1.5.0] — 2026-12-17

### Aggiunto
- **Cabina**: quattro quadranti con le lancette vive (carburante, batteria, calore, velocità), orologio di missione, quadretto di armi e fumogeni, ventilatore, maniglioni, bocchette, estintore, pronto soccorso, fusibili, canaline, rete portaoggetti, tazza, lista dei controlli, una foto. Il pilota ha le braccia intere.
- **Firma degli eseguibili** pronta nel flusso di pubblicazione: parte da sola quando nel repository c'è un certificato.

### Modificato
- **Ordine di rotazione**: gira prima il busto, le gambe lo raggiungono a passi, e le armi puntano solo quando il busto è quasi allineato.
- **Ostili**: tengono il busto verso il pilota e si spostano di lato o all'indietro; sparano solo se sono rivolti verso di lui.

### Corretto
- **Passi** (`sim/gait.ts`, riscritto): ogni piede resta piantato in un punto del terreno. Prima pattinava di lato e nelle virate, e scivolava sotto il mech quando si fermava. Le gambe si aprono anche di lato e i piedi non si incrociano.
- Il piede non trema più mentre lo scafo avanza.

## [1.4.0] — 2026-12-17

### Aggiunto
- **Rapporto di missione** al rientro in hangar: ostili, colpi, precisione, danni, distanza, velocità, palazzi, stato del mech e paga.
- **Storico delle missioni** (scheda *Missioni*): carriera e ultime 200 missioni. Fa parte della partita: si salva da solo, si esporta e si ricarica con lei.

### Modificato
- **Scala**: un'unità della scena vale 50 metri (`lib/scale.ts`), quindi i mech sono alti 230-270 m e il Titan 436. In hangar centinaia di operai e autotreni minuscoli, ponteggi a 14 piani, edifici, piazzali di container, aria velata; oblò sui mech. In città grattacieli fitti di piani, case basse a tappeto, strade viste dall'alto, tralicci.
- **Misure mostrate** nella stessa scala: metri e chilometri, tonnellate, GW. Le velocità seguono la similitudine di Froude. La fisica non cambia.
- Moti dei mech più lenti, come si addice alla massa.

### Rimosso
- Arredi a misura d'uomo (banchi, muletto, fusti, sacchi di sabbia, auto, filo spinato).

## [1.3.0] — 2026-12-17

### Aggiunto
- **Tecnici in hangar** (`HangarCrew.tsx`): saldano, martellano, stringono, ispezionano, camminano. Saldatrice, martello, cricchetto, sfiati, muletto in retromarcia e altoparlante; il mech acceso ronza.
- **Terza persona** con il pulsante in alto o `V`: passaggio graduale, camera di spalla che non attraversa i muri e mirino che parte davanti al mech.
- **Fumogeni** (`C`, X sul gamepad): tre salve dai lanciatori sulle spalle, bloccano la vista di tutti.
- **Combattimento più leggibile**: conferma dei colpi, direzione del fuoco in arrivo, scheda dell'ostile, sibilo dei colpi mancati, canne che si arroventano, mech malridotti che fumano.
- **Orizzonte del campo** (`FieldBackdrop.tsx`): città fino a 580 m, torre televisiva o centrale, gru, colline, colonne di fumo, cielo con le nuvole.
- **Guida ai mech** (`docs/guida-mech.md`) e test di cortina, inerzia e conferme di colpo.

### Modificato
- **Mech**: vernice che si scrosta a scaglie sugli spigoli, snodi unti, scritte di servizio, luci di via, fari, lanciafumogeni, taniche e telo. Busto con inerzia, accensione con rimbalzo, piattaforma che gira, vapore dalle ventole.
- **Ostili**: cambiano verso, vacillano, si coprono e si ritirano quando sono malridotti.
- **Camera dell'hangar** vincolata ai mech; in una baia quelli che coprono la vista si nascondono.

### Corretto
- La sigla sul fianco e il nome sulle armi comparivano a frammenti: la fusione ne sovrascriveva le coordinate.

### Rimosso
- Vista Stazione (`E`).

## [1.2.1] — 2026-12-17

### Corretto
- Testo del pulsante di aggiornamento nella versione portatile.

## [1.2.0] — 2026-12-17

### Aggiunto
- **Aggiornamenti** (`electron/updates.ts`): il simulatore controlla su GitHub all'avvio e ogni 4 ore. La versione installata scarica da sola quella nuova, avvisa con una notifica di Windows e la installa alla chiusura, o subito con il pulsante *Aggiorna* in alto. La versione portatile avvisa e porta alla pagina di download. Le partite restano.

## [1.1.0] — 2026-12-17

### Aggiunto
- **Eseguibili su GitHub**: a ogni etichetta `v…` un flusso di lavoro costruisce installer e versione portatile e li allega alla Release (`.github/workflows/release.yml`).
- **Abitacolo in prima persona** (`CockpitInterior.tsx`, `cabinGeometry.ts`): plancia con tre schermi che funzionano (danni e riserve, navigazione, armi), pannello spie, cloche che si muovono con i comandi nelle mani del pilota, pedali, interruttori, piastrine che dondolano. I montanti del parabrezza cambiano con lo scafo. Il vetro si sporca e si crepa quando il mech è messo male.
- **Visiera del casco**: in cabina restano bussola, mirino, velocità, integrità e arma scelta; il resto è sugli schermi. Si accende all'atterraggio.
- **Discesa vissuta da dentro**: dopo l'arrivo lo sgancio continua dal posto di guida, e guardando in alto si vede l'elicottero.
- **Suoni**: battito delle pale e turbine, cicala per gli avvisi critici, mondo esterno ovattato dal vetro blindato.
- **Installer per Windows** (`npm run dist`, electron-builder): icona, collegamento sul desktop, disinstallazione che conserva le partite. Non è firmato: serve un certificato.
- **Partite salvate** (`lib/saves.ts`, *Opzioni* `P`): più partite con nome come file nella cartella dell'app, esportazione e importazione, nuova partita, cinque copie automatiche a rotazione.
- **Opzioni** (`OptionsPanel.tsx`, `useSettingsStore.ts`): volume, sensibilità dello sguardo, tasti di missione riassegnabili. In missione, opzioni e guida mettono in pausa.
- **Gamepad** in missione, con la disposizione standard.
- **Due missioni** (`field/missions.ts`): **Resistenza**, tre ondate di ostili, e **Incursione**, tre edifici da demolire segnati da una bandiera arancio. **Tre difficoltà** per numero, mira, danno e corazza degli ostili, con paga proporzionata.
- **Seconda mappa**, la **Zona industriale**: capannoni, silos, piazzali di container, aria più torbida.
- **Test automatici** (`npm test`): azienda, danni, salvataggi, mappe e marcia dei sei mech a pieno carico con le sospensioni vere.
- **Stazione esterna** (`StationExterior.tsx`): il portone del Titan è aperto; fuori piazzale con vie di rullaggio, piattaforme e navette, torre di controllo con radar rotante e luci d'ostacolo, hangar gemelli con pannelli solari, portali di montaggio, arena di prova, centrale a fusione, monorotaia, muro di cinta, montagne e cielo. Luce cotta nel colore per vertice. Vista **Stazione** con `E` (`CameraMode` `'station'`).
- **Cabine diverse per scafo** sul muso (`cockpitFrame` in `sim/rig.ts`, `ArmoredHead`, `FighterCanopy`, `CageDome`, `VisorTurret`, `CommandBridge` in `ChassisModel.tsx`); la camera in prima persona ci si siede dentro.
- **Vernice lucida** (trasparente su corazza, `MeshPhysicalMaterial` con `clearcoat`), acciaio più a specchio, **vetro delle cabine che riflette**.
- **Scintille dei circuiti** (`CircuitSparks.tsx`, `sparkBus`, `SparkAnchor`) con lo schiocco (`sound.zap`) e **spie di stato** animate (`statusGreen`, `statusAmber`).
- **Calcolatore di tiro** (`useFireControl`): colpo diretto sul mirino entro 8° dalla canna, alzo dei servocomandi per la caduta dei colpi (`WeaponMount` `muzzleSpeed`).
- **Missili a propulsione** (`ProjectileSystem`): lancio lento, accelerazione a 110 m/s², autodirettore verso il punto mirato, 9 s di volo, scia di fumo e fiammata.
- **Lo scafo segue lo sguardo**: senza A/D il mech vira verso dove guarda il pilota; dopo una virata da tastiera la vista resta solidale allo scafo per un secondo.
- **Nome Mech Simulator** e barra del titolo integrata (`titleBarStyle: 'hidden'` con i pulsanti di Windows disegnati sulla barra scura, che si trascina).
- **Cabina di pilotaggio** visibile su ogni scafo (`Cockpit` in `ChassisModel.tsx`): tettuccio vetrato, montanti, sedile, consolle, maniglioni e pioli.
- **Finiture delle armi** indipendenti dalla livrea (`WEAPON_FINISHES` in `lib/palette.ts`) e **verniciatura come lavoro d'officina** con ore e crediti (`requestPaint`, `paintJob`).
- **Risorse di missione**: carburante, batteria, lamiere e bulloni, scelti prima della partenza e mostrati nella **barra di missione** (`MissionBar.tsx`) con le munizioni per tipo. Riparazione in campo con `R`, rifornimento completo ai depositi.
- **Calore delle armi**: surriscaldamento, danno a ogni colpo oltre il limite, fusione; **sgancio** dell'arma selezionata con `X`.
- **Visiera olografica** azzurra con righe di scansione e **schema 2D del mech** con le parti colpite (`MechSchematic` in `FieldHud.tsx`).
- **Distruzione** (`field/destruction.ts`): punti struttura per palazzi e oggetti, due cedimenti e il crollo dei palazzi (`Demolition` in `FieldMap.tsx`), collider tolti, mech che sfonda i muri camminando.
- **Effetti** (`field/effects.ts`, `FieldEffects.tsx`): detriti di cemento con rimbalzi, polvere, fumo e fuoco istanziati, incendi persistenti, palla di fuoco delle esplosioni.
- **Cielo fisico** (`MissionSky.tsx`): modello di Preetham cotto in una cubemap a inizio missione, mappa d'ambiente dal cielo, foschia; ombre del sole su un riquadro più largo.
- **Suoni nuovi**: motori delle gambe continui, ammortizzatori a ogni passo, urti, esplosioni, crolli, sgancio delle armi, metallo che fonde; sobbalzo della cabina a ogni passo.
- **Animazioni** di comparsa di pannelli, schede, carte dell'arsenale, anteprime e messaggi della visiera, disattivate con la riduzione del movimento del sistema.
- **Elettronica di bordo** (`ElectronicsPart`, sesta categoria, campo `electronicsId` del loadout): 4 moduli standard e 2 Titan con radar, telemetro laser, stabilizzazione, guerra elettronica, collegamento dati e cablaggio. In missione: ostili visibili su bussola e minimappa entro il raggio del radar (cerchio sulla minimappa), distanza letta con l'errore del telemetro, dispersione in marcia ridotta dalla stabilizzazione, mira ostile allargata dal disturbo. Sullo scafo un albero radar, una cupola o una schiera di pannelli (`ElectronicsModel`). Sezione dedicata nella scheda del mech, con la distribuzione delle schede elettroniche nei moduli.
- **Anteprime 3D** (`components/thumbs/`): uno studio fuori schermo fotografa i modelli veri e le schede le mostrano nell'arsenale, nel montaggio, nella scheda del mech, nel catalogo, nell'officina e nella baia vuota. **Immagini dei materiali** nella barra delle risorse, nel mercato e in tutte le distinte.
- **Missioni sul campo** (`src/field/`, `components/3d/field/`): un quartiere semidistrutto di 480 × 480 m generato a isolati (`fieldMap.ts`), con collider per ogni edificio, tre depositi di munizioni e una griglia di strade. Il mech arriva appeso a due cavi sotto un **elicottero a due rotori** (`Helicopter.tsx`) e viene sganciato sulla piazzola.
- **Guida in prima persona** (`FieldCamera.tsx`): `W`/`S`/`A`/`D` per marciare e virare, mouse per sguardo e mira con il puntatore bloccato, `V` per la vista esterna, `1`–`4`/`0` per scegliere le armi, clic e `F` per sparare. Le torrette dorsali e le braccia ruotano verso il punto mirato entro i loro limiti (`WeaponMount`).
- **Plancia di comando** (`FieldHud.tsx`): bussola, vento, reticolo con tacche di caduta e telemetro, minimappa, integrità per zona, armi con munizioni e stato, messaggi, avvisi d'espulsione e rifornimento.
- **Vento** che devia i colpi in volo, **munizioni limitate** che pesano sul mech e si ricaricano ai depositi, **danni per zona** (struttura, nucleo, serbatoio, gambe, braccia; `field/damage.ts`) con perdita dal serbatoio, armi che si danneggiano, si inceppano e si distruggono, **espulsione** al 15% d'integrità.
- **Mech ostili guidati dal computer** (`Enemies.tsx`, `enemyRoster.ts`): pattugliano le strade, girano attorno agli edifici, ti cercano, tengono una distanza di tiro e sparano con le loro armi vere solo con la linea di tiro libera.
- **Recupero, perizia e officina** (`lib/repair.ts`): dopo un'espulsione la squadra di recupero riporta il mech; l'officina ripara pezzo per pezzo con materiali e ore proporzionali al danno, ricicla e sostituisce i pezzi distrutti, oppure rottama tutto il mech e la baia resta vuota finché non lo si ricostruisce.
- **Catalogo mech** (`data/mechCatalog.ts`): cinque modelli completi di tre aziende, consegnati nella baia scelta dopo 4–14 giorni.
- **Mech e armi separati**: interfaccia d'attacco standard (`MountInterface`) sempre visibile su piloni e avambracci, con tappi gialli quando è vuota; segnale olografico rosso di divieto davanti allo scafo di un mecha senza armi (`DisarmedHologram`).
- **Elementi di città semidistrutta** (`city/cityGeometry.ts`): palazzi in rovina con crolli, solai spezzati e ferri scoperti, macerie, auto bruciate, barriere New Jersey, sacchi di sabbia, filo spinato, container, torre di osservazione, fari, cartelli di distanza. Luci e audio da esterno, dissolvenza dal nero al cambio di luogo.
- **Scheda del mecha** (`MechDossier`, tasto `D`): profilo, qualità di combattimento, caratteristiche, armamento, prospetto quotato, distinta materiali, ore e fasi di costruzione.
- **Azienda e progressione** (`useCompanyStore`, `ResourceBar`, `CompanyPanel`): data simulata, crediti, materiali, magazzino moduli, produzione con tempi, mercato con consegne, prestiti da tre aziende, livelli d'accesso sbloccati dai collaudi certificati, licenza Titan.
- **Più dettaglio** su scafi, gambe, braccia e su tutte le armi.

- **Baia Titan** (`T`, tasto `6`): sesta baia al centro, dietro la prima fila, per una classe di mecha a sé, 1,6 volte la scala degli altri. Mecha di fabbrica: LEVIATHAN.
- **14 moduli di classe Titan** (2 telai, 2 gambe, 2 braccia, 6 armi, 2 reattori): il catalogo passa da 25 a 39. Ogni baia accetta solo i moduli della sua classe.
- **Suoni sintetizzati** con Web Audio, senza file: spari per tipo d'arma, impatti su acciaio, corazza e cemento, passi con servomotori, generatore al minimo e a regime, avvitatore pneumatico al montaggio, crollo del bersaglio e del mecha, rumore di fondo dell'officina. Riverbero di capannone, stereo e distanza dalla camera. Tasto `A` e pulsante **Audio** per accenderli e spegnerli (`src/audio/engine.ts`, `SoundBridge.tsx`, `useAudioStore.ts`).
- **Mecha con sagome diverse e lamiere curve**: un nuovo solido a sezioni (`Loft`) dà a ogni stile di telaio uno scafo suo — scatola corazzata smussata, guscio a goccia con tettuccio a bolla, carapace a cupola, torretta a tamburo, cittadella con plancia vetrata (nuovo stile `citadel` per il Titan CITADEL-1) — e a ogni modulo di gambe una carenatura sua. Spallacci a cupola per le braccia pesanti, omeri e avambracci arrotondati.
- **Hangar arredato**: carroponte, scaffalature porta pallet, banchi di lavoro, bombole, compressore, muletto, cabina di controllo, container officina, torri ombelicali accanto alle baie, condotte e lampade a campana.
- **Superfici realistiche** (`src/lib/surfaces.ts`): vernice consumata sui mecha (sporco, colature, graffi, giunti, rivetti, normal map), acciaio nudo per perni e pistoni, lamiera grecata alle pareti, cemento con macchie d'olio e crepe, sporco sui bordi degli oggetti, strisce di pericolo consumate sui bordi delle piattaforme.
- **Livello del mecha**: la media dei tier dei moduli montati (`computeBuildLevel`), mostrata nella scheda e usata per i collaudi.
- **Luci e ombre**: lampade del soffitto con una pozza di luce per baia, ombre morbide (VSM) da faro e lampade, riflessi sul metallo da una mappa d'ambiente generata all'avvio (`Lighting.tsx`).
- **Batch statico** (`StaticBatch`, `Segment`): le mesh di un mecha si fondono in una geometria per materiale.
- **Sonda del fotogramma** in sviluppo: `await __hangar.measure()` riporta tempo di GPU e CPU, draw call e triangoli.
- `src/sim/`: modello fisico puro (rig, masse, sospensioni, cinematica, balistica), condiviso da motore e statistiche ed eseguibile senza interfaccia.
- Scuotimento della camera su rinculo, impatti e cadute (`shakeBus` ora ha un consumatore).

### Modificato

- **Elicottero ridisegnato**: cellula con piloni, turbine, pinne, vetrata, oblò, rampa e carrello, vernice consumata. L'assetto viene dall'accelerazione, le pale si flettono, il flusso alza polvere, quattro bretelle reggono il mech, luci di via e lampeggianti.
- **Mech ridisegnati come macchine pesanti**: piastre sfaccettate e imbullonate su distanziali, spigoli smussati con il metallo a vista, fango sulle gambe, vernice satinata, vetri blindati fumé, lamiere di misure diverse, piedi con suola, tasselli e dita incernierate. Spallacci a falde al posto delle cupole.
- **Via il reattore dalla schiena**: sta dentro lo scafo. Dietro ci sono i portelli del vano motore con le feritoie, due ventole, gli scarichi con il coperchio a molla, ganci e cavo di traino. Il nucleo si colpisce solo dai portelli.
- **Camminata vera** (`sim/gait.ts`): il piede in appoggio resta fermo sul terreno, quello in volo torna avanti, la falcata si allunga con la velocità. Tallone che si stacca, dita che restano piatte, scafo che si carica sulla gamba in appoggio. Vale anche per gli ostili.
- **Martinetti idraulici** a cavallo di ginocchio e garretto: lo stelo esce e rientra quanto la gamba si apre.
- **Mech acceso in baia** (`IdleMecha.tsx`): respira, sposta il peso, prova il brandeggio delle armi. Spento con la riduzione del movimento del sistema.
- **Moti secondari**: antenne a frusta, ventole e scarichi che seguono lo sforzo, rinculo con freno e ricuperatore, canne rotanti che girano per inerzia, polvere sotto i piedi.
- **Esposizione all'aperto** più chiusa: la vernice non sbianca sotto il cielo.
- **Massa simulata dal vivo**: colpi sparati, carburante bruciato e armi sganciate alleggeriscono il corpo fisico, non solo la cifra in plancia.
- **REVENANT** di fabbrica con reattore ATLAS e senza railgun: cammina (5,9 m/s nella prova) e si può certificare. Chi aveva ancora quello vecchio lo trova aggiornato, con i pezzi tolti in magazzino.
- **Electron 45**, Vite 7, electron-vite 5: nessuna vulnerabilità nota nelle dipendenze dell'app.
- **Marcia più veloce**: bipede fino a 8 m/s (era 4,6), virata 1,05 rad/s. Accelerazione, frenata e curva limitate dal ribaltamento (`tipLimit` in `suspensionSolver.ts`, quota 0,36 del limite statico, 1,6 volte in partenza in avanti); i mech con il reattore in deficit marciano al 55%.
- **Gittate e velocità dei colpi** più alte per tutte le armi (per esempio railgun 420 m/s e 400 m, mortaio 62 m/s e 350 m); gli ostili sparano entro 260 m.
- **Sagome del poligono** colpibili solo dai proiettili: il mech le travolge invece di fermarsi contro (`RANGE_TARGET_GROUPS`).
- **Solo mech bipedi**: il quadrupede BASTION, i cingoli MK-4 e il quadrupede Titan MAMMOTH diventano BASTION SIEGE BIPED, MK-4 STRIDER e MAMMOTH T-STRIDER. GOLIATH e SENTINEL camminano su due gambe; i salvataggi vengono convertiti (`RETIRED_LEGS`).
- **Audio acceso per impostazione predefinita**: chiave nuova `mechsim.audio.v2`, una volta sola.
- Il generatore e i motori delle gambe in missione suonano dal mech, non dalla piattaforma dell'hangar.

- **Facciate dei palazzi**: texture da 1024 px su quattro moduli per quattro piani con pannelli prefabbricati, sei tipi di finestra, balconi, colature, colpi e crateri, mappa di rilievo, intonaco diverso per palazzo, tetti in cemento liscio.
- **Frenata** più decisa dell'accelerazione (1,7 volte): il mech si ferma in due o tre secondi invece di scivolare. Con gli attuatori senza margine il controllo di marcia tiene il mech fermo e la plancia lo segnala.
- I consumi sotto 1 MW si leggono in kW.
- **Collaudo = missione**: `T` parte con l'elicottero invece di avviare la prova sulla piattaforma. La certificazione arriva dal rapporto di fine missione (successo senza espulsione e senza avvisi critici), non più dal bersaglio dell'hangar. Un mech in recupero, da periziare, in riparazione o rottamato non parte.
- **Marcia comandata nelle sospensioni** (`suspensionSolver.ts`): l'attrito dei piedi insegue la velocità comandata, con accelerazione limitata, virata con una coppia pura sullo scafo, virata ridotta in velocità per non superare l'accelerazione laterale ammessa, e tutto più dolce quando gli attuatori sono vicini al limite. Fermo, il mech si comporta come prima: le cadute agli stress test sono le stesse.
- **Guida in app** aggiornata con i comandi del pilota.
- **Hangar ridisegnato come officina militare**: cemento, acciaio verniciato, segnaletica gialla, numeri di baia a stencil sul muro. Cinque mecha a ferro di cavallo attorno al Titan, al centro dietro di loro.
- **REVENANT su gambe GHOST V-BIPED** al posto delle ATLAS, per non avere due mecha con le stesse gambe e braccia: 18,6 t su 20 t di portata, cade 10 volte su 12 negli stress test (prima 8). Chi ha già una baia 05 salvata la vede cambiare solo con **Ripristina**.
- **Via i cartelli dall'hangar**: le informazioni sul mecha sono nella sua scheda.
- **Hangar più piccolo**: da 92 × 82 m, alto 26, a 64 × 80 m, alto 17.
- **Colori meno da videogioco**: tone mapping AgX, marcature delle livree spente, cartelli in lamiera con bulloni e ruggine invece della linguetta gialla, ottiche dei sensori meno luminose.
- **Formazione più stretta e camera più vicina**: le baie esterne passano da ±21 m a ±17,5 m dal centro, la panoramica da 52 m a 41,5 m, la vista baia da 14 m a 12 m.
- **Interfaccia ridisegnata**: superfici grigie, un solo accento giallo, nessun bagliore né gradiente. Font IBM Plex Sans e Mono, Saira Stencil One per le sigle. Testi in italiano corrente.
- **L'app si apre in panoramica**; i pannelli compaiono scegliendo una baia. Durante il collaudo l'arsenale si nasconde.
- **Prestazioni: 60 fps su GPU integrata** (prima 12–19 fps a risoluzione ridotta). Durante la raffica del Titan la risoluzione scende per qualche secondo all'80%. Materiali condivisi per livrea, hangar fuso in poche geometrie, luce cotta su soffitto e pareti laterali.
- **Ombre** congelate quando nulla si muove e ridisegnate a turni durante il collaudo. I due livelli di qualità ora differiscono solo per la risoluzione massima.
- **Risoluzione adattiva** rifatta: punta a 60 fps, parte dalla risoluzione piena, ignora gli inciampi isolati e scende solo dopo tre secondi lenti di fila.
- **Livree** opache con nomi italiani: grigio canna di fucile, bianco artico, rosso ossido, verde oliva, nero opaco, sabbia.
- **Bersaglio**: piastra d'acciaio con cerchi di mira; a zero si ribalta. Distanza definita per baia (`targetDistance`).
- **Vista baia** di tre quarti; regie dedicate per il Titan.
- I numeri aprono la baia anche dalla panoramica (`1`–`6`).
- **Struttura dei mecha** ridisegnata come camminatori pesanti: gambe digitigrade a tre segmenti con cosce corazzate e piedi artigliati, zampe da granchio per i quadrupedi, scafo a piastre inclinate con prua e piloni dorsali, braccia-arma con l'arma sotto l'avambraccio. Le gambe sono mosse da cinematica inversa: i piedi restano piantati mentre lo scafo si muove.
- **Fisica del collaudo** riscritta su basi reali: masse e baricentro dal catalogo, sospensioni molla-smorzatore con un raggio per punto di appoggio, attrito, controllo d'assetto entro i limiti degli attuatori, braccia su giunti rotoidali con servo.
- **Rinculo** come quantità di moto del proiettile (`projectileMass · muzzleVelocity`) applicata alla volata; le armi sono puntate da una soluzione di tiro.
- **Proiettili** con gravità e raycast contro i collider: colpiscono ciò che incontrano.
- **Stress test**: tre impatti da 6–16 kN·s; l'esito dipende da massa, appoggio e potenza disponibile.
- Postura dei bipedi allargata (`supportWidth` delle tre gambe bipedi).
- Diagnostica: nuovi campi `tipAngle`, `recoilTipRatio`, `rideSag`, `bottomedOut`; il rinculo è in kN·s.

### Corretto

- **Mirino fuori centro**: la croce era disegnata 20 px sopra il punto in cui puntano davvero le armi, e i colpi cadevano bassi.
- **Fine missione**: il mech spariva e la camera saltava alla piazzola appena arrivava il rapporto. Ora resta in campo fino al rientro.
- **Armi da mischia senza effetto**: la lama ora ferisce gli ostili davanti a sé entro la sua portata e gli edifici.
- **Esplosioni del pilota** che ferivano gli edifici vicini ma non gli ostili.
- **Magazzino**: un mech in recupero, in perizia, in riparazione o in verniciatura cedeva armi (anche distrutte) come nuove, si poteva ripristinare e riceveva i moduli appena prodotti.
- **Moduli pagati e mai montati**: senza un attacco libero, o con lo stesso pezzo già lì, la produzione partiva lo stesso. Lasciare un modulo sull'arsenale dopo averlo trascinato lo ordinava.
- **Consegne**: un mech nuovo arrivava su una baia in lavorazione, prendeva la vernice ordinata per il precedente e faceva sparire quello danneggiato. Ora aspetta, e il danneggiato si rottama.
- **Ripristina e Carica** cambiavano la livrea gratis.
- **Licenza Titan** non concessa quando la reputazione arrivava da un rimborso.
- **Orologio**: dopo la sospensione del computer passavano mesi simulati e scadevano i prestiti.
- **`T` tenuto premuto** avviava e interrompeva missioni a raffica, pagandole tutte; con un pannello aperto la missione partiva sotto il pannello.
- **Visiera illeggibile** contro il cielo: vetro più scuro, avvisi ambra e rossi più chiari.
- **Finestra stretta**: barre in alto tagliate a 1280 px. Intestazioni numeriche delle tabelle allineate ai valori.
- Colpo contato due volte con fotogrammi lenti, munizioni degli ostili consumate senza sparare, avviso di batteria muto nella missione successiva, velocità calcolata senza carburante e ricambi, numero di moduli senza l'elettronica, voto di gittata sempre al massimo, profili che parlavano ancora di quadrupedi e cingoli.
- **Electron**: una sola copia aperta alla volta (due si sovrascrivevano i salvataggi), un file trascinato sulla finestra non la porta più via dall'app, si aprono fuori solo link `https`.
- **Schermo nero in sviluppo** dopo un cambio di dipendenze: Electron teneva in cache un pezzo di Rapier della volta prima e ne caricava due copie.
- Revisione del codice nuovo: stato per missione non azzerato (velocità, telemetro, polvere degli urti), serbatoio squarciato non riparabile e perdita che restava, build salvate con le gambe ritirate non ricaricabili, avvisi di calore spenti dopo la batteria scarica, chiavi duplicate nei messaggi, texture degli effetti non liberate, massa non aggiornata con carburante e sgancio, oggetti senza geometria che perdevano il collider, barra spaziatrice che cambiava l'arma, avviamento del generatore ripetuto a ogni colpo, rapporto di missione sulla baia sbagliata.
- **Cadute in marcia**: la versione intermedia della marcia comandata faceva cadere i bipedi alla prima partenza. Ora tutte le build di fabbrica marciano, virano, frenano e fanno retromarcia con i tasti veri senza cadere; il REVENANT, che non regge la marcia, resta fermo.
- **Mech del pilota invisibile ai colpi nemici**: il suo filtro di collisione escludeva il livello dei proiettili e Rapier controlla i gruppi nei due sensi.
- **Ostili che camminavano dentro i palazzi** e sparavano nei muri.
- **Matrici ricalcolate per pezzi invisibili**: three.js aggiorna ogni fotogramma anche gli oggetti nascosti. In missione i mech fermi dell'hangar vengono smontati, e i pezzi già fusi nei batch saltano l'aggiornamento: in scontro gli oggetti della scena scendono da circa 9.000 a circa 4.200.
- **Il fuoco faceva crollare gli fps**: ogni colpo a segno aggiornava lo store e React ridisegnava tutti i mecha. Ora il modello si iscrive alla propria baia ignorando lo stato del bersaglio.
- **Scatto a ogni comando di collaudo**: `MechaModel` e `MechaArm` sono memoizzati.
- **Mecha che sparivano in sviluppo dopo una ricarica a caldo**: le geometrie fuse venivano liberate mentre erano ancora a schermo e three.js non le ricaricava. Ora si liberano un giro dopo, solo se nessuno le ha riprese.
- **Geometria del bersaglio ricreata a ogni collaudo** senza essere liberata.
- La risoluzione adattiva non scende più a ogni cambio di baia.
- **Hangar disegnato in ordine sparso**: pavimento e pareti venivano illuminati e poi coperti. Con un ordine di disegno esplicito la scheda video risparmia 5,5 ms a 1920×1080.
- **Mezzo secondo di blocco all'avvio di ogni collaudo**: il modello simulato veniva montato, disegnato pezzo per pezzo, fuso e caricato sulla scheda video in tre fotogrammi. Ora entra come transizione, si fonde un po' per fotogramma senza che i pezzi sciolti vengano mai disegnati, e il modello fermo resta a schermo finché l'altro è pronto. Restano da uno a tre fotogrammi di durata doppia.
- **Rientro dei mecha sgomberati dalla corsia di tiro**: venivano smontati e rifusi alla fine del collaudo del Titan (un fotogramma da 0,1 s). Ora vengono solo nascosti.
- **Shader degli effetti ricompilati a ogni collaudo**: three.js li scartava alla fine del collaudo precedente. `FxShaderKeeper` li tiene vivi dall'avvio.

### Rimosso

- Scorciatoie `F`, `S`, `M`, `R` in hangar: non facevano più nulla.
- La città-poligono statica (`city/ProvingGround.tsx`), sostituita dal quartiere delle missioni. Restano gli elementi di `city/cityGeometry.ts`.
- Fuoco, stress test, motori e bersaglio da tastiera (`F`, `S`, `M`, `R`) dalla guida: in missione i comandi sono quelli del pilota.
- Post-processing (`Effects.tsx`, bloom, SSAO, vignetta) e le dipendenze `@react-three/postprocessing` e `postprocessing`.
- La mappa d'ambiente con `Lightformer` (ora ne viene generata una più leggera, una volta sola all'avvio), nebbia, normal map, un faro per baia, barriere olografiche ed effetti luminosi decorativi.
- Riquadri e numeri di baia verniciati sul pavimento: la sigla ora sta sul cartello.
- Campi `accent` ed `emissive` dei moduli, `sector` delle baie, `TARGET_LOCAL_OFFSET` (sostituito da `targetLocalOffset(id)`), `PARTS_BY_CATEGORY` (sostituito da `partsFor`).

- Impulso di collasso per le build instabili, stabilizzazione PD e `RECOIL_SCALE`.
- Campi di catalogo non più usati: `recoil`, `recoilImpulse`, `plating`, `stride`, `weaponSlotsPerArm`, `hipWidth`, `shoulderY`.

## [1.0.0] — 2026-12-02

Prima release completa e giocabile del banco di prova.

### Aggiunto

- Applicazione Electron completa con renderer React Three Fiber e fisica Rapier.
- Hangar con 5 baie, piattaforme procedurali, barriere olografiche, decal e illuminazione dedicata.
- Catalogo di 25 moduli (4 telai, 5 gambe, 4 braccia, 8 armi, 4 reattori) e 6 livree.
- Pannelli HUD: Arsenale con ricerca e categorie, Build, Hardpoint, Collaudo, Log, Toast, Boot, Guida.
- Dock destro a schede (Build / Hardpoint / Collaudo) per evitare overflow verticale.
- Equipaggiamento con clic e drag & drop sui quattro hardpoint.
- Diagnostica completa: carico, potenza, corazza, rinculo, centro di massa, stabilità, baricentro e avvisi.
- Collaudo fisico con corpo composto, braccia su giunti sferici, rinculo reale, stress test e instabilità.
- Bersaglio corazzato con integrità 0–1000, flash, cedimento e reset.
- Proiettili balistici, missilistici ed energetici con hit test swept.
- Camera baia, panoramica e regia di collaudo specchiata per lato.
- Qualità AUTO / ALTA / BASSA con rilevamento GPU, DPR adattivo e post-processing modulare.
- Salvataggio/caricamento build e persistenza di baie e baia attiva in `localStorage`.
- Sequenza di boot, guida operativa e scorciatoie globali.
- Documentazione completa in `docs/`.

### Corretto

- **Fisica instabile a frame bassi**: passaggio da `timeStep="vary"` a passo fisso `1/60` con `updateLoop="independent"`. Prima, a 12–15 FPS, i vincoli si rompevano e il mecha si ribaltava da solo.
- **Rinculo eccessivo**: `RECOIL_SCALE` da 120 a 40; una volata da quattro armi spostava il mecha di oltre due metri.
- **Baricentro dietro il tallone**: ridotte densità e distanza dello zaino; piede fisico allungato per includere il tallone. Risolveva il ribaltamento lento della baia 5.
- **Soglia di stabilizzazione**: latch `tipped` da 0.55 a 0.35 e forza PD da 2200 a 3200, per non dichiarare “caduto” un mecha solo inclinato.
- **Proiettili che attraversavano il bersaglio**: hit test segmento–sfera con clamp del delta.
- **Danno attribuito alla baia sbagliata**: ogni proiettile usa il `bayId` di origine.
- **Due collaudi contemporanei**: `setActiveBay` termina il test precedente e logga l'interruzione.
- **Camera di test bloccata**: rimossa la parete olografica posteriore (collider mantenuti).
- **Finestra occlusa con simulazione ferma**: disattivati occlusione nativa, background timer throttling e renderer backgrounding.
- **Inquadratura baia 5 tagliata dal dock**: offset camera specchiato per le baie di destra.
- **Debug temporaneo**: rimossi `AEGIS_CAM` e `__AEGIS_DEBUG__` da `CameraRig`.

### Prestazioni

- Strisce di pericolo e raggi delle piattaforme in due batch `Instances` per baia (da 40 a 2 draw call).
- Mecha inattivi statici: nessun corpo rigido, nessuna simulazione.
- `ContactShadows` cotte una volta in qualità bassa.
- Luci dinamiche solo sulla baia attiva in qualità bassa.
- SSAO rimosso in qualità bassa; Bloom/ACES/Vignette mantenuti.
- `Environment` con `frames={1}`.
- Texture e decal procedurali in cache.
- Profilo misurato: i 4 mecha inattivi valevano ~48% del frame time; rimuovere il Bloom cambiava ~0.6 FPS.

### Documentazione

- README con avvio rapido, comandi, struttura e limiti.
- `docs/architettura.md`, `manuale-operativo.md`, `fisica.md`, `dati-e-catalogo.md`, `rendering-e-prestazioni.md`, `sviluppo.md`, `troubleshooting.md`.
- `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE` MIT.

### Limiti noti

- Una sola baia in collaudo fisico alla volta.
- Proiettili senza collisione con pareti e senza fisica completa.
- Armi da mischia senza danno al bersaglio.
- Gait procedurale cosmetico, non locomozione.
- Nessun audio.
- Nessuna suite di test automatica.
- Nessun packager configurato.
