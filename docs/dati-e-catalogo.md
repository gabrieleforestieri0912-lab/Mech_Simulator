# Dati, catalogo e salvataggi

Questa pagina è il riferimento dei numeri del progetto: modello di dominio, catalogo completo, baie, loadout di fabbrica e formato dei salvataggi.

## 1. Modello di dominio

Tutto è definito in `src/types/mecha.ts`.

| Tipo | Ruolo |
| --- | --- |
| `Vec3` | tupla `[x, y, z]` in metri |
| `PartCategory` | `chassis` \| `legs` \| `arms` \| `weapon` \| `reactor` |
| `PartTier` | `I` \| `II` \| `III` \| `IV` |
| `LegType` | `biped` \| `reverse` \| `quad` \| `tracks` |
| `WeaponClass` | `ballistic` \| `missile` \| `melee` \| `energy` |
| `MountId` | `leftShoulder` \| `rightShoulder` \| `leftHand` \| `rightHand` |
| `EquipSlot` | `MountId` + `chassis` \| `legs` \| `arms` \| `reactor` |
| `BayId` | `1`–`6` |
| `MechClass` | `standard` \| `titan` |
| `PaintScheme` | `gunmetal` \| `arctic` \| `crimson` \| `olive` \| `void` \| `desert` |
| `Loadout` | ids dei moduli + armi per mount + livrea + nominativo + ruolo |
| `BayLayout` | posizione, yaw, classe ospitata, raggio della piattaforma, distanza del bersaglio |
| `BayState` | loadout + stato runtime (`testMode`, `engineOn`, tick, HP) |
| `BuildStats` | statistiche derivate calcolate da `computeBuildStats` |

Campi comuni a ogni parte (`BasePart`):

| Campo | Unità | Note |
| --- | --- | --- |
| `id` | — | univoco, usato in salvataggi e lookup |
| `name` | — | nome commerciale |
| `manufacturer` | — | AEGIS DYNAMICS / KESTREL SYSTEMS / ORBITAL FOUNDRIES |
| `category` | — | discriminante del tipo |
| `tier` | — | badge I–IV |
| `description` | — | testo UI |
| `weight` | kg | per le parti accoppiate è la massa della coppia |
| `power` | MW | negativo = consumo, positivo = produzione |
| `armor` | HP | integrità strutturale |
| `cost` | CR | costo build |
| `mechClass` | — | `titan` per i moduli della baia Titan; assente = standard |

Campi specifici:

- **Chassis**: `silhouette` (dimensioni del torso, tipo di testa), `hardpoints`, `style`.
- **Legs**: `legType`, `maxLoad`, `stability`, `hipHeight`, `supportWidth`, `supportDepth`.
- **Arms**: `style`, `length`, `recoilAbsorb` (smorzamento del servo di spalla).
- **Weapon**: `weaponClass`, `kit`, `damage`, `rateOfFire`, `projectileSpeed`, `range`, `projectileMass` (kg), `muzzleVelocity` (m/s), `barrelLength`, `tracerColor`, `blastRadius`.
- **Reactor**: `heat`, `coreColor`, `spinUp`.

## 2. Catalogo completo

62 moduli di classe standard e 16 di classe Titan. Le tabelle sono generate dal catalogo (`src/data/partsCatalog.ts`).

**Classi.** Un modulo si monta solo nelle baie della sua classe: `equipPart` rifiuta gli altri e l'arsenale mostra solo quelli compatibili (`partsFor(category, mechClass)`). Le misure dei moduli Titan sono alla scala di progetto: il modello, i collider e la balistica le moltiplicano per `MECH_CLASS_SCALE.titan = 1.6`.

### Telai — 23 (21 standard, 2 Titan)

Tempra T-1 e i sei mech d'assalto hanno una tabella loro, più sotto.

| ID | Nome | Classe | Tier | Massa | Potenza | Corazza | Scafo L×A×P (m) | Testa | Piloni |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `chassis-aegis-7` | AEGIS-7 BASTION | standard | III | 8.200 kg | −1,4 MW | 3.400 | 2,08×1,71×3,21 | visor | 2 heavy |
| `chassis-viper-9` | VIPER-9 STILETTO | standard | II | 5.400 kg | −0,8 MW | 1.900 | 2,01×2,23×1,80 | visor | 2 medium |
| `chassis-titan-3` | KODIAK-3 COLOSSUS | standard | IV | 12.800 kg | −2,2 MW | 5.200 | 1,75×2,09×2,49 | visor | 2 heavy |
| `chassis-nomad-4` | NOMAD-4 WARDEN | standard | II | 6.800 kg | −1,0 MW | 2.600 | 2,96×2,85×3,36 | visor | 2 medium |
| `chassis-shrike-6` | SHRIKE-6 HARRIER | standard | II | 4.600 kg | −0,7 MW | 1.600 | 2,01×2,23×1,80 | visor | 2 light |
| `chassis-corvus-8` | CORVUS-8 BROADSIDE | standard | III | 7.600 kg | −1,2 MW | 2.900 | 2,08×1,71×3,21 | visor | 2 medium |
| `chassis-taurus-6` | TAURUS-6 BREACHER | standard | IV | 11.200 kg | −1,9 MW | 4.800 | 1,75×2,09×2,49 | visor | 2 heavy |
| `chassis-ironclad-gr1` | IRONCLAD GR-1 | standard | III | 8.400 kg | −1,3 MW | 3.300 | 1,60×1,40×1,50 | visor | 2 medium |
| `chassis-arachne-q4` | ARACHNE Q-4 CARAPACE | standard | III | 9.000 kg | −1,4 MW | 3.600 | 2,30×2,30×2,76 | visor | 2 heavy |
| `chassis-hawk-m1` | HAWK M-1 CAMO | standard | III | 7.800 kg | −1,3 MW | 3.100 | 2,01×2,23×1,80 | visor | 2 heavy |
| `chassis-pike-p0` | PIKE P-0 | standard | IV | 9.400 kg | −1,6 MW | 3.900 | 1,75×2,09×2,49 | visor | 2 heavy |
| `chassis-paladin-d1` | PALADIN D-1 | standard | III | 6.200 kg | −1,2 MW | 2.500 | 3,08×2,75×3,48 | visor | 2 medium |
| `chassis-treader-t1` | TREADER T-1 | standard | II | 4.200 kg | −0,8 MW | 1.700 | 2,96×2,85×3,36 | visor | 2 medium |
| `chassis-arachne-q6` | ARACHNE Q-6 COLOSSUS | standard | IV | 15.000 kg | −2,8 MW | 6.200 | 2,30×2,30×2,76 | visor | 2 heavy |
| `chassis-titan-citadel` | CITADEL-1 | Titan | IV | 34.000 kg | −5,5 MW | 14.500 | 1,60×1,40×1,50 | visor | 2 heavy |
| `chassis-titan-warlord` | WARLORD-2 | Titan | III | 28.000 kg | −4,6 MW | 11.500 | 3,08×2,75×3,48 | visor | 2 heavy |

**Ogni scafo è un modello 3D intero** (`style: 'model'`, `skin`): il pezzo `hull` ha cabina, sensori, spalle e dettagli già nel modello, e `ChassisModel.tsx` lo appende alla piattaforma. Le misure dello scafo della tabella sono quelle del modello, quindi fisica e attacchi seguono la sagoma che si vede. Chi ha i lanciatori dorsali nel modello (KODIAK-3, AEGIS-7, CORVUS-8, VIPER-9 e SHRIKE-6, HAWK M-1, PALADIN D-1, ARACHNE) li spara dalle loro canne; gli altri portano sui piloni le armi disegnate in codice (vedi «Mech importati» più sotto). SHRIKE-6 e VIPER-9 sono ridotti a 0,72.

### Gambe — 22 (20 standard, 2 Titan)

