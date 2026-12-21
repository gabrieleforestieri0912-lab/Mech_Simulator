# Documentazione — Mech Simulator

Questa cartella raccoglie la documentazione tecnica e operativa del progetto.
Il [README principale](../README.md) è il punto di partenza; qui i dettagli.

![Vista panoramica dell'hangar](assets/overview.jpg)

## Mappa dei documenti

| Documento | A chi serve | Cosa risponde |
| --- | --- | --- |
| [architettura.md](architettura.md) | sviluppatori | Come è organizzata l'app? Chi parla con chi? Dove vive lo stato? |
| [manuale-operativo.md](manuale-operativo.md) | utenti / demo | Come si usa l'hangar? Cosa fa ogni pannello e ogni tasto? |
| [fisica.md](fisica.md) | sviluppatori / tecnici | Come funzionano stabilità, collider, rinculo e proiettili? |
| [dati-e-catalogo.md](dati-e-catalogo.md) | sviluppatori / designer | Quali moduli esistono, standard e Titan? Come si aggiunge una parte o una baia? |
| [rendering-e-prestazioni.md](rendering-e-prestazioni.md) | sviluppatori / grafici | Come si tengono i 60 fps? Luci, batch, ombre, risoluzione adattiva, misure |
| [guida-mech.md](guida-mech.md) | grafici / sviluppatori | Come sono fatti materiali, meccanica e animazioni dei mech? Cosa regolare per cambiarli? |
| [sviluppo.md](sviluppo.md) | contributori | Setup, convenzioni, debug, packaging, licenza, roadmap |
| [troubleshooting.md](troubleshooting.md) | tutti | L'app non parte? FPS bassi? Test instabile? |

## Percorsi consigliati

**Voglio solo provarla**
1. [README → Avvio rapido](../README.md#avvio-rapido)
2. [manuale-operativo.md](manuale-operativo.md)

**Devo modificare il progetto**
1. [architettura.md](architettura.md)
2. [dati-e-catalogo.md](dati-e-catalogo.md)
3. [sviluppo.md](sviluppo.md)

**Devo capire o tarare la simulazione**
1. [fisica.md](fisica.md)
2. [dati-e-catalogo.md](dati-e-catalogo.md)

**Devo ottimizzare i frame**
1. [rendering-e-prestazioni.md](rendering-e-prestazioni.md)
2. [troubleshooting.md](troubleshooting.md)

## Convenzioni della documentazione

- Le unità di misura sono quelle del dominio: **kg**, **MW**, **metri**, **N·s**, **HP**.
- I percorsi sono relativi alla radice del repository.
- I nomi di file, funzioni, costanti e chiavi di storage sono in inglese; la prosa è in italiano.
- Gli esempi di codice sono estratti dal repository e possono riportare commenti originali.
