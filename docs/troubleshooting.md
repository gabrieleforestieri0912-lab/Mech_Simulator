# Troubleshooting

Problemi comuni, cause probabili e soluzioni. Comandi per Windows/PowerShell; su macOS/Linux adatta i percorsi.

## Avvio

### Windows dice che l'installer non è sicuro

Il file non contiene virus: manca la firma di un editore verificato. Scegli *Ulteriori informazioni* e poi *Esegui comunque*. Per controllare che il download sia quello giusto, confronta l'impronta con `SHA256SUMS.txt` della stessa Release:

```powershell
Get-FileHash .\Mech-Simulator-Setup.exe
```

Come si toglie l'avviso per tutti: [sviluppo.md](sviluppo.md), voce *Firma*.

### macOS dice che l'app non può essere aperta

L'app non è firmata da uno sviluppatore Apple. Dopo il primo tentativo apri *Impostazioni di Sistema → Privacy e sicurezza* e scegli *Apri comunque*. In alternativa, da Terminale:

```bash
xattr -dr com.apple.quarantine "/Applications/Mech Simulator.app"
```

### Su Linux l'AppImage non parte

Rendila eseguibile con `chmod +x Mech-Simulator.AppImage`. Se compare un errore su FUSE installa `libfuse2` (su Ubuntu 24.04 `libfuse2t64`), oppure avviala con `./Mech-Simulator.AppImage --appimage-extract-and-run`.

### `npm install` fallisce o Electron non viene scaricato
- Verifica Node 20+ e npm 10+: `node -v`, `npm -v`.
- Dietro proxy/firewall, Electron scarica il binario da GitHub: controlla la connessione o configura `ELECTRON_MIRROR`.
- Cancella `node_modules` e `package-lock.json` solo se necessario, poi reinstalla.
- Su Windows, evita percorsi con caratteri non ASCII se il download si blocca.

### `npm run dev` non apre la finestra
- Guarda l'output del terminale: errori di main/preload compaiono lì.
- Verifica che la porta del dev server non sia occupata (Vite sceglie una porta alternativa, ma il main deve ricevere `ELECTRON_RENDERER_URL`).
- Chiudi eventuali processi Electron rimasti:

```powershell
Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force
```

### La finestra si apre ma resta nera
1. Apri i DevTools (`Ctrl+Shift+I` in sviluppo) e controlla la console.
2. Verifica che il canvas abbia un contesto WebGL2: aggiorna i driver GPU.
3. Prova `Q` per passare a *bassa*.
4. Se hai modificato `HangarScene`, controlla che `<Canvas>` e `<Physics>` non abbiano errori di suspense.
5. In produzione verifica che `out/renderer/index.html` esista dopo `npm run build`.

### `npm start` mostra una versione vecchia
`npm start` esegue la build già presente in `out/`. Rilancia `npm run build` prima.

## Prestazioni