| ID | Nome | Classe | Tier | Massa | Potenza | Corazza | Tipo | Portata | Stabilità | Altezza anca | Appoggio L×P (m) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| `legs-atlas-biped` | ATLAS H-BIPED | standard | III | 4.200 kg | −1,8 MW | 1.800 | biped | 26.000 kg | 88 | 3,19 m | 2,44×2,05 |
| `legs-scout-biped` | SCOUT L-BIPED | standard | I | 2.600 kg | −1,0 MW | 1.000 | biped | 15.000 kg | 72 | 2,15 m | 1,51×1,55 |
| `legs-bastion-biped` | BASTION SIEGE BIPED | standard | IV | 6.400 kg | −2,6 MW | 2.500 | biped | 36.000 kg | 92 | 2,25 m | 1,75×1,80 |
| `legs-mk4-strider` | MK-4 STRIDER | standard | III | 6.200 kg | −2,4 MW | 2.800 | biped | 34.000 kg | 94 | 1,41 m | 2,63×1,35 |
| `legs-ghost-biped` | GHOST V-BIPED | standard | II | 3.600 kg | −1,4 MW | 1.400 | biped | 20.000 kg | 80 | 1,55 m | 2,61×1,38 |
| `legs-heron-reverse` | HERON R-BIPED | standard | II | 2.400 kg | −1,1 MW | 950 | reverse | 14.000 kg | 66 | 2,15 m | 1,51×1,55 |
| `legs-ironclad-gr1` | IRONCLAD GR-1 LEGS | standard | III | 4.800 kg | −1,9 MW | 1.900 | biped | 28.000 kg | 86 | 2,25 m | 3,10×1,63 |
| `legs-arachne-q4` | ARACHNE Q-4 QUAD | standard | III | 7.600 kg | −2,3 MW | 3.000 | quad | 36.000 kg | 96 | 2,40 m | 4,76×4,40 |
| `legs-hawk-m1` | HAWK M-1 LEGS | standard | III | 4.800 kg | −1,9 MW | 1.900 | biped | 34.000 kg | 90 | 2,15 m | 1,51×1,55 |
| `legs-pike-p0` | PIKE P-0 LEGS | standard | IV | 5.600 kg | −2,2 MW | 2.300 | biped | 36.000 kg | 90 | 2,25 m | 1,75×1,80 |
| `legs-paladin-d1` | PALADIN D-1 LEGS | standard | III | 3.600 kg | −1,5 MW | 1.500 | biped | 36.000 kg | 94 | 1,55 m | 2,61×1,38 |
| `legs-treader-t1` | TREADER T-1 LEGS | standard | II | 2.800 kg | −1,1 MW | 1.100 | biped | 36.000 kg | 96 | 1,41 m | 2,63×1,35 |
| `legs-arachne-q6` | ARACHNE Q-6 QUAD | standard | IV | 11.000 kg | −3,2 MW | 4.200 | quad | 80.000 kg | 98 | 2,40 m | 4,76×4,40 |
| `legs-titan-biped` | COLOSSUS T-BIPED | Titan | IV | 19.500 kg | −6,8 MW | 7.200 | biped | 115.000 kg | 90 | 2,25 m | 3,10×1,63 |
| `legs-titan-strider` | MAMMOTH T-STRIDER | Titan | IV | 26.000 kg | −8,0 MW | 9.400 | biped | 140.000 kg | 95 | 1,55 m | 2,61×1,38 |

Ogni paio di gambe è un modello 3D con le sue articolazioni (`data/skinRigs.json`): altezza dell'anca e appoggio vengono da lì, ritoccati perché il passo arrivi sempre al piede. I bipedi hanno coscia, stinco e piede; ARACHNE Q-4 ha quattro zampe numerate e le sue anche e i suoi piedi sono quelli del modello (`skinRigs.json` → `quad`). Il tipo `reverse` è solo di FALCATA F-7; KODIAK-3 e BASTION SIEGE le piegano comunque secondo il modello (`bend: -1` nella cinematica di `rig.ts`).

### Braccia — 20 (18 standard, 2 Titan)

| ID | Nome | Classe | Tier | Massa | Potenza | Corazza | Stile | Lunghezza | Smorzamento servo |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| `arms-bulwark` | BULWARK HEAVY ARMS | standard | III | 3.200 kg | −1,1 MW | 1.200 | heavy | 1,90 m | 0,82 |
| `arms-ironclad-gr1` | IRONCLAD ROTARY ARMS | standard | III | 2.900 kg | −0,9 MW | 1.300 | heavy | 1,50 m | 0,78 |
| `arms-raptor` | RAPTOR MEDIUM ARMS | standard | II | 2.100 kg | −0,6 MW | 700 | medium | 1,75 m | 0,64 |
| `arms-seraph` | SERAPH LIGHT ARMS | standard | I | 1.400 kg | −0,4 MW | 500 | light | 1,65 m | 0,52 |
| `arms-hydra` | HYDRA BRAWLER ARMS | standard | IV | 2.800 kg | −0,9 MW | 1.500 | brawler | 1,85 m | 0,70 |
| `arms-arachne-q4` | ARACHNE Q-4 SIDE MOUNTS | standard | III | 1.500 kg | −0,5 MW | 900 | heavy | 1,20 m | 0,70 |
| `arms-hawk-m1` | HAWK M-1 SIDE GUNS | standard | III | 3.000 kg | −0,9 MW | 1.300 | heavy | 1,70 m | 0,80 |
| `arms-pike-p0` | PIKE P-0 SIDE MODULES | standard | IV | 3.400 kg | −1,0 MW | 1.500 | heavy | 1,80 m | 0,82 |
| `arms-paladin-d1` | PALADIN D-1 ARMS | standard | III | 2.200 kg | −0,7 MW | 900 | medium | 1,60 m | 0,66 |
| `arms-treader-t1` | TREADER T-1 ARMS | standard | II | 1.700 kg | −0,5 MW | 600 | light | 1,40 m | 0,55 |
| `arms-arachne-q6` | ARACHNE Q-6 SIDE MOUNTS | standard | IV | 2.000 kg | −0,6 MW | 1.000 | heavy | 1,20 m | 0,75 |
| `arms-titan-rampart` | RAMPART T-ARMS | Titan | IV | 11.500 kg | −3,4 MW | 4.600 | heavy | 1,95 m | 0,88 |
| `arms-titan-reaver` | REAVER T-ARMS | Titan | III | 8.800 kg | −2,6 MW | 3.900 | brawler | 2,00 m | 0,66 |

**Modelli dei mech** (`skin`, `data/skins.ts`, `data/skinRigs.json`, `parts/SkinParts.tsx`, `tools/modelli/blender`). Tutti i telai, le gambe e le braccia sono modelli originali del progetto, divisi in pezzi rigidi con l'origine nelle articolazioni: scafo; coscia, stinco, garretto e piede per gamba (numerati, con quattro zampe); spalla per lato. Il rig prende dal modello la cinematica delle gambe, la posizione della spalla e i perni delle armi; i pezzi si appendono ai gruppi che la cinematica muove e restano fuori dal batch statico (`UNBATCHED`), con le loro texture. Nessun modello ha armi proprie: su ogni perno si vede l'arma montata, composta con il kit. Con gambe o scafo di altri moduli i pezzi si spostano in quota insieme allo scafo.

