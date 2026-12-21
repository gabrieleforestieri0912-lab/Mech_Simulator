# Verifica del prodotto: funzioni mancanti e punti deboli della simulazione

21 dicembre 2026, versione 1.11.0 (ramo `licenza-e-prova`, commit `b5e557b`).

Questo elenco decide il piano successivo. Ogni voce dice che cosa succede oggi, perché conta per chi compra il simulatore, impatto, costo in giorni di lavoro e rischio, con una misura o un riferimento a un file. Le voci sono in ordine di impatto diviso costo (alto = 3, medio = 2, basso = 1); a parità di rapporto viene prima quella col rischio più basso. La colonna «Bloccante» segna ciò che va risolto prima di mettere in vendita, qualunque sia la sua posizione.

## 1. Misure

### Prove e build

| Comando | Esito | Durata |
| --- | --- | --- |
| `npm test` | superato: 149 righe `ok`, nessun `not ok`, uscita 0 | 11 s |
| `npm run build` (typecheck + build) | superato, uscita 0 | 35 s |

Il file JavaScript del renderer, `out/renderer/assets/index-D8juPglq.js`, pesa **49.247.855 byte (49,2 MB)**. Dentro ci sono 25 modelli `.glb` e 71 suoni `.ogg` codificati in base64 (`data:model/gltf-binary;base64` ×25, `data:audio/ogg;base64` ×71): i soli `.glb` in `src/assets/models` sono 32.403.432 byte prima della codifica. Il CSS è 63 kB.

### Prestazioni

Renderer di sviluppo (`npx vite --config .claude/vite.web.config.mjs --port 5231`) in Edge senza finestra, guidato dal protocollo DevTools, viewport 1920×1080 a scala 1. Gli fps sono contati con `requestAnimationFrame` per 5 s, alla risoluzione che la regolazione adattiva aveva scelto in quel momento (colonna «Canvas»). GPU, CPU, draw call e triangoli vengono da `__hangar.measure(1920, 1080, 8)`, cioè sempre a risoluzione piena. Poligono e scontro sono missioni vere (`fieldStore.setMode`, poi `hangar.toggleTestMode`), misurate 4 s dopo l'inizio del combattimento. Una riga per scheda video; dove ci sono più misure riporto l'intervallo.

| Scheda video (`UNMASKED_RENDERER_WEBGL`) | Scena | fps | Canvas | GPU ms | CPU ms | Draw call | Triangoli |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Intel UHD Graphics (0xA7A8), D3D11 | Hangar, panoramica | 41,5–47,0 | 1248×702 (0,65) | 30,3–31,6 | 2,5–2,6 | 168 | 626.000 |
| Intel UHD Graphics (0xA7A8), D3D11 | Poligono | 46,2–55,4 | 1344×756 (0,70) | 11,4–12,8 | 2,0–4,8 | 36–98 | 287.000–391.000 |
| Intel UHD Graphics (0xA7A8), D3D11 | Scontro | 44,6–48,8 | 1344×756 (0,70) | 13,0–13,6 | 2,4–5,5 | 76–113 | 410.000–447.000 |
| NVIDIA GeForce RTX 3050 6GB Laptop, D3D11 | Hangar, panoramica | 60,0–61,9 | 1920×1080 | 4,6–5,1 | 2,8–4,1 | 168 | 626.000 |
| NVIDIA GeForce RTX 3050 6GB Laptop, D3D11 | Poligono | 62,3–77,3 | 1920×1080 | 0,7–2,7 | 1,8–3,4 | 36–98 | 287.000–391.000 |
| NVIDIA GeForce RTX 3050 6GB Laptop, D3D11 | Scontro | 60,0 | 1920×1080 | 3,2–3,4 | 2,7–4,0 | 74–112 | 410.000–447.000 |

Avvio, dalla navigazione alla scomparsa della copertina (`[data-cover]`):

| Build | Scheda video | Tempo |
| --- | --- | --- |
| sviluppo (vite) | Intel UHD | 12,9 s |
| sviluppo (vite) | RTX 3050 | 14,4 s |
| produzione (`out/renderer`, servito in locale), tre avvii | RTX 3050 | 11,4 s, 8,8 s, 9,0 s |

