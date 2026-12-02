# Manuale operativo

Guida pratica all'hangar: cosa mostra ogni pannello, come si assembla un mecha e come si conduce un collaudo.

## 1. Avvio

All'apertura parte la **sequenza di boot**: barra di progresso, righe diagnostiche (`BUS DATI`, `ARSENALE`, `RAPIER`, `BALISTICA`, `TELEMETRIA`) e conferma finale. La sequenza dura circa 2 secondi e si può saltare con un clic.

L'app parte sulla **BAY 03** con il mecha `GOLIATH` (configurazione di fabbrica). Le baie sono cinque e indipendenti: ognuna ha il proprio loadout, il proprio callsign e il proprio bersaglio.

## 2. Interfaccia

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ TopBar: logo · selettore baie · stato · vista · orologio · guida            │
├───────────────┬──────────────────────────────────────────┬───────────────────┤
│ ARSENALE      │                                          │ DOCK DESTRO       │
│ (catalogo,    │             SCENA 3D                    │ ┌ Build           │
│  ricerca,     │      (baia attiva + hangar)              │ ├ Hardpoint       │
│  categorie)   │                                          │ └ Collaudo        │
│               │                                          │                   │
├───────────────┤                                          │                   │
│ LOG           │                                          │                   │
│ (telemetria)  │                                          │                   │
└───────────────┴──────────────────────────────────────────┴───────────────────┘
                  HUD inferiore: baia · modalità · scorciatoie · FPS/qualità