| Modello | Pezzi che lo usano | Che cos'è |
| --- | --- | --- |
| `ironclad` | IRONCLAD GR-1, CITADEL-1, COLOSSUS T-BIPED, RAMPART T-ARMS | corazzata a vapore: casamatta rivettata, sperone, torre di comando, due fumaioli |
| `battle` | NOMAD-4 WARDEN, MK-4 STRIDER, RAPTOR, TREADER T-1 (telaio, gambe, braccia) | fortezza gialla: torre ottagonale, vetro a feritoia, lama sul muso, gambe corte |
| `tl22` | AEGIS-7 BASTION, CORVUS-8 BROADSIDE, ATLAS H-BIPED, BULWARK | elicottero su zampe: fusoliera lunga, due tettucci, gondole dei motori, coda a V |
| `military` | GHOST V-BIPED, WARLORD-2, MAMMOTH T-STRIDER, REAVER T-ARMS, PALADIN D-1 (telaio, gambe, braccia) | cavaliere blu e bianco: corazza a petto, elmo con la cresta, falde |
| `camo` | HAWK M-1 (telaio, gambe, braccia), VIPER-9 STILETTO, SHRIKE-6 HARRIER, SCOUT L-BIPED, HERON R-BIPED, SERAPH | ricognitore mimetico: cabina a vetri, verricello, palo dei sensori |
| `pvo` | PIKE P-0, KODIAK-3 COLOSSUS, TAURUS-6 BREACHER, BASTION SIEGE BIPED, HYDRA | contraerea verde: tamburo con gli oblò, cupola, piatto del radar |
| `ragno3` | ARACHNE Q-6 e ARACHNE Q-4 (telaio, quattro zampe, affusti) | granchio: gusci sovrapposti, grappolo d'occhi, quattro zampe ad arco |
| `araldo` | ARALDO A-6 (telaio, gambe, braccia) | sentinella alta con un elmo stretto e due ali di corazza al posto degli avambracci |
| `medusa` | MEDUSA M-8 | cupola a spicchi su quattro zampe raccolte, affusti ai quattro angoli |
| `demolitore` | DEMOLITORE D-9 | gobbo rosso: a destra un tamburo con il cannone nel mozzo, a sinistra un affusto; i due bracci sono pezzi diversi |
| `falcata` | FALCATA F-7 | scafo a becco su zampe inverse, rastrelliera al centro del dorso |
| `scorpione` | SCORPIONE S-4 | busto ad arco con un occhio solo su quattro zampe larghe |
| `grifone` | GRIFONE G-8 | rapace con due semiali che reggono un'arma sopra e una sotto |
| `tempra` | TEMPRA T-1 (telaio, gambe, braccia) | mech da linea rosso con la cabina a vetri inclinati |