Nella build di produzione il file JavaScript è scaricato in circa 0,4 s e `DOMContentLoaded` arriva a circa 1 s: il resto è inizializzazione, decodifica dei modelli e compilazione degli shader dietro la copertina. Memoria JavaScript dopo l'avvio: 483 MB (produzione, RTX); 384–443 MB nelle sessioni di sviluppo dopo tre missioni.

**Cosa non ho misurato.** L'app Electron vera (solo il renderer in Edge senza finestra, come chiede `docs/rendering-e-prestazioni.md`); la produzione sulla Intel; gli fps durante il fuoco prolungato; la marcia del poligono, per cui ho inviato un `KeyW` sintetico senza verificare che il mech si muovesse. Edge senza finestra allinea i fotogrammi a multipli di 16,7 ms: gli fps sotto 60 sono medie di fotogrammi da 16,7 e 33,4 ms (p95 33,4 ms in tutte le righe Intel).

## 2. Elenco

| # | Voce | Impatto | Costo (giorni) | Rapporto | Rischio | Bloccante | Stato |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Testi pubblici che promettono più di quanto si misura | medio | 0,5 | 4,0 | basso | sì | fatta |
| 2 | Salto dei quadrupedi da 4 a 6 volte più alto degli altri | medio | 0,5 | 4,0 | basso | no | fatta (era un falso allarme della prova) |
| 3 | La copia «Ultima sessione» ignora i cambi dei soli piloti | basso | 0,25 | 4,0 | basso | no | fatta |
| 4 | Installatori non firmati (Windows e macOS) | alto | 1 | 3,0 | basso | sì | aperta |
| 5 | Nessuna gestione degli errori: schermo nero senza spiegazione | alto | 1,5 | 2,0 | basso | sì | fatta |
| 6 | Combinazioni di telaio e gambe provate solo in parte | basso | 0,5 | 2,0 | basso | no | fatta |
| 7 | Aggiornamenti legati alle Release del repository pubblico | medio | 1 | 2,0 | medio | sì | aperta |
| 8 | Modelli dei mech con autore e licenza da verificare | alto | 1,5 | 2,0 | alto | sì | aperta |
| 9 | Impostazioni video e audio ridotte all'osso | medio | 1,5 | 1,3 | basso | no | fatta |
| 10 | Pacchetto JavaScript da 49 MB con modelli e suoni in base64 | medio | 1,5 | 1,3 | medio | no | aperta |
| 11 | Curva economica scelta a occhio e mai provata | medio | 1,5 | 1,3 | medio | no | fatta |
| 12 | Nessun percorso guidato per il primo avvio | alto | 2,5 | 1,2 | basso | no | fatta |
| 13 | Hangar sotto i 60 fps sulla GPU integrata, anche a risoluzione minima | alto | 3 | 1,0 | medio | no | aperta |
| 14 | Proiettili e impatti creati e tolti con lo stato di React | basso | 1 | 1,0 | medio | no | aperta |
| 15 | In missione massa e inerzia non contano nella guida | alto | 4 | 0,75 | alto | no | aperta |
| 16 | Gravità di 9,81 in unità da 3,3 m | medio | 3 | 0,67 | alto | no | aperta |
| 17 | Solo italiano, testi scritti nel codice | alto | 7 | 0,43 | medio | no | aperta |
| 18 | Accessibilità parziale | basso | 2,5 | 0,4 | basso | no | aperta |
| 19 | Ostili cinematici, non simulati con le sospensioni | medio | 8 | 0,25 | alto | no | aperta |
| 20 | Contenuto: quattro modalità e due mappe | medio | 10 | 0,2 | medio | no | aperta |

### 1. Testi pubblici che promettono più di quanto si misura

- **Stato: fatta** (ramo `audit-correzioni`, commit «Testi: requisiti e funzioni allineati alle misure»). README e documenti dicono ora 60 fps con una scheda dedicata e 41–55 fps misurati sulla integrata, le quattro modalità, 168 draw call e 626.000 triangoli, e che in missione la guida diretta tiene il mech in piedi (il ribaltamento resta in hangar).

