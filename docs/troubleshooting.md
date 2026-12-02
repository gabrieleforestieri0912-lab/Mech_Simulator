# Troubleshooting

Problemi comuni, cause probabili e soluzioni. Comandi per Windows/PowerShell; su macOS/Linux adatta i percorsi.

## Avvio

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
3. Prova `Q` per passare a BASSA.
4. Se hai modificato `HangarScene`, controlla che `<Canvas>` e `<Physics>` non abbiano errori di suspense.
5. In produzione verifica che `out/renderer/index.html` esista dopo `npm run build`.

### `npm start` mostra una versione vecchia
`npm start` esegue la build già presente in `out/`. Rilancia `npm run build` prima.

## Prestazioni

### FPS bassi
- Premi `Q` → **BASSA**.
- Riduci la dimensione della finestra: il costo è quasi tutto fill-rate.
- Chiudi app che usano la GPU (browser con video, editor 3D, overlay).
- Controlla il tooltip del pulsante qualità: se il renderer è `SwiftShader`/`llvmpipe`, stai usando il rendering software.
- In qualità bassa il DPR scende automaticamente fino a 0.6 se gli FPS restano sotto 20.

### La simulazione rallenta quando copro la finestra
È atteso che il rendering cali, ma la fisica non dovrebbe fermarsi: il main disattiva l'occlusione e il background throttling. Se la fisica si blocca:
- verifica di aver avviato l'app dal codice aggiornato (`npm run build`);
- controlla che `electron/main.ts` contenga gli switch `disable-background-*`;
- su Windows alcuni driver/overlay possono comunque sospendere il compositing.

### La finestra occlusa misura ~1 FPS
Normale: il compositore non disegna una finestra non visibile. Per misurare gli FPS porta la finestra in primo piano. Non usare le misure in background come benchmark.

## Collaudo e fisica

### Il mecha si ribalta appena parte il test
- È il comportamento previsto per build instabili (`stabilità < 58`, sovraccarico, baricentro < 58).
- Controlla la scheda **Build**: carico, potenza, baricentro, stabilità.
- Alleggerisci armi pesanti o passa a gambe con più portata/stabilità.
- La configurazione di fabbrica di baia 1 è stabile; se si ribalta subito, verifica di non aver modificato `timeStep`, `RECOIL_SCALE` o le densità dei collider.

### Il mecha “vibra” o affonda nella piattaforma
- Assicurati che il passo fisico sia `timeStep={1/60}` e `updateLoop="independent"`.
- Un frame molto lungo con `timeStep="vary"` rende instabili i vincoli.
- Controlla di non aver aumentato troppo le densità o gli impulsi di stress.

### Il bersaglio non perde HP
- Il test deve essere attivo (`Termina collaudo` visibile, badge `LIVE`).
- Devi avere almeno un'arma installata (le armi da mischia non fanno danno).
- Il proiettile deve passare entro 1.5 m dal centro del bersaglio (2.2 m per i missili).
- Se hai modificato `targetWorldPosition` o le baie, verifica che il target sia nella corsia.

### Il bersaglio resta a 0 HP
Premi `R` (o **Target**) per sostituire la corazza. Il reset è disponibile anche durante il test.

### Il cambio baia non interrompe il test
Il comportamento attuale è: `setActiveBay` termina il test precedente e logga `Collaudo interrotto`. Se non accade, controlla di aver modificato lo store o di avere una build vecchia.

## UI e input

### Le scorciatoie non funzionano
- Il focus potrebbe essere su un campo di testo: clicca fuori o premi `Esc`.
- Le scorciatoie con `Ctrl`/`Meta`/`Alt` sono ignorate per non collidere con il sistema.
- La guida (`H`) e `Esc` funzionano anche prima del boot; le altre no.

### Il drag & drop non installa
- Trascina una **scheda dell'Arsenale** su una riga di **Hardpoint** o sull'area dell'Arsenale.
- Durante il test il drag è disabilitato.
- Se l'hardpoint delle mani è barrato, installa prima le braccia.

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

### Dopo il reload il test è spento e il bersaglio è a 1000
È voluto: il merge dello store azzera lo stato runtime per evitare simulazioni congelate.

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
| Warning `THREE.WebGLRenderer: Context Lost` | GPU sotto stress o driver instabile: abbassa la qualità |
| `React does not recognize the ... prop` | prop non DOM passata a un elemento; controlla il componente |
| Warning di `@react-three/rapier` su `updateLoop` | versione della libreria diversa: verifica `1.5.0` |

Se il problema non è in questa lista, apri la console, annota il primo errore (non l'ultimo) e riproduci con la qualità BASSA: molte anomalie grafiche sono specifiche della qualità ALTA.
