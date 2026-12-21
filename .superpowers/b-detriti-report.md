# Task 3 - Detriti non rettangolari

## Prima
- Un solo `BoxGeometry` (12 triangoli) in una sola InstancedMesh, materiale Lambert con texture di sporco, colore grigio per istanza; serbatoio fisso di 420 pezzi (`DEBRIS_POOL`), creati solo in `spawnDebris` (nessun oggetto per colpo).
- Misura isolata (solo detriti, 420 pezzi in vista, 1080p, Intel UHD, headless Edge d3d11): GPU 1.94 ms, 5052 triangoli, 1 draw call.

## Dopo
- `src/field/debrisShapes.ts`: 8 forme generate in codice con seme fisso (massi, schegge, lastre spezzate di cemento; lamiera piegata, profilato a L, tubo spezzato di metallo; vetro in lastra e in scheggia), miscugli per ciò che si rompe (`concrete`, `building`, `metal`, `blast`).
- `effects.ts`: ogni pezzo ha forma e tono; stesso serbatoio da 420, nessuna allocazione; atterraggio con altezza dipendente dall'inclinazione e adagiamento graduale (niente scatti).
- `FieldEffects.tsx`: 8 InstancedMesh (3 materiali: cemento Lambert con texture, metallo Standard, vetro semitrasparente); meshes vuote invisibili dopo il riscaldamento dei primi 3 fotogrammi (materiali compilati subito).
- Chiamanti: palazzi `building`, oggetti `metal`, esplosioni `blast`, colpi a terra `concrete`.
- Misura isolata dopo: GPU 1.48 ms (meno di prima), 7878 triangoli, 10 draw call (glass a due passate; poi `forceSinglePass`). Non si e' potuta ripetere dopo l'ultima rifinitura (macchina saturata dagli altri agenti: GPU della panoramica salita da 30 a 130 ms senza modifiche).
- Screenshot: scripts/`det-dopo-volo.png`, `det-dopo-posati.png` nel scratchpad.

## Prove
`tests/detriti.test.ts` (7 prove) aggiunto alla catena `npm test`; 222 ok, typecheck pulito. Nessuna prova esistente cambiata.