- **Oggi.** `README.md:167` dice «Pensato per 60 fps su una GPU integrata»: misurato, l'hangar sulla Intel UHD fa 41,5–47 fps con la risoluzione già al minimo (0,65) e le missioni 44,6–55,4 (§1). `README.md:127` dice «Due missioni», ma `src/field/missions.ts:23-26` ne definisce quattro (Poligono, Scontro, Resistenza, Incursione). `docs/rendering-e-prestazioni.md:39` riporta 123 draw call e 202.000 triangoli per la panoramica: oggi sono 168 e 626.000. `README.md:33` e `README.md:361` dicono che un mech sbilanciato può ribaltarsi anche in missione, ma in missione la guida diretta non lo fa mai cadere (voce 15).
- **Perché conta.** Chi paga confronta la pagina d'acquisto con quello che vede; una promessa sugli fps smentita al primo avvio porta rimborsi e recensioni negative.
- **Come correggere.** Riscrivere i requisiti con le misure di questa verifica («60 fps con una scheda dedicata; sulla integrata la risoluzione scende»), le quattro modalità, e togliere il ribaltamento in missione finché la voce 15 non è fatta.

### 2. Salto dei quadrupedi da 4 a 6 volte più alto degli altri

- **Stato: fatta, ma il difetto non c'era** (commit `2ce9512`). Era un falso positivo della prova: `tests/marcia.test.ts` faceva vedere ai raggi delle sospensioni anche i collider del mech (gruppo di collisione del mondo invece di `SUSPENSION_QUERY`, usato dall'app), così i quadrupedi si appoggiavano su sé stessi e salivano di 1–2 m/s. Con i gruppi veri ARACNIDE salta 1,56 e COLOSSO 1,62 altezze del modello, come i bipedi; i valori 6,02 e 9,55 sotto non sono mai stati reali. Il commit corregge la prova e vi aggiunge il tetto di 2,2 altezze.

- **Oggi.** Nella prova di guida (`npm test`, `tests/marcia.test.ts:263`) il salto, in altezze del modello, è 1,55–1,85 per tutti i bipedi, 6,02 per ARACNIDE e 9,55 per COLOSSO. La prova controlla solo il minimo (`run.jump > 0.6`, `tests/marcia.test.ts:261`), non un massimo. La spinta è `JUMP_SPEED * Math.sqrt(rig.scale)` in `src/sim/suspensionSolver.ts:398`, uguale per ogni tipo di gambe; la causa della differenza (massa o molle dei quattro appoggi) è da verificare.
- **Perché conta.** Un ragno da decine di tonnellate che salta come un palazzo è il genere di difetto che finisce nei video e smentisce «fisica reale».
- **Come correggere.** Trovare il termine che spinge i quadrupedi (probabilmente l'energia delle molle sui quattro appoggi all'atterraggio della richiesta), limitarlo, e aggiungere alla prova un tetto al salto per ogni mech.

### 3. La copia «Ultima sessione» ignora i cambi dei soli piloti

- **Stato: fatta** (commit `38c4ffa`): l'equipaggio entra nella firma della copia su disco.

- **Oggi.** `saveLive` in `src/lib/saves.ts:130-135` decide se riscrivere il file confrontando `hangar + company + builds`; `backup` (`src/lib/saves.ts:121`) confronta solo `company` e `hangar`. Il file contiene anche `crew` (`snapshot`, `src/lib/saves.ts:50`): un cambio che tocca solo piloti, potenziamenti o droni non riscrive la copia su disco. `localStorage` resta corretto.
- **Perché conta.** La copia su disco serve proprio quando `localStorage` va perso (`restoreIfMissing`): in quel caso si perdono i progressi dei piloti.
- **Come correggere.** Includere `crew` nella firma di `saveLive` e nel confronto di `backup`, con una prova in `tests/azienda.test.ts`.

### 4. Installatori non firmati (Windows e macOS)

