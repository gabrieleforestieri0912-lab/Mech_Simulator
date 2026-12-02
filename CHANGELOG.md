# Changelog

Tutte le modifiche rilevanti del progetto. Formato basato su [Keep a Changelog](https://keepachangelog.com/it/1.1.0/), versioning [SemVer](https://semver.org/lang/it/).

## [1.0.0] — 2026-12-02

Prima release completa e giocabile del banco di prova.

### Aggiunto

- Applicazione Electron completa con renderer React Three Fiber e fisica Rapier.
- Hangar con 5 baie, piattaforme procedurali, barriere olografiche, decal e illuminazione dedicata.
- Catalogo di 25 moduli (4 telai, 5 gambe, 4 braccia, 8 armi, 4 reattori) e 6 livree.
- Pannelli HUD: Arsenale con ricerca e categorie, Build, Hardpoint, Collaudo, Log, Toast, Boot, Guida.
- Dock destro a schede (Build / Hardpoint / Collaudo) per evitare overflow verticale.
- Equipaggiamento con clic e drag & drop sui quattro hardpoint.
- Diagnostica completa: carico, potenza, corazza, rinculo, centro di massa, stabilità, baricentro e avvisi.
- Collaudo fisico con corpo composto, braccia su giunti sferici, rinculo reale, stress test e instabilità.
- Bersaglio corazzato con integrità 0–1000, flash, cedimento e reset.
- Proiettili balistici, missilistici ed energetici con hit test swept.
- Camera baia, panoramica e regia di collaudo specchiata per lato.
- Qualità AUTO / ALTA / BASSA con rilevamento GPU, DPR adattivo e post-processing modulare.
- Salvataggio/caricamento build e persistenza di baie e baia attiva in `localStorage`.
- Sequenza di boot, guida operativa e scorciatoie globali.
- Documentazione completa in `docs/`.

### Corretto

- **Fisica instabile a frame bassi**: passaggio da `timeStep="vary"` a passo fisso `1/60` con `updateLoop="independent"`. Prima, a 12–15 FPS, i vincoli si rompevano e il mecha si ribaltava da solo.
- **Rinculo eccessivo**: `RECOIL_SCALE` da 120 a 40; una volata da quattro armi spostava il mecha di oltre due metri.
- **Baricentro dietro il tallone**: ridotte densità e distanza dello zaino; piede fisico allungato per includere il tallone. Risolveva il ribaltamento lento della baia 5.
- **Soglia di stabilizzazione**: latch `tipped` da 0.55 a 0.35 e forza PD da 2200 a 3200, per non dichiarare “caduto” un mecha solo inclinato.
- **Proiettili che attraversavano il bersaglio**: hit test segmento–sfera con clamp del delta.
- **Danno attribuito alla baia sbagliata**: ogni proiettile usa il `bayId` di origine.
- **Due collaudi contemporanei**: `setActiveBay` termina il test precedente e logga l'interruzione.
- **Camera di test bloccata**: rimossa la parete olografica posteriore (collider mantenuti).
- **Finestra occlusa con simulazione ferma**: disattivati occlusione nativa, background timer throttling e renderer backgrounding.
- **Inquadratura baia 5 tagliata dal dock**: offset camera specchiato per le baie di destra.
- **Debug temporaneo**: rimossi `AEGIS_CAM` e `__AEGIS_DEBUG__` da `CameraRig`.

### Prestazioni

- Strisce di pericolo e raggi delle piattaforme in due batch `Instances` per baia (da 40 a 2 draw call).
- Mecha inattivi statici: nessun corpo rigido, nessuna simulazione.
- `ContactShadows` cotte una volta in qualità bassa.
- Luci dinamiche solo sulla baia attiva in qualità bassa.
- SSAO rimosso in qualità bassa; Bloom/ACES/Vignette mantenuti.
- `Environment` con `frames={1}`.
- Texture e decal procedurali in cache.
- Profilo misurato: i 4 mecha inattivi valevano ~48% del frame time; rimuovere il Bloom cambiava ~0.6 FPS.

### Documentazione

- README con avvio rapido, comandi, struttura e limiti.
- `docs/architettura.md`, `manuale-operativo.md`, `fisica.md`, `dati-e-catalogo.md`, `rendering-e-prestazioni.md`, `sviluppo.md`, `troubleshooting.md`.
- `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE` MIT.

### Limiti noti

- Una sola baia in collaudo fisico alla volta.
- Proiettili senza collisione con pareti e senza fisica completa.
- Armi da mischia senza danno al bersaglio.
- Gait procedurale cosmetico, non locomozione.
- Nessun audio.
- Nessuna suite di test automatica.
- Nessun packager configurato.
