# Fase 1 — Mech e armi: piano di lavoro

> Eseguito in questa sessione, compito per compito (l'utente ha chiesto di procedere fase per fase).

**Obiettivo:** il mech è la macchina, le armi sono moduli montati su attacchi meccanici sempre visibili; un mech senza nessuna arma mostra un segnale olografico rosso di divieto; più dettaglio su mech e armi; via i cartelli a terra.

**Architettura:** tutto procedurale in React Three Fiber, dentro i `Segment`/`StaticBatch` esistenti (i dettagli nuovi si fondono e non aggiungono draw call). L'ologramma è l'unico oggetto fuori dal batch: è trasparente e si orienta verso la camera.

**Spec:** `docs/superpowers/specs/2026-12-13-officina-progressione-design.md`

## Vincoli globali

- 60 fps a regime sulla Intel UHD di riferimento, qualità automatica.
- Nessun asset esterno, nessun bagliore additivo nuovo; l'ologramma usa colore pieno trasparente, non `AdditiveBlending`.
- Fisica invariata: collider e masse non dipendono dalla geometria visiva (verifica con l'harness senza interfaccia: stessi numeri).
- Testi in italiano, nessun commit.

## Da tenere d'occhio

- Mech disarmato in collaudo: il fuoco non deve generare colpi né errori; l'ologramma resta visibile sul modello simulato.
- Mech senza braccia: gli attacchi delle mani non esistono, quindi "disarmato" conta solo i mount disponibili (`getMountAvailability`).
- Titan (scala 1,6): ologramma e attacchi scalano con il mech.
- Cambio modulo con l'ologramma acceso: deve sparire appena un'arma viene montata, senza fotogrammi vuoti del mech.
- Sgombero della corsia: un mech nascosto non mostra l'ologramma.

---

### Compito 1: attacchi visibili

**File:** `src/components/3d/parts/MountInterface.tsx` (nuovo), `src/components/3d/MechaModel.tsx`, `src/components/3d/parts/ArmModel.tsx`.
- `MountInterface({ palette, size }: { palette: PaintDefinition; size: 'light' | 'medium' | 'heavy' })`: flangia con corona di bulloni, innesto rapido centrale, connettore dati/potenza, due tubi idraulici. Origine sulla faccia d'appoggio dell'arma.
- I piloni dorsali disegnano sempre culla + interfaccia, con o senza arma; la slitta dell'avambraccio disegna l'interfaccia all'estremità.
- Verifica: schermata di una baia con un pilone svuotato.

### Compito 2: ologramma di divieto

**File:** `src/components/3d/DisarmedHologram.tsx` (nuovo), `src/lib/textures.ts` (`getProhibitedTexture()`), `src/components/3d/mecha/MechaAssembly.tsx`, `src/lib/stats.ts` o helper `isDisarmed(loadout): boolean`.
- Cerchio barrato rosso su piano orientato verso la camera, righe di scansione, leggero sfarfallio; sopra il centro dello scafo, scalato con la classe.
- Visibile solo se `isDisarmed` e il mech non è sgomberato.
- Verifica: svuotare tutti i mount di una baia, schermata in hangar e in collaudo, poi rimontare un'arma.

### Compito 3: via i cartelli

**File:** `src/components/3d/HangarScene.tsx`, `src/components/3d/BayPlacard.tsx` (eliminato), `src/lib/textures.ts` (funzioni del cartello eliminate), `src/data/bays.ts` (campo `placard` eliminato), tipi.
- Verifica: typecheck, panoramica senza cartelli.

### Compito 4: dettaglio dei mech

**File:** `parts/ChassisModel.tsx`, `parts/LegsModel.tsx`, `parts/ArmModel.tsx`, `parts/Greebles.tsx`.
- Tubi idraulici flessibili ai giunti, file di rivetti, maniglie e portelli d'ispezione, griglie, scritte di servizio; tutto dentro i segmenti esistenti.
- Verifica: draw call invariate (± 2), triangoli in panoramica sotto 260.000, fps.

### Compito 5: dettaglio delle armi

**File:** `parts/WeaponModel.tsx`.
- Per ogni tipo: freno di bocca o dissipatori, alimentazione (nastro, tamburo, celle), mirino/telemetro, bulloneria, cavi verso l'attacco; adattatore comune che si aggancia a `MountInterface`.
- Verifica: schermate ravvicinate di ogni tipo d'arma, fps in collaudo con fuoco.