**Sei modelli sostituiti per la licenza (1.12.0).** I file `riot`, `arctic`, `x10`, `ragno2`, `dva` e `treader` non erano vendibili (licenza NonCommercial, concept o design di terzi, provenienza incerta: vedi `docs/superpowers/audit/2026-12-22-licenze-modelli.md`) e sono stati tolti con le loro specifiche di taglio. I pezzi del catalogo che li usavano portano ora un modello tenuto; cambiano solo la `skin` e quello che la skin fissa (sagoma dello scafo, altezza dell'anca e appoggio delle gambe, ricavati dal modello nuovo): nomi, masse, potenze, corazze, prezzi, stabilità, portate, offerte e baie di fabbrica restano quelli di prima. Il modello nuovo è scelto per struttura: lo stesso tipo di gamba, e la classe di massa e la sagoma più vicine.

| Modello tolto | Pezzi | Modello nuovo | Perché |
| --- | --- | --- | --- |
| `riot` | VIPER-9 STILETTO, SHRIKE-6 HARRIER, SCOUT L-BIPED, HERON R-BIPED, SERAPH | `camo` | bipede alto e stretto di classe leggera: l'altezza dell'anca (2,15 m contro 2,49) e la cabina alta sono le più vicine |
| `arctic` | KODIAK-3 COLOSSUS, TAURUS-6 BREACHER, BASTION SIEGE BIPED, HYDRA | `pvo` | bipede pesante da assedio: anca a 2,25 m (era 2,21), appoggio 1,75×1,80 (era 1,92×1,80) e scafo di pari volume |
| `x10` | CITADEL-1, COLOSSUS T-BIPED, RAMPART T-ARMS | `ironclad` | assaltatore squadrato per il Titan, anca a 2,25 m (era 2,24); lo scafo Titan WARLORD-2 resta `military`, così i due Titan si distinguono |
| `dva` | PALADIN D-1 (telaio, gambe, braccia) | `military` | bipede tozzo a guscio: la sagoma dello scafo (3,08×2,75×3,48 contro 2,91×2,68×3,26) è quasi la stessa |
| `treader` | TREADER T-1 (telaio, gambe, braccia) | `battle` | piccolo ricognitore largo e basso: stessa larghezza di scafo (2,96 m) e gambe corte |
| `ragno2` | ARACHNE Q-4 (telaio, quattro zampe, affusti) | `ragno3` | l'unico altro quadrupede: ora Q-4 e Q-6 condividono il modello |

Dopo la sostituzione i modelli usati dai mech del catalogo sono sette: `camo` (FALCO, SPETTRO, SCORRIDORE), `pvo` (PICCA, BASTIONE, CUNEO), `battle` (MD-7, CINGOLO), `ironclad` (IRONCLAD, CITTADELLA), `military` (PALADINO, più i pezzi WARLORD-2, MAMMOTH, REAVER e GHOST), `tl22` (LANCIA, BORDATA) e `ragno3` (ARACNIDE, COLOSSO).

### Tempra T-1 e i mech d'assalto

Ogni mech ha telaio, gambe e braccia con lo stesso suffisso (`chassis-araldo-a6`, `legs-araldo-a6`, `arms-araldo-a6`): sono di classe standard e si combinano con tutti gli altri pezzi. I sei d'assalto hanno i piloni dorsali pesanti, la Tempra medi. I loro modelli si caricano solo quando servono (`ON_DEMAND` in `SkinParts.tsx`): in baia, in vetrina, o fra gli ostili, scelti prima che si alzi la copertina.

| Suffisso | Tier | Massa telaio | Corazza telaio | Gambe | Portata gambe | Stabilità | Massa braccia | Corazza braccia |
| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| `tempra-t1` | III | 8.100 kg | 3.200 | biped | 27.000 kg | 85 | 2.800 kg | 1.250 |
| `araldo-a6` | IV | 8.400 kg | 3.500 | biped | 30.000 kg | 86 | 3.600 kg | 2.400 |
| `medusa-m8` | IV | 9.800 kg | 4.300 | quad | 40.000 kg | 90 | 2.200 kg | 1.100 |
| `demolitore-d9` | IV | 10.600 kg | 4.700 | biped | 40.000 kg | 92 | 4.200 kg | 2.300 |
| `falcata-f7` | IV | 7.600 kg | 2.900 | reverse | 32.000 kg | 86 | 1.700 kg | 900 |
| `scorpione-s4` | IV | 9.200 kg | 3.700 | quad | 40.000 kg | 96 | 1.900 kg | 1.000 |
| `grifone-g8` | III | 7.900 kg | 3.200 | biped | 30.000 kg | 87 | 1.800 kg | 1.000 |

### Armi — 25 (19 standard, 6 Titan)

Le armi standard hanno una **taglia** (leggera, media, pesante) e si montano solo su attacchi della stessa taglia o più grandi: le spalle prendono la taglia dal telaio, le mani dalle braccia (pesanti → pesante, leggere → leggera, le altre → media). Ogni arma ha un **caricatore** e un tempo di **ricarica**: svuotato il caricatore l'arma tace per la ricarica, poi riparte. Le gittate sono in scala ai mech: 250 unità = 12,5 km.

| ID | Nome | Taglia | Tipo di danno | Cadenza | Caricatore | Ricarica | Gittata | Meccanica |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `wpn-raffica-l12` | RAFFICA L-12 | leggera | cinetico | 10/s | 90 | 10 s | 495 m | dopo 3 s di fuoco continuo cadenza ×1,5; ×1,6 contro gli scudi |
| `wpn-falco-l20` | FALCO L-20 | leggera | cinetico | 6,5/s | 60 | 10 s | 792 m | più precisa a distanza |
| `wpn-vortice-s3` | VORTICE S-3 | leggera | esplosivo | 6/s | 12 | 12 s | 594 m | salve da 3 missili a ricerca; serve l'aggancio |
| `wpn-rovo-r4` | ROVO R-4 | leggera | esplosivo | 8/s | 16 | 12 s | 495 m | salve da 4 razzi, esplosione larga |
| `wpn-grandine-a9` | GRANDINE A-9 | leggera | esplosivo | 6/s | 24 | 15 s | 1,1 km | salve da 4 razzi a parabola; non sotto 300 m |
| `wpn-egida` | EGIDA | leggera | — | — | — | — | — | scudo da 3.000 punti sui colpi dal davanti (±66°) |
| `wpn-raffica-m24` | RAFFICA M-24 | media | cinetico | 16/s | 150 | 10 s | 495 m | doppia canna, come la Raffica L-12 |
| `wpn-falco-m40` | FALCO M-40 | media | cinetico | 8/s | 80 | 10 s | 792 m | oltre 400 m danno ×1,25 |
| `wpn-maglio-p8` | MAGLIO P-8 | pesante | cinetico | 2,6/s | 10 | 10 s | 495 m | 10 pallettoni; danno pieno fino a 200 m, nullo oltre 495 |
| `wpn-dardo-c11` | DARDO C-11 | pesante | cinetico | 1,4/s | 6 | 9 s | 1,1 km | proiettile unico, velocissimo e pesante |
| `wpn-vampa-f6` | VAMPA F-6 | leggera | energia | 14/s | 140 | 9 s | 198 m | lanciafiamme: getto continuo senza tracciante; danno pieno fino a 99 m, nullo oltre 198 |
| `wpn-folgore-e5` | FOLGORE E-5 | media | energia | 2/s | 10 | 8 s | 726 m | plasma a carica dalla batteria: pieno danno dopo 1,5 s dall'ultimo colpo, mai sotto il 30% |
| `wpn-sciame-g12` | SCIAME G-12 | media | esplosivo | 1,2/s | 8 | 14 s | 990 m | granata a parabola che in discesa si apre in 6 bombette entro 30 m; non sotto 264 m |
| `wpn-ariete-h1` | ARIETE H-1 | pesante | esplosivo | 0,8/s | 4 | 12 s | 858 m | un razzo grosso e lento, esplosione di 30 m |
| `wpn-tridente-t3` | TRIDENTE T-3 | pesante | cinetico | 2,4/s | 15 | 10 s | 1,0 km | tre canne lunghe, salve da 3 colpi |
| `wpn-quadriga-q4` | QUADRIGA Q-4 | pesante | cinetico | 8/s | 96 | 11 s | 891 m | autocannone a quattro canne |
| `wpn-diade-b2` | DIADE B-2 | media | cinetico | 2,4/s | 12 | 9 s | 990 m | due canne lunghe, salve da 2 colpi veloci |
| `wpn-bombarda-s9` | BOMBARDA S-9 | pesante | esplosivo | 1,3/s | 8 | 11 s | 627 m | obice corto: colpo lento e pesante, esplosione di 13 m |
| `wpn-gemella-g10` | GEMELLA G-10 | media | cinetico | 20/s | 200 | 11 s | 479 m | due fasci di canne rotanti; dopo 3 s cadenza ×1,4; ×1,5 contro gli scudi |

Tre meccaniche hanno un campo loro in `WeaponPart`, letto da `useFireControl.ts` e `ProjectileSystem.tsx`:

- `flame`: il colpo vive solo fino alla gittata (`range / projectileSpeed`) e si disegna con le fiamme lungo la strada (`spawnFlames`), non con il tracciante; il suono è un rombo fatto di fiotti corti (`sound.flame`).
- `charge: { time, min }`: in missione la quota di danno è il tempo passato dall'ultimo colpo diviso `time`, mai sotto `min`; il primo colpo e i colpi in collaudo e degli ostili sono pieni. Il colpo carico è anche più grosso.
- `cluster: { count, spread }`: la granata, in discesa e con il suolo a meno di 24 unità, emette `count` bombette (`bomblet: true`, senza suono di sparo) che cadono entro `spread` unità dal punto e scoppiano ciascuna con il danno e il raggio dell'arma.

I Titan tengono le loro armi, tutte di taglia pesante, con caricatore e ricarica ricavati dalla cadenza:

| ID | Nome | Classe | Tier | Massa | Potenza | Tipo | Danno | Cadenza | Proiettile | Velocità alla volata | Rinculo per colpo |
| --- | --- | --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| `wpn-titan-longbow` | LONGBOW SIEGE RAIL | Titan | IV | 7.800 kg | −9,5 MW | ballistic | 2.600 | 0,4/s | 24 kg | 2.500 m/s | 60.000 N·s |
| `wpn-titan-tremor` | TREMOR HOWITZER | Titan | IV | 9.400 kg | −3,8 MW | ballistic | 4.200 | 0,14/s | 260 kg | 240 m/s | 62.400 N·s |
| `wpn-titan-thresher` | THRESHER ROTARY | Titan | III | 5.200 kg | −4,2 MW | ballistic | 310 | 11/s | 2,6 kg | 1.080 m/s | 2.808 N·s |
| `wpn-titan-bulwark` | BULWARK AUTOCANNON | Titan | III | 6.100 kg | −3,0 MW | ballistic | 1.150 | 1,3/s | 9,5 kg | 1.250 m/s | 11.875 N·s |
| `wpn-titan-sunspear` | SUNSPEAR BEAM | Titan | IV | 4.600 kg | −14,0 MW | energy | 1.900 | 0,9/s | — | — | 0 N·s |
| `wpn-titan-cleaver` | CLEAVER T-BLADE | Titan | III | 3.900 kg | −2,4 MW | melee | 3.400 | 0,8/s | — | — | 0 N·s |

Le armi standard di prima (railgun, Vulcan, Hydra, plasma, lama, autocannone, laser, mortaio) diventano quella nuova più simile nei salvataggi e nel magazzino (`RETIRED_WEAPONS` in `data/partsCatalog.ts`); se non ci sta nel suo attacco scende di taglia nella stessa famiglia (Dardo → Falco M-40 → Falco L-20, Maglio → Raffica M-24 → Raffica L-12).

I razzi d'artiglieria partono a 54° con la velocità che li fa ricadere sul punto mirato, con una gravità tripla perché la parabola duri secondi; il vento non li sposta. I missili a ricerca inseguono l'ostile agganciato, salendo un poco sopra la linea di mira per scavalcare i ripari bassi.

Un missile esce dal tubo al 30% della crociera e accelera a 110 m/s². Gli ostili aprono il fuoco solo entro 260 m, qualunque sia la gittata. La gittata entra anche nella portata delle qualità di combattimento della scheda (`lib/combat.ts`), che quindi è cresciuta.

### Reattori — 6 (4 standard, 2 Titan)

| ID | Nome | Classe | Tier | Massa | Produzione | Corazza | Calore | Avviamento |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `reactor-atlas-fusion` | ATLAS FUSION CORE | standard | III | 2.100 kg | +12,0 MW | 500 | 40 °C | 1,4 s |
| `reactor-viper-cold` | VIPER COLD FUSION | standard | II | 1.200 kg | +7,0 MW | 300 | 20 °C | 1,0 s |
| `reactor-helios-antimatter` | HELIOS ANTIMATTER CORE | standard | IV | 3.200 kg | +20,0 MW | 600 | 95 °C | 2,1 s |
| `reactor-nomad-cell` | NOMAD HYDROGEN CELL | standard | II | 1.600 kg | +9,0 MW | 380 | 30 °C | 0,8 s |
| `reactor-titan-sunforge` | SUNFORGE TWIN CORE | Titan | IV | 12.000 kg | +62,0 MW | 2.200 | 90 °C | 2,6 s |
| `reactor-titan-keel` | KEEL FISSION STACK | Titan | III | 8.000 kg | +44,0 MW | 1.900 | 60 °C | 1,8 s |

### Elettronica di bordo — 6 (4 standard, 2 Titan)

| ID | Nome | Classe | Tier | Massa | Consumo | Radar | Telemetro | Stabilizzazione | Disturbo | Canali | Cablaggio |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `elx-sentry-s1` | SENTRY S1 | standard | I | 180 kg | 40 kW | 528 m | ±8% | 20% | 0% | 1 | 2,4 km |
| `elx-kestrel-r2` | LONGSIGHT R2 | standard | II | 260 kg | 70 kW | 924 m | ±4% | 35% | 10% | 2 | 3,6 km |
| `elx-aegis-fc3` | TALON FC-3 | standard | III | 340 kg | 100 kW | 726 m | ±1% | 75% | 15% | 2 | 5,1 km |
| `elx-orbital-ew4` | NIGHTVEIL EW-4 | standard | IV | 420 kg | 150 kW | 990 m | ±2% | 55% | 60% | 3 | 6,8 km |
| `elx-titan-bastion` | BASTION C2 SUITE | Titan | III | 1.400 kg | 250 kW | 1,3 km | ±1,5% | 80% | 30% | 4 | 14 km |
| `elx-titan-oracle` | ORACLE SIGINT CORE | Titan | IV | 1.900 kg | 350 kW | 1,5 km | ±0,8% | 90% | 55% | 6 | 19 km |

Effetti in missione (`FieldDirector`, `FieldCamera`, `useFireControl`, `Enemies`): un ostile compare su bussola e minimappa se è entro il raggio del radar o se il pilota lo ha visto negli ultimi 6 secondi; la distanza letta è quella vera × (1 ± errore del telemetro), con l'errore che cambia ogni 0,4 s; la dispersione delle armi cresce fino a 1 + 1,6 × (1 − stabilizzazione) a 4 m/s; l'errore di mira degli ostili è moltiplicato per 1 + 0,9 × disturbo. Senza modulo valgono radar 90 m, telemetro ±15%, nessuna stabilizzazione. In distinta: elettronica 10 + 9 × tier + 2 × km di cavo, 120 ore di lavoro per tonnellata.

> Il rinculo per colpo è `projectileMass × muzzleVelocity`, la quantità di moto che la fisica applica alla volata (vedi [fisica.md](fisica.md)). Laser e lame non hanno proiettile e non rinculano. `recoilAbsorb` delle braccia è lo smorzamento del servo di spalla.

## 3. Baie

`src/data/bays.ts` è la sorgente di verità per posizioni, classi e bersagli. Cinque baie standard a ferro di cavallo attorno al Titan, rivolte verso il corridoio; la baia Titan al centro, 15 m dietro la baia 03. Le baie esterne arretrano di 8 m rispetto a quella centrale, così ogni mecha resta visibile dal corridoio.

| Baia | Sigla | Classe | Posizione (x, z) | Yaw | Raggio piattaforma | Distanza bersaglio | Nominativo | Ruolo | Livrea |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| 1 | `01` | standard | (−17,5, −4,5) | 0,22 rad | 4,6 m | 12,5 m | VALKYRIE | Assalto | Grigio canna di fucile (`gunmetal`) |
| 2 | `02` | standard | (−9,5, 1,2) | 0,12 rad | 4,6 m | 12,5 m | WRAITH | Ricognizione | Bianco artico (`arctic`) |
| 3 | `03` | standard | (0,0, 3,5) | 0,00 rad | 4,6 m | 12,5 m | GOLIATH | Assedio | Verde oliva (`olive`) |
| 4 | `04` | standard | (9,5, 1,2) | −0,12 rad | 4,6 m | 12,5 m | SENTINEL | Presidio | Sabbia (`desert`) |
| 5 | `05` | standard | (17,5, −4,5) | −0,22 rad | 4,6 m | 12,5 m | REVENANT | Sperimentale | Nero opaco (`void`) |
| 6 | `T` | Titan | (0,0, −11,5) | 0,00 rad | 7,2 m | 28,0 m | LEVIATHAN | Titan d'assedio | Sabbia (`desert`) |

Nella scheda del mecha compare il **livello**: la media arrotondata dei tier dei moduli installati (I–IV → 1–4), calcolata da `computeBuildLevel` in `src/lib/stats.ts`. È un'indicazione di fascia, non entra nella fisica.

Costanti e funzioni:

```ts
DEFAULT_BAY = 3
MECH_CLASS_SCALE = { standard: 1, titan: 1.6 }
PLATFORM_TOP = 0.36            // superficie calpestabile
TARGET_CENTER_Y = 2.7          // quota del punto di mira

bayLabel(id)                   // '01'…'05', 'T': la sigla sulle schede e sul muro
bayLocalToWorld(id, local)     // rotazione Y + traslazione della baia
targetLocalOffset(id)          // [0, 0, targetDistance]: bersaglio nel sistema della baia
```

Durante un collaudo il mecha in prova sta nel campo di prova in città, montato attorno alla sua baia: gli altri restano in hangar, nascosti.

## 4. Loadout di fabbrica

`src/data/defaultBays.ts` definisce i sei mecha iniziali. Valori derivati calcolati con `computeBuildStats`:

| Baia | Nominativo | Massa | Portata | Carico | Potenza (prodotta / assorbita) | Bilancio | Corazza | Rinculo | Stabilità | Equilibrio | Altezza | Armi | Elettronica |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | VALKYRIE | 26.840 kg | 26.000 kg | 103,2% | 12,0 / 11,0 MW | +1,0 | 8.320 | 31,4 kN·s | 67 | 82 | 6,00 m | 4 | TALON FC-3 |
| 2 | WRAITH | 14.910 kg | 15.000 kg | 99,4% | 7,0 / 4,8 MW | +2,2 | 5.120 | 2,3 kN·s | 60 | 92 | 4,10 m | 3 | LONGSIGHT R2 |
| 3 | GOLIATH | 30.240 kg | 36.000 kg | 84,0% | 20,0 / 9,1 MW | +10,9 | 10.660 | 32,9 kN·s | 79 | 80 | 5,48 m | 3 | TALON FC-3 |
| 4 | SENTINEL | 19.880 kg | 34.000 kg | 58,5% | 9,0 / 6,6 MW | +2,4 | 7.080 | 2,4 kN·s | 79 | 97 | 5,36 m | 2 | SENTRY S1 |
| 5 | REVENANT | 20.670 kg | 20.000 kg | 103,4% | 12,0 / 8,1 MW | +3,9 | 6.110 | 3,7 kN·s | 76 | 83 | 3,42 m | 3 | NIGHTVEIL EW-4 |
| 6 | LEVIATHAN | 105.600 kg | 115.000 kg | 91,8% | 62,0 / 34,7 MW | +27,3 | 34.600 | 134,3 kN·s | 62 | 85 | 8,46 m | 4 | BASTION C2 SUITE |

Avvisi presenti sulle configurazioni di fabbrica:

- **VALKYRIE**: sovraccarico del 3% oltre il limite delle gambe (critico) e rinculo di 31,4 kN·s (attenzione).
- **WRAITH**: carico al 99% (attenzione).
- **GOLIATH**, **SENTINEL**: nessun avviso.
- **REVENANT**: sovraccarico del 3% oltre il limite delle gambe (critico).
- **LEVIATHAN**: carico al 92% (attenzione) e rinculo di 134,3 kN·s, il 78% dell'impulso che ribalta il telaio (attenzione).

Gli avvisi sono voluti: mostrano la diagnostica al lavoro anche sulle build predefinite.

Comportamento in collaudo (simulazione senza interfaccia, 12 stress test per baia): fuoco, raffiche e marcia sul posto non fanno cadere nessuno dei sei. Negli stress test GOLIATH e LEVIATHAN restano in piedi 12 volte su 12, SENTINEL 11; i bipedi più leggeri cadono spesso (VALKYRIE 6 su 12, WRAITH 11, REVENANT 10). In marcia comandata reggono tutti e sei (`tests/marcia.test.ts`). Il 10 del REVENANT è della configurazione 1.0.

### Armi di fabbrica per baia

| Baia | leftShoulder | rightShoulder | leftHand | rightHand |
| --- | --- | --- | --- | --- |
| 1 | VORTICE S-3 | DARDO C-11 | MAGLIO P-8 | FALCO M-40 |
| 2 | — | FALCO L-20 | EGIDA | RAFFICA L-12 |
| 3 | VORTICE S-3 | GRANDINE A-9 | — | RAFFICA M-24 |
| 4 | RAFFICA M-24 | RAFFICA L-12 | — | — |
| 5 | FALCO M-40 | FALCO L-20 | MAGLIO P-8 | DARDO C-11 |
| 6 | LONGBOW SIEGE RAIL | TREMOR HOWITZER | CLEAVER T-BLADE | BULWARK AUTOCANNON |

## 5. Mount e disponibilità

`getMountAvailability(loadout)` dice quali attacchi esistono; la loro posizione e il puntamento sono calcolati dal rig (`computeMechRig(loadout).mounts`, in `src/sim/rig.ts`):

| Mount | Dove | Portato da | Disponibile se |
| --- | --- | --- | --- |
| `leftShoulder`, `rightShoulder` | piloni dorsali, sopra gli spallacci | scafo | il telaio ha l'hardpoint |
| `leftHand`, `rightHand` | sotto l'avambraccio | braccio | ci sono le braccia |

Senza braccia, gli slot delle mani sono `available: false` e la UI li mostra barrati.

## 6. Salvataggi

### Stato automatico — `aegis-hangar-state-v1`

Scritto dal middleware `persist` di Zustand. Contiene solo `bays` e `activeBay`.

```json
{
  "state": {
    "bays": [
      {
        "id": 1,
        "loadout": {
          "chassisId": "chassis-aegis-7",
          "legsId": "legs-atlas-biped",
          "armsId": "arms-bulwark",
          "reactorId": "reactor-atlas-fusion",
          "weapons": {
            "rightShoulder": "wpn-railgun-mk9",
            "leftShoulder": "wpn-hydra-6",
            "leftHand": "wpn-reaper-blade",
            "rightHand": "wpn-plasma-lance"
          },
          "paint": "gunmetal",
          "callsign": "VALKYRIE",
          "role": "Assalto"
        },
        "testMode": false,
        "engineOn": false,
        "fireTick": 0,
        "stressTick": 0,
        "targetHp": 1000,
        "targetHitTick": 0,
        "lastEquip": null
      }
    ],
    "activeBay": 1
  },
  "version": 1
}
```

Il `merge` è difensivo: ricostruisce le baie dai default, forza test/motori spenti, HP a 1000 e scarta log, toast, boot e guida.

### Build salvate — `aegis.mechbay.builds.v1`

```json
{
  "1": {
    "loadout": { "...": "..." },
    "savedAt": "2026-12-02T10:15:30.000Z"
  },
  "3": {
    "loadout": { "...": "..." },
    "savedAt": "2026-12-02T10:20:00.000Z"
  }
}
```

`loadBuild` valida che telaio, gambe e reattore esistano prima di applicare il loadout. Una build corrotta produce un toast critico, non un crash.

### Qualità — `aegis.mechbay.quality.v1`

Valori ammessi: `auto`, `high`, `low`.

### Azienda — `aegis.mechbay.company.v1`

Orologio simulato (`clock`, minuti dal 7 aprile 2031 alle 7), velocità, crediti, reputazione, livello d'accesso, licenza Titan, materiali, magazzino dei moduli (`stock`, per id), lavori (produzioni, consegne, recuperi, riparazioni, acquisti), prestiti, registro dei collaudi, aziende che rifiutano prestiti e **usura dei mech** (`wear`, per baia: stato `recovering`, `assess`, `repairing` o `empty`, salute di ogni pezzo da 0 a 1, e il loadout com'era). Il pannello aperto (`view`) non viene salvato. Le chiavi nuove prendono il valore iniziale se mancano in un salvataggio vecchio.