```

### TopBar
- **Selettore baie**: cinque tab `BAY 01`–`BAY 05`. Il cambio baia interrompe un eventuale collaudo in corso.
- **Stato baia**: `COSTRUZIONE` (verde) o `COLLAUDO FISICO` (rosso).
- **VISTA PANORAMICA / VISTA BAIA**: alterna la regia (tasto `O`).
- **Orologio locale** e pulsante guida `?` (tasto `H`).

### Arsenale (sinistra, alto)
- Cinque categorie: **ARMI**, **GAMBE**, **TELAI**, **BRACCIA**, **REATTORI**; ogni tab mostra il conteggio.
- **Ricerca** per nome, costruttore, descrizione o id.
- Ogni scheda mostra peso, potenza, corazza e un valore caratteristico (danno, limite di carico, hardpoint, assorbimento rinculo, MW).
- Le armi mostrano i quattro pulsanti di hardpoint (`SP.SX`, `SP.DX`, `MA.SX`, `MA.DX`) con stato disponibile/occupato/non disponibile.
- **Clic** su una scheda installa il modulo nel primo slot libero (o nello slot primario della categoria).
- **Drag & drop** su una scheda dell'Arsenale o su una riga di *Hardpoint* installa nel punto scelto.
- I moduli già installati sono marcati `IN USO`.
- Durante il test l'arsenale è disabilitato e mostra l'avviso dei blocchi di sicurezza.

### Log (sinistra, basso)
Telemetria operativa: equipaggiamenti, cambi baia, avvio/stop test, fuoco, stress, bersaglio neutralizzato, salvataggi. Tiene le ultime 48 voci; le più recenti stanno in alto. Il badge `LIVE` indica un collaudo attivo.

### Dock destro (schede)

**Build**
- Callsign modificabile (max 20 caratteri, convertito in maiuscolo).
- Costo totale della build in crediti.
- Selettore livrea con sei schemi.
- Barre: carico strutturale, bilancio energetico, stabilità, baricentro.
- Celle: massa, corazza, rinculo, altezza, centro di massa (X/Z), numero moduli.
- Diagnostica con avvisi `INFO` / `ATTENZIONE` / `CRITICO` (massimo 4 in evidenza).
- Azioni: **Salva**, **Carica**, **Reset**.

**Hardpoint**
- Moduli primari: telaio, gambe, braccia, reattore. Clic sulla riga → apre la categoria corrispondente nell'Arsenale.
- Le braccia si possono smontare con `×`; senza braccia gli hardpoint delle mani non sono disponibili.
- Quattro righe hardpoint: drag & drop per installare, clic su un'arma per smontarla, clic su uno slot libero per aprire le armi.
- Sintesi del telaio installato (costruttore, peso, corazza).

**Collaudo**
- In standby: stabilità, carico, numero armi e avviso se la build è instabile. Il pulsante diventa `Avvia collaudo a rischio` quando `isPhysicallyUnstable` è vero.
- Durante il test: stato motori, integrità bersaglio (0–1000), pulsanti **Fuoco**, **Stress**, **Target**, **Termina collaudo**.

### HUD inferiore
Mostra baia e settore, modalità corrente, promemoria `1-5`, `T`, `H`, FPS reali e pulsante **QUALITÀ**.

![Scheda Build con diagnostica, arsenale e log](assets/build.jpg)

*Vista baia con la scheda Build aperta: a sinistra l'Arsenale e il log, a destra la diagnostica, in basso FPS e qualità.*

## 3. Flusso di lavoro consigliato

1. **Scegli la baia** (`1`–`5`).
2. **Parti dal telaio**: apri *Hardpoint* e sostituisci telaio/gambe/braccia/reattore se vuoi cambiare il profilo della build.
3. **Installa le armi**: dall'Arsenale con clic, oppure trascinale su uno slot specifico.
4. **Controlla la diagnostica**: carico sotto il 100%, bilancio energetico non negativo, baricentro e stabilità non critici.
5. **Salva** la build se vuoi poterla richiamare.
6. **Avvia il collaudo** (`T`): la baia si chiude, la camera passa alla regia di test.
7. **Prova il fuoco** (`F`): ogni arma spara verso il bersaglio; il rinculo viene applicato al telaio e agli arti.
8. **Stressa il telaio** (`S`): tre impatti violenti in punti casuali del tronco.
9. **Sostituisci il bersaglio** (`R`) quando è a 0 HP.
10. **Termina** (`T`) e torna a modificare.

![Collaudo fisico con bersaglio neutralizzato](assets/test.jpg)

*Regia di collaudo della baia 1: barriera olografica, mecha in assetto, bersaglio sul fondo e integrità a 0/1000 dopo una volata.*

## 4. Come leggere la diagnostica

| Indicatore | Cosa significa | Soglie |
| --- | --- | --- |
| **Carico strutturale** | Massa totale / portata massima delle gambe | > 90% attenzione, > 100% critico |
| **Bilancio energetico** | Produzione reattore − consumo di tutti i moduli | negativo = deficit, brownout |
| **Stabilità** | Rating gambe + baricentro + penalità | < 58 = instabile |
| **Baricentro** | Quanto il centro di massa è centrato sull'impronta di appoggio | < 58 = critico, < 72 = attenzione |
| **Rinculo** | Somma dei rating di rinculo delle armi | > 70 N·s = raffiche rischiose |

Una build **instabile** non viene bloccata: il pulsante diventa rosso e il test parte comunque. All'avvio riceve un impulso di collasso e perde il controllo di assetto, quindi può ribaltarsi davvero. È il comportamento voluto.

## 5. Camera

- **Vista baia**: inquadratura 3/4 dietro il mecha, ruotata con lo yaw della baia.
- **Vista panoramica**: dall'alto del corridoio centrale, mostra tutte e cinque le baie.
- **Vista collaudo**: entra automaticamente quando parte un test; mecha in primo piano, bersaglio sul fondo. Per le baie di destra l'offset è specchiato per restare dentro l'hangar.
- **Controlli manuali**: trascina con il tasto sinistro per orbitare, rotella per zoom, tasto destro per traslare. I limiti sono 4–34 m di distanza e 0.18–π/2.02 di angolo polare.

## 6. Qualità grafica

Il pulsante `QUALITÀ` (o `Q`) cicla:

```text
AUTO → ALTA → BASSA → AUTO
```

- **AUTO**: usa il livello rilevato dalla GPU. Parte da BASSA e si affina sul renderer reale del canvas.
- **ALTA**: DPR 1–1.8, SSAO, shadow map 2048, bloom con mipmap, ombre di contatto continue, luci dinamiche su tutte le baie.
- **BASSA**: DPR 0.6–0.85, niente SSAO, shadow map 1024, bloom senza mipmap, ombre di contatto cotte una volta, luci dinamiche solo sulla baia attiva.

La scelta è ricordata in `localStorage` (`aegis.mechbay.quality.v1`). In AUTO la risoluzione può scendere fino a DPR 0.6 se gli FPS restano sotto 20, e risalire fino a 0.9 sopra 34 FPS. La UI è DOM e resta nitida anche quando il 3D è renderizzato a risoluzione ridotta.

## 7. Salvataggi

- **Salva** scrive il loadout corrente in `localStorage` sotto `aegis.mechbay.builds.v1`, per baia.
- **Carica** ripristina il loadout salvato per la baia attiva; valida telaio, gambe e reattore prima di applicarlo.
- **Reset** riporta la baia alla configurazione di fabbrica.
- Lo stato delle baie e la baia attiva sono persistiti automaticamente in `aegis-hangar-state-v1`.
- Al reload il test è sempre spento, il bersaglio torna a 1000 HP e i motori sono off.

## 8. Comportamenti da conoscere

- **Un solo collaudo alla volta.** Avviare un test in un'altra baia termina il precedente.
- **Cambio baia durante il test** → il test viene interrotto e nel log compare `Collaudo interrotto: cambio postazione`.
- **Modifiche bloccate in test**: niente equipaggiamento, smontaggio o caricamento build.
- **Fuoco senza armi** → toast di avviso.
- **Fuoco in costruzione** → toast `Armamenti abilitati solo in modalità test`.
- **Bersaglio a 0 HP** → cedimento visivo, barra rossa, log `BERSAGLIO NEUTRALIZZATO`; si ripristina con `R`.
- **Stress test** → tre impulsi, scintille, camera shake; può ribaltare una build al limite.
- **Motori** (`M`) → attiva il gait procedurale: micro-oscillazioni di assetto, non locomozione.
- **Finestra coperta** → la simulazione continua (throttling disattivato), ma il rendering può rallentare molto.

## 9. Problemi rapidi

| Sintomo | Soluzione |
| --- | --- |
| FPS bassi | `Q` → BASSA; chiudi altre app GPU; riduci la finestra |
| Il mecha si ribalta subito | È una build instabile: controlla carico, baricentro e stabilità |
| Il bersaglio non viene colpito | Verifica che il test sia attivo e che ci siano armi installate |
| La UI non risponde ai tasti | Il focus è su un campo di testo: clicca fuori o premi `Esc` |
| Non carica la build | Salva prima una build per quella baia |

Altri casi in [troubleshooting.md](troubleshooting.md).

![Guida operativa a schermo intero](assets/help.jpg)

*La guida `H`: quattro passi operativi, scorciatoie e controlli camera.*