### FPS bassi
Con una scheda video dedicata il riferimento è 60 fps a risoluzione piena; con una Intel UHD integrata la risoluzione scende per restare fluidi e nelle scene più pesanti si misurano 41–55 fps. Se sei sotto:
- Controlla il suggerimento sul pulsante **Qualità**: se la scheda è `SwiftShader`/`llvmpipe`, stai usando il rendering software.
- Premi `Q` fino a *bassa*.
- Chiudi i programmi che usano la scheda video (browser con video, editor 3D, overlay).
- La risoluzione della scena scende da sola fino a 0,65 per tenere i 60 fps: se l'immagine 3D è sgranata, è quello.
- Sui portatili con due schede video il suggerimento su **Qualità** deve nominare quella dedicata. Se nomina l'integrata, assegna all'app *Prestazioni elevate* in Windows, *Impostazioni → Sistema → Schermo → Grafica*.
- Se il calo arriva solo durante il fuoco o a ogni comando, è React che ridisegna la scena: vedi [rendering-e-prestazioni.md](rendering-e-prestazioni.md#8-react-non-deve-ridisegnare-la-scena).

### Un mecha sparisce dopo una modifica al codice
Capita solo in sviluppo, con la ricarica a caldo: una geometria fusa ancora a schermo è stata liberata. `StaticBatch` lo evita rimandando la liberazione; se hai toccato quel file o hai aggiunto un componente che chiama `dispose()` nella pulizia di un effetto, controlla lì. `Ctrl+R` ricostruisce la scena.

### La simulazione rallenta quando copro la finestra
È atteso che il rendering cali, ma la fisica non dovrebbe fermarsi: il main disattiva l'occlusione e il background throttling. Se la fisica si blocca:
- verifica di aver avviato l'app dal codice aggiornato (`npm run build`);
- controlla che `electron/main.ts` contenga gli switch `disable-background-*`;
- su Windows alcuni driver/overlay possono comunque sospendere il compositing.

### La finestra occlusa misura ~1 FPS
Normale: il compositore non disegna una finestra non visibile. Per misurare gli FPS porta la finestra in primo piano. Non usare le misure in background come benchmark.

## Collaudo e fisica

### Il mech non si muove e la batteria è a zero
Carburante finito, poi batteria scarica: torna a un deposito prima. Si vede nella barra di missione.

### Un'arma non spara più
Guarda lo stato nella visiera: *surriscaldata* (aspetta che si raffreddi), *fusa* o *sganciata* (va sostituita in officina), *scarica* (deposito), oppure batteria scarica per le armi a energia.

### Non sento nulla in missione
Controlla *Audio* nella barra in basso dell'hangar (`A`). Dalla versione con il nuovo nome l'audio riparte acceso una volta.

### Il mech resta fermo anche se premo W
La plancia dice «Attuatori delle gambe al limite»: con un deficit di potenza o troppo peso il controllo di marcia non lo muove, per non farlo cadere. Monta un reattore più potente o alleggerisci.

### Le anteprime dei pezzi restano vuote
Lo studio fotografa un pezzo alla volta: al primo avvio di una categoria servono un paio di secondi. Se restano vuote, guarda la console: un modello che lancia un errore blocca la sua foto.

### Il mech cade camminando
- Se ha avvisi critici è il comportamento previsto: con un deficit di potenza sulle gambe il controllo di marcia ammorbidisce tutto, ma a un certo punto i pad posteriori saturano.
- Le altre cinque configurazioni di fabbrica marciano, virano, frenano e fanno retromarcia senza cadere (prova in [fisica.md](fisica.md#marcia-comandata-missione)). Se una cade, verifica di non aver toccato `DRIVE_ACCEL`, `LATERAL_ACCEL` o `TURN_ACCEL` in `src/sim/suspensionSolver.ts`.
- Un carico pieno di munizioni pesa: con la scheda *Collaudo* si vede la massa in missione.

### Il mecha “vibra” o affonda nel terreno
- Assicurati che il passo fisico sia `timeStep={1/60}` e `updateLoop="independent"`.
- Un frame molto lungo con `timeStep="vary"` rende instabili i vincoli.
- Controlla di non aver aumentato troppo le densità o gli impulsi di stress.

### I colpi non arrivano sul bersaglio
- Non c'è aggancio: le armi vanno dove guardi. Mira sulla piastra, non alla base del sostegno.
- A distanza alza il tiro seguendo le tacche del reticolo e correggi controvento (freccia del vento sulla plancia).
- Le torrette dorsali e le braccia hanno limiti di brandeggio: oltre, gira lo scafo.

### I mech ostili non mi colpiscono mai, o mi colpiscono attraverso i muri
- Se hai cambiato `collision.ts`: il filtro del mech del pilota deve includere il livello dei proiettili, altrimenti i raggi nemici lo attraversano.
- Gli ostili controllano la linea di tiro dalla bocca dell'arma: se ne vedi uno sparare in un muro, guarda che le impronte degli edifici in `fieldMap.ts` corrispondano ai collider.

### `T` non fa partire la missione
Il mech della baia è in recupero, in perizia, in riparazione o è stato rottamato: il pannello *Collaudo* dice perché e porta all'officina.

## Azienda e progressione

### Non riesco a montare un modulo
Leggi la riga sotto la sua scheda nell'arsenale: o manca il livello d'accesso (si ottiene con collaudi certificati, pannello *Licenze*), o mancano materiali (*Mercato* o *Prestiti*), o è già in produzione (*Officina*).

### Il collaudo non viene certificato
La missione deve chiudersi con successo senza espulsione, e la build non deve avere avvisi critici: un deficit di potenza basta a negare la certificazione. Una missione interrotta con `T` non conta.

### Il tempo non scorre
Il tempo simulato scorre sempre alla stessa velocità; per far passare mezza giornata subito usa *Avanti di 12 ore* nella seconda barra. Il tempo avanza solo con l'app aperta.

## Suoni

### Non si sente niente
- Controlla il pulsante **Audio** nella striscia in basso (tasto `A`): deve dire *acceso*.
- In un browser il contesto audio parte solo dopo un clic o un tasto: fai clic una volta nella finestra. L'app Electron non ha questo limite.
- Il volume di sistema e il dispositivo di uscita sono quelli di Windows: l'app non ne sceglie uno suo.

### I suoni gracchiano o arrivano in ritardo
Il thread audio non riceve abbastanza tempo. Chiudi altri programmi pesanti; in sviluppo, gli strumenti di profilazione aperti peggiorano la cosa.

## UI e input

### Le scorciatoie non funzionano
- Il focus potrebbe essere su un campo di testo: clicca fuori o premi `Esc`.
- Le scorciatoie con `Ctrl`/`Meta`/`Alt` sono ignorate per non collidere con il sistema.
- La guida (`H`) e `Esc` funzionano anche prima del boot; le altre no.

### Il drag & drop non installa
- Trascina un'arma dall'**Arsenale** su una riga di attacco nella scheda **Montaggio**.
- Durante il test il drag è disabilitato.
- Se gli attacchi sulle braccia non sono disponibili, installa prima le braccia.

### Un modulo non compare nell'arsenale o non si installa
L'arsenale mostra solo la classe della baia aperta: moduli standard nelle baie 01–05, moduli Titan nella baia T. Le due classi non si mescolano.

### Il testo è tagliato o i pannelli si sovrappongono
- La finestra minima è 1280×760. Sotto quella soglia il layout non è supportato.
- Il dock destro è a schede proprio per evitare overflow: se una scheda è troppo lunga, scorri al suo interno.
- A larghezze inferiori a `xl` la colonna centrale si comprime: è normale.

## Salvataggi

### `Carica` dice “Nessuna build salvata”
- Salva prima con **Salva** nella baia corrente.
- Il salvataggio è per baia: la build della baia 1 non appare nella baia 3.

### Il salvataggio non persiste tra sessioni
- `localStorage` può essere bloccato da policy aziendali o da una modalità privacy.
- Controlla la console per `SecurityError`/`QuotaExceededError`.
- La chiave dello stato è `aegis-hangar-state-v1`; le build sono in `aegis.mechbay.builds.v1`.

### Dopo il reload si torna in hangar
È voluto: una missione non si salva a metà, il merge dello store azzera lo stato runtime. Mech danneggiati, lavori d'officina e acquisti in arrivo invece restano.

## Errori e registro

### Compare «Qualcosa è andato storto»
Un componente ha lanciato un errore mentre si disegnava (anche dentro la scena 3D) e il simulatore si è fermato invece di restare nero. I salvataggi non sono stati toccati.
- **Riprova** ridisegna il simulatore da capo; se l'errore dipendeva da qualcosa di passeggero, si torna dove eri.
- **Copia il rapporto** mette negli appunti versione, pagina, messaggio e traccia dell'errore: incollalo in un messaggio a chi ti ha dato il simulatore. Il nome utente nei percorsi dei file è sostituito da `~`; non c'è altro di personale. Se gli appunti non sono disponibili, il rapporto compare in un campo da selezionare e copiare a mano.
- Se «Riprova» riporta subito la stessa schermata, chiudi e riapri il simulatore; se si ripete, manda il rapporto.

### Compare «La grafica si è interrotta, ripristino in corso…»
La scheda video ha interrotto la scena (driver che si riavvia, scheda sotto stress, risparmio energetico). Di solito torna da sola in pochi secondi e la banda sparisce. Se dopo 8 secondi non è tornata, la banda propone **Riavvia il simulatore**: la partita in corso viene scritta su file prima di ricaricare. Se succede spesso aggiorna i driver della scheda video, o scegli *bassa* con `Q`.

### La finestra si è fermata da sola
Se il processo che disegna la finestra si ferma (memoria finita, driver grafico), l'app lo scrive nel registro e ricarica la finestra una volta. Se si ferma di nuovo entro un minuto non ricarica in ciclo: mostra una pagina che lo spiega, con **Riavvia il simulatore**. Le partite restano nei loro file.

### Dov'è il registro degli errori
Il file si chiama `errori.log` e sta nella cartella dati dell'app, la stessa che contiene la cartella `partite`:

| Sistema | Cartella |
| --- | --- |
| Windows | `%APPDATA%\aegis-mechbay` |
| macOS | `~/Library/Application Support/aegis-mechbay` |
| Linux | `~/.config/aegis-mechbay` |

```powershell
explorer "$env:APPDATA\aegis-mechbay"
```

Una riga per evento, con la data in formato ISO (`2026-12-22T10:00:00.000Z`) e le righe della traccia unite da ` | `. Ci finiscono gli errori non gestiti della pagina, le schermate di errore, le interruzioni della grafica e i crash della finestra. Non supera i 512 KB: quando li raggiunge, riparte da un file nuovo tenendo le ultime righe. Per segnalare un problema allega le ultime righe (i nomi utente nei percorsi sono già sostituiti da `~`). Nel browser di sviluppo (senza Electron) il registro non esiste: gli errori restano nella console.

Un avviso «Qualcosa non ha funzionato: il simulatore continua» compare quando un errore non blocca nulla; se ne mostra al massimo uno ogni 10 secondi, ma ogni errore finisce nel registro.

## Build e TypeScript

### `npm run typecheck` fallisce
- Leggi il primo errore: gli altri spesso sono a cascata.
- Controlla di aver rispettato il tipo della categoria in `partsCatalog.ts`.
- Se hai aggiunto un campo obbligatorio a una parte, valorizzalo in tutte le voci.
- Non usare `any` per aggirare: il progetto è strict.

### `npm run build` fallisce solo nel renderer
- Verifica gli import con alias `@/`.
- Controlla di non importare moduli Node (`fs`, `path`) nel renderer.
- Un componente R3F che usa hook fuori dal `<Canvas>` produce errori a runtime, non di build: verifica la console.

### La build riesce ma l'app crasha all'avvio
- Controlla `out/main/index.js` e `out/preload/index.js`.
- Verifica che `main` in `package.json` punti a `./out/main/index.js`.
- Guarda l'output del terminale e `%APPDATA%\<app>\logs` se presente.

## Debug e porte

### `--remote-debugging-port=9222` non risponde
- Un'altra istanza di Electron occupa la porta: chiudi tutti i processi.
- Avvia con `--remote-debugging-port=0` e leggi la porta effettiva dall'output.
- Su Windows il firewall può bloccare il loopback: consenti l'app.

### Gli screenshot CDP sono neri o lentissimi
- La finestra deve essere visibile e in primo piano.
- `Page.captureScreenshot` su un canvas pesante può richiedere decine di secondi: aumenta il timeout.
- Se il rendering è software, gli screenshot possono essere molto lenti.

### Processi Electron rimasti
```powershell
Get-Process electron -ErrorAction SilentlyContinue | Select-Object Id,ProcessName
Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force
```

## Errori noti non bloccanti

| Messaggio | Significato |
| --- | --- |
| `WebGL: INVALID_OPERATION` durante il resize | driver/contesto che si riavvia; di solito si risolve ridimensionando o riavviando |
| Warning `THREE.WebGLRenderer: Context Lost` | scheda video sotto stress o driver instabile: abbassa la qualità |
| `React does not recognize the ... prop` | prop non DOM passata a un elemento; controlla il componente |
| Warning di `@react-three/rapier` su `updateLoop` | versione della libreria diversa: verifica `1.5.0` |

Se il problema non è in questa lista, apri la console, annota il primo errore (non l'ultimo) e riproduci con la qualità *bassa*: i due livelli differiscono solo per la risoluzione, quindi se il problema resta non dipende da quella.