### Audio — `aegis.mechbay.audio.v1`

```json
{ "enabled": true, "volume": 0.8 }
```

### Progetti 3D — `mechsim.progetti.v1`

L'elenco dei progetti importati (`data/progetti.ts`, `store/useProgettiStore.ts`): nome, azienda, file, modello di serie, orientamento e, per i mech, taglio e misure delle articolazioni. I file stanno in IndexedDB, archivio `mech-simulator-modelli` (`lib/archivioModelli.ts`). Lo store si carica prima di quello dell'hangar e registra i pezzi in `ALL_PARTS`, `PART_INDEX` e `SKINS`; `lib/modello3d.ts` legge il file e lo taglia nei pezzi del rig. Un progetto che manca si toglie dai mech con `senzaProgettiPersi`; in rete va `loadoutDiSerie`.

`mechsim.officina-nuova.v1` segna le officine nate con un solo mech (`START_BAY` in `data/bays.ts`, `startingWear` in `useCompanyStore.ts`).

### Licenza — `licenza.json`

A differenza degli altri, non sta nel `localStorage`: è un file nella cartella dati dell'app (`app.getPath('userData')`, la stessa che ha la cartella `partite`), scritto dal processo principale (`electron/licenza.ts`). Nel browser di sviluppo non esiste.

