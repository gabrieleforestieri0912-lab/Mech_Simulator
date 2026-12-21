# Cabina a vetro libero, mech nitidi, allarme

Approvato il 21 dicembre 2026: cabina **A**, allarme sotto il 30%.

## Perché

I modelli si vedono sgranati, il cruscotto e i montanti coprono la vista, e nulla avverte che il mech sta per essere perso.

## Cosa si fa

1. **Nitidezza.** Sui portatili con due schede video Electron usava l'integrata, e la risoluzione adattiva scendeva fino a 0,65. Si passa alla scheda dedicata (`force_high_performance_gpu`); dove non c'è non cambia nulla.
2. **Dettaglio.** Texture della vernice più grande e meno ripetuta, con pannelli, portelli e sigle; piastre e bulloneria sulle superfici più spoglie. Il costo si misura.
3. **Cabina.** Davanti un vetro unico fino ai piedi: niente montanti centrali, cruscotto, bordo del casco. Sul bracciolo sinistro integrità e mappa, sul destro armi e quadranti, accanto alle cloche. Sul vetro restano mirino, distanza, bussola e avvisi brevi.
4. **Allarme.** Parte al 30% di integrità e cessa sopra il 35%, così non si accende e spegne di continuo. Cicala ripetuta e luci rosse che crescono e calano in due secondi; fisse con `prefers-reduced-motion`. Solo in cabina: mai a piedi, dopo l'espulsione o nella vista esterna.

## Approcci scartati

- *Alzare il minimo della risoluzione adattiva*: sull'integrata toglie fps, e la dedicata risolve senza compromessi.
- *Cabina B, con il davanzale*: copre il terreno vicino.
- *Allarme con soglia unica*: attorno al 30% lampeggerebbe a ogni colpo e riparazione.

## Fuori

Le sagome dei mech, il server, `SquadPanel.tsx`, `useRoomStore.ts`.