- **Oggi.** `README.md:15-17`: su Windows compare «PC protetto da Windows» e bisogna scegliere *Esegui comunque*; su macOS l'app viene bloccata e va sbloccata da Impostazioni o da Terminale. `package.json` ha `"identity": "-"` per mac.
- **Perché conta.** Per un programma a pagamento l'avviso di SmartScreen o di Gatekeeper fa abbandonare l'installazione a una parte dei clienti e sembra malware.
- **Come correggere.** Certificato di firma del codice per Windows e conto sviluppatore Apple con notarizzazione, poi i campi di `electron-builder` descritti in `docs/sviluppo.md` §7. L'acquisto dei certificati è un'azione del proprietario, da fare solo dopo la sua conferma; il costo in denaro è a parte.

### 5. Nessuna gestione degli errori: schermo nero senza spiegazione

- **Stato: fatta** (commit `b4e5333`, `5d33a45`, `c3e33ba`, `211c129`, documenti in `6f7b8e3`): rapporto da copiare senza dati personali, schermata di spiegazione con «Riprova», avviso non bloccante e banda per la grafica persa, registro `errori.log` con tetto, ripresa dopo il crash della finestra.

- **Oggi.** Nessun `ErrorBoundary` né `componentDidCatch` in `src`, nessun ascolto di `webglcontextlost`, nessun `window.onerror` o `unhandledrejection`, e in `electron/main.ts` nessun `render-process-gone` né file di registro (ricerca nel codice). `docs/troubleshooting.md:211` elenca la perdita del contesto WebGL come errore noto.
- **Perché conta.** Un cliente pagante con lo schermo nero non sa cosa fare e non può mandare nulla di utile: ogni problema diventa una richiesta di rimborso.
- **Come correggere.** Un `ErrorBoundary` attorno all'app con «Riprova» e «Copia il rapporto»; sul `webglcontextlost` un messaggio e il ripristino del canvas; nel processo principale ricarica su `render-process-gone` e un registro nella cartella dati dell'app.

### 6. Combinazioni di telaio e gambe provate solo in parte

- **Stato: fatta** (commit `4788fa1`): la prova mette in piedi da ferme tutte le 186 coppie; cinque cadono e l'arsenale le vieta con il motivo scritto (PALADIN su SCOUT, HERON, TREADER e MK-4; TAURUS-6 su MK-4).