```json
{
  "primoAvvio": 1797840000000,
  "ultimoVisto": 1797926400000,
  "chiave": null,
  "ultimoControllo": null,
  "revocata": false
}
```

| Campo | Significato |
| --- | --- |
| `primoAvvio` | primo avvio in assoluto, in millisecondi; da qui contano i 7 giorni di prova (`GIORNI_PROVA`) |
| `ultimoVisto` | il momento più recente in cui il programma è stato avviato; la prova non torna indietro, quindi vale il più recente fra l'ora del computer e questo (i 30 giorni senza rete di una chiave usano invece l'ora vera) |
| `chiave` | il testo della chiave attivata, ripulito da spazi e caratteri invisibili; `null` in prova |
| `ultimoControllo` | ultimo controllo riuscito, in millisecondi: oggi è il momento dell'attivazione. Conta solo con il controllo online acceso (`CONTROLLO_ONLINE_ATTIVO`), che è spento: sono i 30 giorni senza rete (`GIORNI_SENZA_RETE`) |
| `revocata` | `true` blocca la licenza; nulla la imposta finché non c'è un server, e l'attivazione di una chiave la rimette a `false` |

Si scrive all'avvio, se `primoAvvio` o `ultimoVisto` cambiano, e quando una chiave viene accettata. La scrittura è atomica: prima un file temporaneo nella stessa cartella (`licenza.json.<pid>.tmp`), poi la rinomina sopra `licenza.json`, ritentata qualche volta su Windows se un antivirus tiene il file; un'interruzione a metà non lascia mai un file rotto. Le operazioni passano una alla volta da una coda.

