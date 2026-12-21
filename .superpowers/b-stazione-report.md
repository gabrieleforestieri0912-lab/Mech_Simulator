# Task 6 - Vista dell'intera stazione

- Confini: la scena oltre al capannone contiene piattaforme con navette, torre di controllo, centrale, hangar gemelli, portali, arena, monorotaia, muro di cinta (raggio 300 m attorno a 0,-80) e montagne. La panoramica vede solo il capannone dal corridoio.
- Nuova vista `station` (tasto S e pulsante Stazione): camera in `StationCamera.tsx` (prende il posto di CameraRig finche dura), limiti in `stationView.ts`: occhio sempre a 72 m o piu (torre 64 m), distanza 110-600 m, punto guardato dentro il muro di cinta. Tetto del capannone tolto, pareti abbassate al 30%. Etichette e volumi cliccabili sulle baie.
- Prove: `tests/stazione.test.ts` (nella catena `npm test`); in Edge 128 posizioni estreme, quota minima occhio 72,0 m; clic su etichetta e su mech 3D aprono la baia; S/O/pulsante tornano alla panoramica.
- Misure (RTX 3050, 1920x1080): panoramica prima 168 draw, dopo 170; stazione 179 draw (+5% sulla panoramica); GPU 2-6 ms in tutte le viste.
- Preoccupazione: dalla distanza massima l'occhio puo stare sopra le montagne lontane solo in modo non verificato contro la geometria (quota minima 72 m, cime fino a ~180 m a oltre 520 m dal centro).