- **Oggi.** `tests/marcia.test.ts:235` prova le coppie dello stesso modello e «una su quattro delle altre»; `tests/marcia.test.ts:234` salta il PALADIN su gambe diverse dalle sue perché non sta in piedi. Interfaccia e missioni «si verificano a mano» (`README.md:369`).
- **Perché conta.** Il cliente monta qualunque coppia l'arsenale gli permetta: una combinazione che cade da ferma sembra un difetto, non fisica.
- **Come correggere.** Provare tutte le coppie (la prova intera dura 11 s, c'è margine), e per quelle che non reggono vietarle nell'arsenale o mostrare un avviso critico prima del montaggio.

### 7. Aggiornamenti legati alle Release del repository pubblico

- **Oggi.** `package.json` (`build.publish`) pubblica su GitHub `gabrieleforestieri0912-lab/Mech_Simulator`, e `electron/updates.ts` usa `electron-updater` su quelle Release (pagina di riserva `DOWNLOAD_PAGE`, riga 5). Il progetto della monetizzazione prevede il repository privato (`docs/superpowers/specs/2026-12-21-monetizzazione-design.md`).
- **Perché conta.** Con il repository privato gli aggiornamenti automatici smettono di funzionare per chi ha già installato; con quello pubblico gli installatori restano scaricabili da chiunque.
- **Come correggere.** Spostare gli aggiornamenti su un repository pubblico separato di sole Release o su un server di file, prima di rendere privato il codice. È fuori dal piano corrente: va pianificato insieme al repository privato.

### 8. Modelli dei mech con autore e licenza da verificare

- **Stato: fatta** (ricerca in `docs/superpowers/audit/2026-12-22-licenze-modelli.md`, sostituzione nel ramo `m-licenze`). Dei dodici file, sei sono CC BY 4.0 verificati e tenuti, con titolo, autore, profilo e modifiche in `CREDITS.md`: `battle` (Felipe Maciel), `tl22` (Comrade1280), `military` (Doaa Sheha), `camo` (Dmitriy Korotkov), `pvo` (Radika-ma), `ragno3` (Moon dong hwa). Sei sono stati tolti con i loro `.glb` e le specifiche di taglio: `riot` e `arctic` (CC BY-NC), `treader` (CC BY-NC-SA e concept di Jake Parker), `dva` (design di Blizzard), `ragno2` (provenienza incerta), `x10` (generato da IA, licenza non verificabile). I pezzi che li usavano portano un modello tenuto (`riot`→`camo`, `arctic`→`pvo`, `x10`→`ironclad`, `dva`→`military`, `treader`→`battle`, `ragno2`→`ragno3`; tabella in `docs/dati-e-catalogo.md`), con nomi, statistiche e prezzi invariati. Con i modelli nuovi tutte le 186 coppie di telaio e gambe restano in piedi e `UNSTABLE_PAIRS` è vuoto. La guida dell'app (sezione Crediti) elenca ora tutti i modelli CC BY con titolo, autore e licenza dalla fonte unica `src/data/credits.ts`, e `tests/crediti.test.ts` ferma `npm test` se un `.glb` non ha credito. Resta al titolare: salvare una copia datata della pagina di ogni modello tenuto e confermare quale copia di `battle` ha scaricato (Felipe Maciel o Shreyash) e che `camo` corrisponde al HAWK M-1.

- **Oggi.** `src/assets/models/CREDITS.md` dice per dodici file (`battle`, `tl22`, `riot`, `arctic`, `x10`, `military`, `ragno2`, `camo`, `pvo`, `dva`, `treader`, `ragno3`): «Autore e licenza da verificare». Sono i modelli di tutti i mech del simulatore tranne l'Ironclad (`ironclad.glb`, CC BY 4.0). In più `dva.glb` «rappresenta un mech molto riconoscibile di un videogioco commerciale» e `treader.glb` viene da un file chiamato `jake_parker_concept_mech_model.glb`, cioè dal disegno di un altro autore. I crediti nella guida (`src/components/ui/HelpOverlay.tsx:162`) citano solo alcuni modelli CC BY.
- **Perché conta.** Vendere modelli senza licenza commerciale espone a una diffida o alla rimozione dal negozio; il PALADIN può violare un marchio altrui anche con un altro nome.
- **Come correggere.** Ritrovare su Sketchfab o sui siti d'origine autore e licenza di ogni file; tenere solo quelli con licenza commerciale (CC BY o acquistata), sostituire `dva` e `treader` e gli introvabili, e mostrare tutti i crediti CC BY in una pagina dell'app. La sostituzione dei modelli scartati non è nel costo indicato.

### 9. Impostazioni video e audio ridotte all'osso

- **Stato: fatta** (commit `381bf1f`): schermo intero (`F11`), campo visivo, ombre, tre volumi (effetti, ambiente, allarmi) e asse verticale invertito.

- **Oggi.** Video: qualità auto/alta/bassa (`Q`, `src/store/useQualityStore.ts`), che cambia solo la risoluzione massima, e il limite degli fps (`FrameRate` in `src/components/ui/OptionsPanel.tsx`). Nessun schermo intero (nessun `setFullScreen` in `electron/`), nessun campo visivo regolabile (`COCKPIT_FOV` fisso in `src/components/3d/field/FieldCamera.tsx:232`), nessun interruttore per le ombre. Audio: un solo volume generale (`src/store/useAudioStore.ts`), senza effetti, ambiente e voci separati. Comandi: sensibilità e tasti di missione, ma niente asse invertito e i tasti dell'hangar non si cambiano.
- **Perché conta.** Chi compra un simulatore si aspetta queste voci; mancano nei primi minuti, quando si sistema il programma per la propria macchina.
- **Come correggere.** Schermo intero (con `F11`), campo visivo, ombre sì/no, tre volumi (effetti, ambiente, allarmi) e asse verticale invertito, tutti in `useSettingsStore` e nella scheda «Video, audio e comandi».

### 10. Pacchetto JavaScript da 49 MB con modelli e suoni in base64

- **Oggi.** 49,2 MB in un solo file (§1), perché i modelli sono importati con `?inline` (per esempio `src/components/3d/parts/SkinParts.tsx:5-13`, `src/components/3d/field/FieldMap.tsx:5-8`; la scelta è spiegata in `electron.vite.config.ts`) e i suoni allo stesso modo. Il base64 è un terzo più grande dei dati, e dopo la decodifica stringa e dati convivono in memoria: 483 MB di memoria JavaScript dopo l'avvio. L'avvio in produzione dura 8,8–11,4 s fino alla scomparsa della copertina (§1); quanto di questo tempo vada alla decodifica non l'ho misurato.
- **Perché conta.** Primo avvio lento e memoria alta su portatili da 8 GB, cioè proprio la fascia che il simulatore dichiara di sostenere.
- **Come correggere.** Togliere `?inline` e servire `.glb` e `.ogg` come file del pacchetto (Electron li legge dal disco), caricando quelli della missione solo all'ingresso in campo; misurare prima e dopo tempo d'avvio e memoria. Il rischio è nei percorsi dei file nell'app installata, motivo per cui oggi sono in linea: va provato sull'installatore, non solo in sviluppo.

### 11. Curva economica scelta a occhio e mai provata

- **Stato: fatta** (commit `16832b0`, `8eafc72`, `509fa9b`): simulatore di carriera, curva misurata e livello 3, livello 4 e licenza Titan a 30, 90 e 180 missioni superate; il livello per baia si ricorda. Carriera simulata: 2,0 ore al livello 3 e 12,0 ore alla licenza Titan (prima 0,13 e 0,20); la prova economia è in `npm test`.

- **Oggi.** `src/lib/economy.ts` fissa `START_CREDITS = 2_400_000`, `TEST_FEE = 12_000`, premio di `55_000 × livello` (`testReward`), reputazione 60 per i Titan, materiali iniziali `{ steel: 36, titanium: 2400, … }` (2.400 di titanio contro 36 di acciaio, senza spiegazione nel codice). Le prove di `tests/azienda.test.ts` controllano le regole (pezzi, recupero, prestiti), non quanto tempo o quante missioni servono per arrivare al livello 3, al 4 o alla licenza Titan.
- **Perché conta.** Se la progressione è troppo rapida il cliente finisce tutto in una sera; se è troppo lenta si ferma prima della fine della prova.
- **Come correggere.** Uno script che simula una carriera con le regole vere (`useCompanyStore` in Node, come le prove) e stampa giorni e missioni per ogni traguardo; poi tarare le costanti su un obiettivo scritto (per esempio livello 3 in due ore di uso) e fissarlo in una prova.

### 12. Nessun percorso guidato per il primo avvio

- **Stato: fatta** (commit `2191970`): percorso guidato di sei passi, saltabile e richiamabile dalle Opzioni.

- **Oggi.** Non c'è un tutorial né una prima missione guidata: la ricerca di «tutorial», «benvenut», «primo avvio» in `src` non trova nulla. L'aiuto è la guida a schermo intero del tasto `H` (`src/components/ui/HelpOverlay.tsx`) e il manuale (`docs/manuale-operativo.md`). L'app si apre sulla panoramica, senza pannelli (`docs/manuale-operativo.md:7`), con nove pannelli d'azienda, sei baie, 58 moduli e quattro modalità.
- **Perché conta.** Con la prova di 7 giorni, chi non capisce nei primi minuti come partire in missione non arriva mai a pagare.
- **Come correggere.** Un percorso di cinque o sei passi al primo avvio (aprire una baia, montare un'arma, leggere un avviso, partire al poligono, rientrare), con suggerimenti sopra i controlli veri, saltabile e richiamabile dalle Opzioni.

### 13. Hangar sotto i 60 fps sulla GPU integrata, anche a risoluzione minima

- **Oggi.** Sulla Intel UHD la panoramica costa 30,3–31,6 ms di GPU a 1920×1080 e gira a 41,5–47 fps con la risoluzione adattiva già al minimo (0,65, `docs/rendering-e-prestazioni.md` §6); in missione 44,6–55,4 fps a 0,70 (§1). I triangoli della panoramica sono 626.000, il triplo dei 202.000 documentati prima dei modelli `.glb` (24.000–31.000 triangoli per mech secondo `src/assets/models/CREDITS.md`). Sulla RTX 3050 tutto è a 60 fps pieni. La ripartizione dei 30 ms fra mech, capannone e stazione non l'ho misurata.
- **Perché conta.** Molti portatili da ufficio e da studio hanno solo la integrata, e la prova gratuita è il momento in cui lo scoprono.
- **Come correggere.** Misurare con `__hangar.measure` la scena senza mech e con un mech solo per trovare dove vanno i millisecondi; poi una versione ridotta (8.000–10.000 triangoli) di ogni `.glb` per la panoramica e i mech fermi, tenendo quella piena per la baia aperta e la missione.

### 14. Proiettili e impatti creati e tolti con lo stato di React

- **Oggi.** In `src/components/3d/ProjectileSystem.tsx:290-337` ogni colpo, impatto e scintilla fa un `setState` che copia l'array (`[...current, projectile]`, `filter`, `slice`) e monta o smonta un componente `Tracer` (`:566`). `docs/rendering-e-prestazioni.md` §8 dice che i proiettili passano per `ref` e `useFrame`, mai per lo stato: vale per il volo, non per la nascita e la fine. Nelle misure senza fuoco la CPU d'invio è 1,8–5,5 ms; sotto raffica non l'ho misurata.
- **Perché conta.** Il fuoco è il momento in cui il cliente guarda gli fps; il documento stesso indica le riconciliazioni di React come il rischio maggiore per i 60 fps.
- **Come correggere.** Un serbatoio fisso di 160 traccianti in una `InstancedMesh`, con nascita e fine scritte in un array mutabile come fa già `src/field/effects.ts` per detriti e fumo; misurare prima e dopo con il profiler durante la raffica di un Titan.

### 15. In missione massa e inerzia non contano nella guida

- **Oggi.** In missione `PhysicsMecha` attiva la guida diretta (`src/components/3d/mecha/PhysicsMecha.tsx:137`). In quel modo la velocità comandata si impone allo scafo senza rampe (`src/sim/suspensionSolver.ts:324-329`, `:439-447`), i giroscopi lo raddrizzano e la caduta è esclusa (`justFell` richiede `!s.direct`, `:284`). La prova di guida lo conferma: ogni mech, dal leggero al Titan LEVIATHAN e al COLOSSO, arriva a regime in 0,05 s, si ferma in 0,07 s e vira a 2,93 rad/s (`npm test`, «guida …»). I limiti di ribaltamento (`TIP_SAFETY`, `DRIVE_ACCEL`, `LATERAL_ACCEL`) agiscono solo in hangar. La velocità massima dipende dal carico (`PhysicsMecha.tsx:153`), l'accelerazione no.
- **Perché conta.** La promessa del prodotto è «ogni modifica cambia massa e comportamento» (`README.md:31-33`); in missione, dove il cliente passa il tempo, un Titan si guida come un mech leggero.
- **Come correggere.** Tenere la guida diretta ma con accelerazione e frenata limitate da `tipLimit` e dalla massa, e la virata dall'inerzia; aggiornare le soglie di `tests/marcia.test.ts:255-261`. Rischio alto: cambia la sensazione di guida in tutte le missioni.

### 16. Gravità di 9,81 in unità da 3,3 m

- **Oggi.** La scena lavora su un modello in cui un'unità vale 3,3 m (`WORLD_SCALE`, `src/lib/scale.ts:14`), e velocità e lunghezze si mostrano moltiplicate per 3,3. La gravità però è 9,81 unità/s² (`src/components/3d/HangarScene.tsx:164`, `GRAVITY` in `src/sim/suspension.ts:10`): in metri veri sono circa 32 m/s². Cadute, salti e caduta dei proiettili balistici (`ProjectileSystem.tsx:393`) vanno 3,3 volte più in fretta di quanto direbbe la scala mostrata; per i razzi d'artiglieria c'è un ulteriore `LOB_GRAVITY = 3` (`src/sim/ballistics.ts:41`). I detriti usano 9,81 a parte (`src/field/effects.ts:273`).
- **Perché conta.** Chi conosce la balistica vede proiettili che cadono troppo e mech che saltano e ricadono come oggetti piccoli; è un'imprecisione di fondo per un simulatore.
- **Come correggere.** Portare la gravità a 9,81 / 3,3 ≈ 2,97 unità/s² e ritarare sospensioni, salto, gittate e calcolatore di tiro, con le prove di marcia e combattimento come rete. Rischio alto: tocca quasi tutte le tarature di `docs/fisica.md` §11.

### 17. Solo italiano, testi scritti nel codice

- **Oggi.** Nessun modulo di traduzione in `src` (ricerca di `i18n`, `useTranslation`, dizionari: nulla). Tutti i testi dell'interfaccia sono stringhe italiane nei componenti; in inglese c'è solo un paragrafo del README (`README.md:25-29`). `docs/sviluppo.md:318` lo mette già in programma.
- **Perché conta.** Il mercato dei simulatori è soprattutto in inglese: solo italiano limita i possibili clienti.
- **Come correggere.** Estrarre i testi in un dizionario per lingua, aggiungere l'inglese e la scelta nelle Opzioni; anche in inglese il programma resta un simulatore («simulator»).

### 18. Accessibilità parziale

- **Oggi.** La preferenza di sistema «riduci il movimento» è letta in tre file (`CockpitInterior.tsx:62`, `HangarCrew.tsx:27`, `MechaAssembly.tsx:17`), non per scuotimento della camera e transizioni; non c'è dimensione del testo regolabile né una scelta per il daltonismo (spie verdi e ambra, arco rosso del fuoco in arrivo). Gli attributi `aria-` e `focus-visible` compaiono 84 volte in `src`. `docs/sviluppo.md:319` lo ha già in programma.
- **Perché conta.** Poco per la maggior parte dei clienti; per alcuni rende il simulatore inutilizzabile, e alcuni negozi lo chiedono.
- **Come correggere.** Un'opzione «riduci il movimento» che spegne scuotimento e transizioni, la scala del testo dell'interfaccia e colori alternativi per spie e indicatori.

### 19. Ostili cinematici, non simulati con le sospensioni

- **Oggi.** `README.md:357`: i mech ostili sono corpi cinematici che seguono le strade, non hanno la fisica del mech del pilota: il loro vacillare sotto i colpi è un'animazione, non la risposta di massa e sospensioni (`src/components/3d/field/Enemies.tsx`).
- **Perché conta.** La differenza si nota negli scontri ravvicinati; è un argomento di vendita in meno, non un difetto che blocca.
- **Come correggere.** Dare agli ostili lo stesso risolutore delle sospensioni del pilota, almeno al più vicino; prima misurare il costo di CPU con tre e con sei ostili.

### 20. Contenuto: quattro modalità e due mappe

- **Oggi.** Quattro modalità (`src/field/missions.ts:23-26`) su due mappe (`MapId = 'district' | 'industrial'`, `src/field/missions.ts:10`), con tre difficoltà; nessuna campagna o sequenza di missioni con una storia.
- **Perché conta.** Decide quante ore di uso giustificano il prezzo; con la prova di 7 giorni il cliente può vedere tutto prima di pagare.
- **Come correggere.** Una catena di contratti che usa le modalità esistenti con obiettivi e premi crescenti costa meno di una mappa nuova e allunga l'uso; una terza mappa dopo.

## 3. Cosa è solido

Per completezza, ciò che la verifica non ha trovato da correggere: le 149 prove passano in 11 s; la marcia, gli urti e il rialzo di sedici mech sono provati con la fisica vera (`tests/marcia.test.ts`); sulla RTX 3050 tutte le scene stanno a 60 fps con 0,7–5,1 ms di GPU sui 16,7 disponibili; detriti, fumo e fiamme usano serbatoi fissi (`src/field/effects.ts:11-14`); il risolutore delle sospensioni riusa i suoi vettori invece di crearne a ogni passo (`createSuspensionSolver`); nel codice non ci sono `TODO` né `FIXME` (`grep -rn "TODO\|FIXME" src electron server/src`: solo corrispondenze casuali dentro file `.glb`).