File mancante, illeggibile, che non è JSON o con un campo del tipo sbagliato: si riparte dai valori iniziali, cioè la prova ricomincia da oggi e una chiave già attivata va reinserita (non è un errore, è un limite noto: vedi [sviluppo.md](sviluppo.md#8-licenza-prova-e-chiavi)). Una `chiave` salvata che non si verifica più, per esempio dopo un cambio della chiave pubblica, conta come nessuna chiave. Se il file non si può scrivere l'avvio non fallisce, ma la prova riparte da oggi a ogni avvio; l'attivazione di una chiave, invece, viene rifiutata con un messaggio che lo dice.

## 7. Aggiungere un modulo

1. **Apri** `src/data/partsCatalog.ts` e aggiungi l'oggetto all'array della categoria giusta (`CHASSIS_PARTS`, `LEGS_PARTS`, `ARMS_PARTS`, `WEAPON_PARTS`, `REACTOR_PARTS`); i moduli Titan stanno negli array `TITAN_*` dello stesso file.
2. **Rispetta il tipo**: usa un `id` univoco e tutti i campi obbligatori della categoria. TypeScript segnalerà i mancanti.
3. **Non serve altro per il catalogo**: `ALL_PARTS` e `PART_INDEX` sono derivati automaticamente. Per un modulo Titan aggiungi `mechClass: 'titan'`.
4. **Verifica il renderer**:
   - una nuova arma si compone con `kit`: `receiver`, `barrel` e, se servono, `tip`, `feed` e `optic` (i nomi sono in `WeaponKit`, `src/types/mecha.ts`). Ogni pezzo va con ogni altro;
   - un pezzo nuovo si modella in `tools/modelli/blender/armi.py` e si aggiunge a `WeaponKit`; `tests/crediti.test.ts` controlla che ogni pezzo usato esista in `weapons.glb`;
   - un nuovo `legType` richiede un ramo in `LegsModel.tsx`, uno in `rig.ts` (geometria e pad) e uno in `massModel.ts` (masse e collider), più una voce nelle tabelle per tipo di locomozione (`suspension.ts`, `suspensionSolver.ts`, `PhysicsMecha.tsx`, `lib/combat.ts`, `labels.ts`): TypeScript le segnala tutte;
   - un nuovo `style` di telaio richiede la sua voce in `TRAITS`, `HULL_SIDE` e `SENSOR_RAISE`, uno scafo in `HullBody` e una cabina in `Cockpit` (`ChassisModel.tsx`), più `PROW_LENGTH` e `COCKPIT_SEAT` in `rig.ts`.
5. **Verifica la UI**: il modulo compare nell'Arsenale, nella ricerca e nei conteggi.
6. **Esegui**:

```bash
npm run typecheck
npm run build
```

7. **Prova in app**: equipaggialo, controlla la diagnostica, avvia un collaudo e spara.

### Aggiungere una baia

1. estendi `BayId` in `src/types/mecha.ts`;
2. aggiungi il layout in `BAY_LAYOUTS` (`src/data/bays.ts`) con classe, raggio della piattaforma e distanza del bersaglio;
3. aggiungi il loadout in `DEFAULT_LOADOUTS` (`src/data/defaultBays.ts`).

Il resto segue da solo: selettore, scorciatoie numeriche, camera, campo di prova, bersaglio e recinto fisico leggono `BAY_LAYOUTS`. Controlla solo che la nuova baia stia nell'inquadratura della panoramica (`HANGAR_ORBIT` in `orbit.ts`) e dentro il capannone (`HangarEnvironment.tsx`).

## 8. Estendere il modello di dominio

Se aggiungi un campo a una parte:

1. aggiungilo all'interfaccia in `src/types/mecha.ts`;
2. valorizzalo nel catalogo;
3. usalo in `computeBuildStats` se deve influenzare la diagnostica;
4. mostralo in `InventoryPanel`/`BuildPanel` se deve essere visibile;
5. se influenza la fisica, usalo nel modulo di `src/sim` che gli compete (rig, masse, sospensioni, balistica).

Se aggiungi una statistica derivata:

1. campo in `BuildStats`;
2. calcolo in `computeBuildStats`;
3. eventuale warning;
4. visualizzazione in `BuildPanel` o `TestPanel`.

## Economia e progressione

Regole in `src/lib/economy.ts` e `src/lib/production.ts`; stato in `src/store/useCompanyStore.ts`.

### Tempo

Un giorno simulato ogni due minuti reali (`SIM_MINUTES_PER_SECOND = 12`), senza moltiplicatori né pausa; *Avanti di 12 ore* (`advanceHours(ADVANCE_HOURS)`) porta l'orologio avanti di dodici ore simulate eseguendo in ordine lavori e scadenze, come il tempo normale (un vecchio salvataggio con la velocità salvata la ignora). `skipToNextEvent` (al prossimo lavoro finito, consegna o scadenza) resta nello store per le prove e per il simulatore di carriera, non nell'interfaccia. Il tempo scorre solo con l'app aperta.

### Materiali

| Materiale | Unità | Prezzo di mercato |
| --- | --- | ---: |
| Acciaio strutturale | t | 1.800 cr |
| Leghe di titanio | kg | 42 cr |
| Elettronica | moduli | 2.600 cr |
| Attuatori | pz | 5.200 cr |
| Celle energetiche | pz | 3.900 cr |

Dotazione iniziale: 2.400.000 cr, acciaio 36 t, titanio 2.400 kg, elettronica 90, attuatori 36, celle 24, reputazione 20, accesso livello 2.

La **distinta** di un modulo (`billOf`) dipende da massa, categoria e tier: lo scafo è per il 72% della massa acciaio, le gambe ricevono quattro attuatori per giunto, le armi a energia e i reattori consumano celle. Le **ore di lavoro** (`laborHours`) crescono con la massa e il tier; costano 85 cr l'una. La **durata** in officina divide le ore su otto tecnici e due turni da otto ore, con un minimo di due ore simulate.

### Accesso ai moduli

| Livello | Moduli | Come si ottiene |
| --- | --- | --- |
| 2 | tier I e II | all'apertura |
| 3 | tier III | collaudi certificati di 2 mecha di livello ≥ 2, in baie diverse, e 30 missioni superate |
| 4 | tier IV | collaudi certificati di 3 mecha di livello ≥ 3, in baie diverse, e 90 missioni superate |
| Titan | moduli Titan | livello 4, reputazione 60 e 180 missioni superate |

L'accesso serve per **produrre** un modulo; uno già in magazzino (per esempio smontato da un altro mecha) si monta sempre. Il vincolo dei livelli regola la **produzione di pezzi nuovi** e la **licenza Titan**; non regola l'acquisto di mech completi dal catalogo, che per progetto non chiede livelli (un Titan resta legato alla licenza). Chi vuole un mech di livello alto subito può quindi comprarlo, al prezzo di catalogo.

### Collaudi

Ogni missione avviata costa 12.000 cr. È **certificata** se si chiude con successo (poligono completato, ostili fuori combattimento) senza espulsione e con una build senza avvisi critici. Un'espulsione entra nel registro come collaudo bocciato; una missione interrotta dal pilota non entra. Il premio di un mecha di livello L è 55.000 × L cr, acciaio 2 × L t, elettronica 4 × L e 5 × L punti di reputazione; per un Titan crediti e materiali valgono due volte e mezzo e la reputazione una e mezza.

### Curva della carriera (misurata)

I livelli d'accesso chiedono, oltre ai collaudi per baia, un numero di **missioni superate** (collaudi certificati in tutto, contatore `certified` dell'azienda): 30 per il livello 3, 90 per il 4, 180 per la licenza Titan (`MISSIONI_LIVELLO_3`, `MISSIONI_LIVELLO_4`, `MISSIONI_TITAN` in `src/lib/economy.ts`). Il pannello Licenze e l'arsenale mostrano «Servono N missioni superate (finora X)». Chi ha già un livello o la licenza li tiene; un salvataggio senza il contatore riparte dalle missioni ancora nel registro dei collaudi.

`node tools/economia/carriera.mjs` fa usare agli store veri (`useCompanyStore`, `useHangarStore`) a un utente ipotetico: una missione dopo l'altra, sempre col mech che rende di più; quando le baie certificate non bastano per il livello successivo compra dal catalogo il mech più economico che serve (Ironclad GR-1, 997.000 cr, sei giorni) e salta al prossimo evento (`skipToNextEvent`) in attesa della consegna. Non compra altro. Missioni, giorni simulati, crediti e reputazione sono misurati; le ore dipendono dalla durata di una missione, che il codice non fissa (solo 9 s di calata, 5 s di rapporto, 8 s di tregua tra le ondate): si assumono 4 minuti per lo scontro, sosta in hangar compresa; il passo è tarato su quei 4 minuti e le missioni più brevi, come il Poligono, accorciano il percorso (non c'è un tetto di durata). Non conta riparazioni né cambi d'equipaggiamento: è un limite inferiore. `tests/economia.test.ts` (nella catena di `npm test`) fissa gli obiettivi `OBIETTIVO_ORE_LIVELLO_3 = 2` e `OBIETTIVO_ORE_TITAN = 12` con tolleranza del 25%.

| Traguardo | Missioni | Giorni simulati | Ore d'uso | Crediti | Reputazione |
| --- | ---: | ---: | ---: | ---: | ---: |
| Livello 2 | 0 (c'è dall'apertura) | 0 | 0 | 2.400.000 | 20 |
| Livello 3 | 30 | 60 | 2,0 | 18,2 M | 100 |
| Livello 4 | 90 | 186 | 6,0 | 49,1 M | 100 |
| Licenza Titan | 180 | 366 | 12,0 | 97,5 M | 100 |

