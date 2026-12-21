# Task 7, pavimento e macchine della mappa (b-mappa)

Fatto: suolo con texture generata in codice per mappa (asfalto nel distretto, cemento a lastre nella zona industriale: crepe, rattoppi, buche, tombini, griglie, frecce, linee d'arresto, frenate, olio, piazzole) e tinta a bassa frequenza nei vertici del piano; auto riscritte in codice (`vehicles.ts`: cabina con vetri, montanti, ruote a tasselli, fari, targhe, specchietti, cassoni con carico) al posto di `cars.glb` (rimosso, crediti tolti). Il pilota non è toccato.
Nota: `getCityGround`/`GROUND_TILE` spostati da `fieldMap.ts` a `groundTextures.ts`; in `fieldMap.ts` solo quel blocco tolto e un commento.

Misure (Intel UHD, Edge senza finestra, `__hangar.measure(1920,1080,8)`, mediana di 6, GPU ms prima -> dopo; triangoli):
- missione, camera di gioco: 16,6 -> 16,6; 414k -> 397k
- strada dall'alto: 19,5 -> 19,3; auto da vicino: 15,8 -> 15,6; deposito: 20,2 -> 20,2; incrocio: 17,6 -> 17,7
- panoramica (non toccata): 31,3 -> 32,1 (rumore); draw call invariate.
Una mappa di rilievo a grana fine sul terreno costava +2,4 ms (+14%): scartata. RTX non selezionabile in Edge senza finestra (`--force_high_performance_gpu` ignorato), misure solo sulla UHD.
Prove: tests/mappa.test.ts (nuovo, in `npm test`), typecheck e test verdi.