Prima del vincolo i traguardi 3, 4 e Titan arrivavano dopo 2, 3 e 3 missioni (4, 12 e 12 giorni simulati; 0,13, 0,20 e 0,20 ore). Le baie diverse si leggono dal record del miglior livello certificato per baia (`certifiedBays`), che non si perde con il registro dei collaudi (gli ultimi 40): chi usa sempre lo stesso mech per cento missioni conserva le baie già certificate. Con missioni da 5,5 minuti (resistenza, difficile) gli stessi traguardi valgono 2,75, 8,25 e 16,5 ore. I crediti non frenano la carriera: a fine percorso sono decine di volte il prezzo di un mech di livello 3 o 4 (1,0 a 1,5 M).

### Mercato

| Lotto | Fornitore | Consegna |
| --- | --- | ---: |
| Acciaio 10 t | Acciaierie del Nord | 2 giorni |
| Acciaio 40 t | Acciaierie del Nord | 5 giorni |
| Titanio 1.000 kg | Forge Meridiane | 4 giorni |
| Elettronica 20 | Kestrel Systems | 3 giorni |
| Attuatori 10 | Aegis Dynamics | 4 giorni |
| Celle 10 | Orbital Foundries | 6 giorni |

Si paga all'ordine, al prezzo di mercato.

### Prestiti

| Azienda | Lotto | Sovrapprezzo | Durata | Reputazione minima |
| --- | --- | ---: | ---: | ---: |
| Orbital Foundries | acciaio 30 t, titanio 2.000 kg | 9% | 14 giorni | 10 |
| Kestrel Systems | elettronica 40, celle 16 | 12% | 10 giorni | 25 |
| Aegis Dynamics | attuatori 24, elettronica 16, titanio 1.200 kg | 15% | 7 giorni | 40 |

I materiali arrivano subito; alla scadenza si addebita in crediti il valore di mercato più il sovrapprezzo. Rimborsare prima vale 2 punti di reputazione. Se alla scadenza la cassa non basta il prestito è insoluto: reputazione −20 e niente prestiti da quell'azienda per 30 giorni. Un solo prestito aperto per azienda.

### Usura, riparazione e rottamazione (`lib/repair.ts`)

A fine missione il rapporto diventa la salute dei pezzi: scafo = il minimo fra struttura e serbatoio, reattore = nucleo, gambe, braccia e ogni arma con la sua salute. Un mech espulso o danneggiato va in recupero: 8 ore dopo un'espulsione, 2 se rientra in elicottero.

| Salute del pezzo | Intervento | Materiali | Ore |
| --- | --- | --- | --- |
| oltre il 98% | nessuno | — | — |
| dal 15% al 98% | riparazione | 55% della distinta × danno | 70% delle ore di produzione × danno, almeno 1 |
| fino al 15% | riciclo e ricambio dal magazzino | nessuno | 2 |
| fino al 15% | riciclo e ricambio prodotto | distinta intera | ore di produzione |

Il riciclo di un rottame rende il 30% della sua distinta, e i materiali entrano nel conto della riparazione stessa. La **rottamazione** di tutto il mech rende per ogni pezzo il 30% della distinta × (0,4 + 0,6 × salute); la baia resta vuota. **Ricostruire** un mech rottamato costa come produrne tutti i pezzi, meno quelli già in magazzino. La manodopera si paga a 85 cr l'ora e la durata segue la stessa squadra della produzione.

### Catalogo mech (`data/mechCatalog.ts`)

`SPECIAL_FOES` elenca i mech che possono arrivare fra gli ostili speciali. L'ordine viaggia in rete: si aggiunge solo in fondo.

| Modello | Produttore | Base | Livello | Consegna | Prezzo |
| --- | --- | --- | ---: | ---: | ---: |
| MD-7 Presidio | Meridian Dynamics | bipede da presidio | 2 | 5 giorni | 722.000 cr |
| MD-9 Spettro | Meridian Dynamics | bipede da ricognizione | 2 | 4 giorni | 630.000 cr |
| Lancia FA-2 | Ferrum Atlas | bipede d'assalto | 3 | 6 giorni | 1.059.000 cr |
| Bastione KX-4 | Korvax Heavy Industries | bipede d'assedio | 4 | 8 giorni | 1.267.000 cr |
| SR-3 Scorridore | Meridian Dynamics | incursore leggero (SHRIKE-6, HERON), VAMPA e Raffica L-12, 11,4 m | 2 | 4 giorni | 635.000 cr |
| Bordata FB-5 | Ferrum Atlas | supporto a scafo largo (CORVUS-8, ATLAS), SCIAME, Raffica M-24 e FOLGORE, 15,2 m | 3 | 6 giorni | 1.025.000 cr |
| Ironclad GR-1 | Ferrum Atlas | mech da linea importato (IRONCLAD), due Raffica M-24 sulle braccia e Grandine A-9 sulla spalla, 15,7 m | 3 | 6 giorni | 997.000 cr |
| Cuneo KX-6 | Korvax Heavy Industries | sfondatore pesante (TAURUS-6, BASTION SIEGE), ARIETE, Raffica M-24, VAMPA e Falco M-40, 16,7 m | 3 | 8 giorni | 1.307.000 cr |
| Aracnide Q-4 | Korvax Heavy Industries | quadrupede (ARACHNE Q-4), due Dardo C-11 sul dorso e due Raffica M-24, granchio più leggero del Colosso | 3 | 8 giorni | 1.282.000 cr |
| Hawk M-1 | Ferrum Atlas | mimetico d'assalto (HAWK M-1) | 3 | 6 giorni | 1.030.000 cr |
| Pike P-0 | Korvax Heavy Industries | assaltatore a zampe di rapace (PIKE P-0) | 4 | 7 giorni | 1.286.000 cr |
| Paladin D-1 | Meridian Dynamics | cavaliere corazzato (PALADIN D-1) | 3 | 5 giorni | 840.000 cr |
| Treader T-1 | Meridian Dynamics | piccolo ricognitore tozzo (TREADER T-1) | 2 | 4 giorni | 681.000 cr |
| Colosso Q-6 | Korvax Heavy Industries | ragno a quattro zampe ad arco (ARACHNE Q-6) | 4 | 10 giorni | 1.509.000 cr |
| Tempra T-1 | Aegis Dynamics | mech da linea con attacchi universali (TEMPRA T-1) | 3 | 5 giorni | 1.034.000 cr |
| Araldo A-6 | Aegis Dynamics | tiratore scudato: QUADRIGA e TRIDENTE sul dorso, mani libere | 4 | 9 giorni | 1.198.000 cr |
| Medusa M-8 | Meridian Dynamics | quadrupede d'assedio ravvicinato, quattro BOMBARDA | 4 | 11 giorni | 1.425.000 cr |
| Demolitore D-9 | Ferrum Atlas | sfondatore, tre BOMBARDA e una TRIDENTE | 4 | 12 giorni | 1.361.000 cr |
| Falcata F-7 | Orbital Foundries | cacciatore su zampe inverse, due BOMBARDA e due DIADE | 3 | 10 giorni | 1.237.000 cr |
| Scorpione S-4 | Korvax Heavy Industries | quadrupede da mischia, quattro GEMELLA | 3 | 10 giorni | 1.298.000 cr |
| Grifone G-8 | Meridian Dynamics | rapace d'assalto, quattro GEMELLA | 3 | 8 giorni | 1.104.000 cr |
| Cittadella KX-T | Korvax Heavy Industries | Titan d'assedio | 4 | 14 giorni | 2.859.000 cr |

Il prezzo è (valore della distinta + ore di produzione × 85 cr) × 1,35, arrotondato al migliaio. Non servono materiali né livelli d'accesso; il Titan chiede la licenza Titan e va solo nella baia Titan. Il mech arriva montato nella baia scelta; quello che c'era, se intero, torna smontato in magazzino.
