# Licenze dei 12 modelli 3D dei mech: fonte, autore, uso commerciale

Ricerca del 22 dicembre 2026, in sola lettura: nessun file di modello scaricato, nessun codice toccato. I file originali non ci sono più
sul disco, quindi i modelli sono stati riconosciuti dal **nome del file** (Sketchfab chiama il file come il titolo del modello), dal
**numero di triangoli** (dai commenti in `tools/modelli/specs/`, dove registrano le misure dell'originale) e dall'**aspetto**
(miniatura pubblica della pagina confrontata con la descrizione del mech in `docs/dati-e-catalogo.md`).

Dati letti dall'API pubblica di Sketchfab (`api.sketchfab.com/v3/models/<uid>`): licenza, autore, `faceCount`, data di pubblicazione.
Le licenze indicate sono quelle che l'autore ha scelto **oggi** su quella pagina: se le cambia o la pagina viene rimossa, il diritto di
chi ha già scaricato sotto CC BY resta (le licenze Creative Commons non si revocano), ma conviene salvare una copia della pagina
(PDF o schermata con data) per ogni modello tenuto.

Legenda della colonna corrispondenza: **alta** = titolo uguale e triangoli entro l'1 % dall'originale; **media** = titolo e aspetto
coincidono ma non ho il numero di triangoli dell'originale, oppure esistono più caricamenti con lo stesso titolo; **bassa** = solo
somiglianza.

## Tabella

| id | file originale | pagina trovata | autore | licenza | corrispondenza | uso commerciale | azione consigliata |
| --- | --- | --- | --- | --- | --- | --- | --- |
| battle | `battle_mech.glb` | [Battle Mech](https://sketchfab.com/3d-models/battle-mech-6cc2ba0a1e2e4f298e1e45e6e5704b6f), 30.326 triangoli, 26 ago 2017 | Felipe Maciel ([mrchampu](https://sketchfab.com/mrchampu)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | media: titolo, busto massiccio su gambe corte ad artigli, cannone da una parte e mitragliatrice dall'altra, come in catalogo. Ci sono due copie quasi uguali: questa (l'originale, 2017) e una ricaricata nel 2022 da [Shreyash](https://sketchfab.com/3d-models/battle-mech-89ad58c8ba0b46d0b7dd6950159bcf63) con 29.342 triangoli, anch'essa CC BY. Non ho i triangoli dell'originale per scegliere | sì con attribuzione (ma vedi nota ChamferZone) | tenere + credito a Felipe Maciel; confermare quale delle due copie hai scaricato |
| tl22 | `mech_tl-22.glb` | [mech TL-22](https://sketchfab.com/3d-models/mech-tl-22-2694c68765aa4f67ab81a259ff39d654), 145.292 triangoli, 10 set 2015 | Comrade1280 ([profilo](https://sketchfab.com/comrade1280)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | alta: 145.292 contro ~145.000; la miniatura è il bipede mimetico accovacciato con i cannoni lunghi. Copia identica (145.291) ricaricata nel 2024 da TECHGUY, anch'essa CC BY: l'autore vero è Comrade1280 | sì con attribuzione | tenere + credito a Comrade1280 |
| riot | `riot_mech_model.glb` | [Riot Mech Model](https://sketchfab.com/3d-models/riot-mech-model-7b8738c8b0ed4561814856503a4642fb), 83.420 triangoli, 7 gen 2022 | SchrisArt ([profilo](https://sketchfab.com/SchrisArt)) | [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/) | alta: 83.420 contro ~83.000; la descrizione dice «Riot Mech» con due atlanti 4K e rig | **no** (NonCommercial) | **sostituire**, oppure chiedere un permesso scritto all'autore |
| arctic | `arctic_bull_warrior_mech_robot_ready_for_gamedev.glb` | [Arctic Bull Warrior Mech Robot ready for gamedev](https://sketchfab.com/3d-models/arctic-bull-warrior-mech-robot-ready-for-gamedev-deeacd78115347eab10165c8a3f908e2), 89.796 triangoli, 17 nov 2022 | Jekaterina Kotelnikova ([profilo](https://sketchfab.com/jekaterinakotelnikova)) | [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/) | alta: titolo identico e 89.796 contro ~90.000; descrizione con tre atlanti (braccia, gambe, busto) | **no** (NonCommercial) | **sostituire**, oppure chiedere un permesso scritto all'autrice |
| x10 | `heavy_combat_mech_robot_x-10_3d_model.glb` | [Heavy Combat Mech Robot X-10 3D model](https://sketchfab.com/3d-models/heavy-combat-mech-robot-x-10-3d-model-b977b3c8d32f4814bf42aa6396c34465), 939.197 triangoli, 17 gen 2026 | sidhm2025 ([profilo](https://sketchfab.com/sidhm2025)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | alta: 939.197 contro ~939.000; descrizione con cannone balistico e scudo anti-sommossa | sì con attribuzione sulla carta, ma **diritti d'autore dubbi** (vedi sotto: generato con Tripo AI) | chiedere all'autore se è generato dall'IA e con quale piano; altrimenti sostituire |
| military | `military_mech.glb` | [military Mech](https://sketchfab.com/3d-models/military-mech-49c464a639d34c97b20032a5018c6a04), 27.536 triangoli, 30 lug 2019 | Doaa Sheha ([profilo](https://sketchfab.com/DoaaSheha)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | alta: 27.536 contro ~27.500; miniatura grigio-nera con strisce arancioni, serbatoio a sinistra e mitragliatrice a tre canne a destra. Copia identica (27.536) ricaricata nel 2025 da Chenchanchong, CC BY: l'autrice è Doaa Sheha. La descrizione dice che è un esercizio seguendo un tutorial di ChamferZone (Tim Bergholz) | sì con attribuzione (ma vedi nota ChamferZone) | tenere + credito a Doaa Sheha |
| ragno2 | `mech_model_2.glb` | [mech model 2](https://sketchfab.com/3d-models/mech-model-2-6263bd8cd2bc4ec29b829ef649d67251), 326.476 triangoli, 15 dic 2025 | leoxx300 ([profilo](https://sketchfab.com/leoxx300)), **che non sembra l'autore vero** | CC BY 4.0 dichiarata | media per la pagina (titolo uguale, quadrupede arancione con due cannoni sul dorso: aspetto identico a ARACHNE Q-4), **bassa per l'autore**: leoxx300 ricarica anche armi di Warhammer 40k, il droide B1 di Star Wars, un revolver Mateba | rischio di proprietà intellettuale altrui / non verificabile | sostituire, o trovare l'autore del ragno originale; non fidarsi del «CC BY» di leoxx300 |
| camo | `mech_model.glb` | [Mech model](https://sketchfab.com/3d-models/mech-model-cc62c242c4e447ee8c9e0bad6a12ecba), 26.650 triangoli, 26 ago 2018 | Dmitriy Korotkov ([ArtDmitriyK](https://sketchfab.com/ArtDmitriyK)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | media: il titolo «Mech model» è generico e ci sono altri caricamenti con lo stesso titolo (tre solo di leoxx300). Questo è l'unico che coincide con la descrizione in `specs/camo.mjs` (bipede mimetico verde-bruno, cannoni gemelli ai fianchi, asta con antenna in cima); non ho i triangoli dell'originale | sì con attribuzione | tenere + credito a Dmitriy Korotkov, dopo che il proprietario ha confrontato la miniatura con il mech in app |
| pvo | `mech_pvo.glb` | [Mech_PVO](https://sketchfab.com/3d-models/mech-pvo-bc6e3a4e825242529fb659549dfd3eca), 126.122 triangoli, 23 mar 2022 | Radika-ma ([profilo](https://sketchfab.com/Radika-ma)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | alta: 126.122 contro 126.000; miniatura verde-oliva con canne lunghe e lanciarazzi, come in catalogo. Il profilo ha solo due modelli: non posso escludere che sia una ricarica di un lavoro altrui | sì con attribuzione | tenere + credito a Radika-ma |
| dva | `dva_mech.glb` | [DVA Mech](https://sketchfab.com/3d-models/dva-mech-b357a6b932af4949a4cd979754a14136), 1.273.542 triangoli, 24 lug 2019 | Andr ([AndrFF](https://sketchfab.com/AndrFF)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) | alta: 1.273.542 contro 1.270.000; miniatura con il parabrezza verde, le alette e le gondole di D.Va. La pagina non nomina il personaggio né Blizzard | **rischio di proprietà intellettuale altrui** (Blizzard) | **sostituire** |
| treader | `jake_parker_concept_mech_model.glb` | [Jake Parker Concept Mech Model](https://sketchfab.com/3d-models/jake-parker-concept-mech-model-3262f8de71bb43fcb68948106195a900), 28.344 triangoli, 13 gen 2020 | fzs111 ([profilo](https://sketchfab.com/fzs111)); la descrizione dice che il concept è di Jake Parker ([mrjakeparker.com](https://www.mrjakeparker.com)) | [CC BY-NC-SA 4.0](http://creativecommons.org/licenses/by-nc-sa/4.0/) | alta: titolo identico; miniatura sabbia con parti nere, testa squadrata, luce rossa, cannone a tamburo e mitragliatrice a tre canne, gambe con cingoli | **no** (NonCommercial) e, in più, concept di un altro artista | **sostituire** |
| ragno3 | `zbrush_4r4_how_to_draw_mech_using_insert_mesh.1.glb` | [ZBrush 4R4 how to draw mech using insert mesh.1](https://sketchfab.com/3d-models/zbrush-4r4-how-to-draw-mech-using-insert-mesh1-53792f69e2c846a2b0f515548d17da41), 532.304 triangoli, 14 feb 2017 | Moon dong hwa ([profilo](https://sketchfab.com/moondonghwa)) | [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/) (la stessa licenza della versione `.4`) | alta: 532.304 contro ~532.000; quadrupede senza texture | sì con attribuzione | tenere + credito; aggiungere a `CREDITS.md` con il formato degli altri |

## I modelli già citati in `CREDITS.md`

Controllati uno per uno sull'API (18 pagine, dalle fonti elencate nel file): **tutti sono CC BY 4.0**, nessuno è NC o ND. Quindi niente
di già credito blocca la vendita. Due note minori: (1) alcuni autori hanno cambiato nome profilo da quando è stato scritto il file
(Panzer IV: oggi `jonathanto99` invece di `Toshueyi`; Truck: oggi `roy.3dartist` invece di `roy.gearloft.in`; Chinook: oggi
`MirzaArrafiERV_45` invece di `nazidefenseforceofficial`), quindi conviene riverificare che i link funzionino; (2) il Chinook, l'F-14, il
Panzer IV sono mezzi reali (marchi e design di Boeing, Grumman e così via): non è un rischio di licenza del modello, ma resta il
rischio generico di marchio che qualunque simulatore con mezzi reali si porta dietro.

## Voci a rischio, una per una

### riot, arctic e treader: licenza NonCommercial, da sostituire

- **riot** (SchrisArt): [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/). Testo ufficiale della licenza: «NonCommercial
  means not primarily intended for or directed towards commercial advantage or monetary compensation» ([testo
  completo](https://creativecommons.org/licenses/by-nc/4.0/legalcode)). Un simulatore venduto è commerciale.
- **arctic** (Jekaterina Kotelnikova): stessa licenza [CC BY-NC 4.0](http://creativecommons.org/licenses/by-nc/4.0/).
- **treader** (fzs111): [CC BY-NC-SA 4.0](http://creativecommons.org/licenses/by-nc-sa/4.0/). Oltre al divieto commerciale c'è
  «ShareAlike»: le opere derivate vanno distribuite con la stessa licenza, quindi anche se l'autore permettesse la vendita il mech
  tagliato nel rig finirebbe sotto CC BY-NC-SA. Il concept è inoltre di Jake Parker, che nella pagina è indicato solo come
  concept artist: nessun permesso suo.

Chiedere il permesso: vale solo per riot e arctic (autori singoli e raggiungibili dal profilo Sketchfab); serve un testo scritto che
dica «uso commerciale in un simulatore venduto a pagamento, modifiche consentite». Senza risposta, sostituire. Per treader il permesso
dovrebbe venire sia da fzs111 sia da Jake Parker: più semplice sostituire.

### dva: proprietà di Blizzard, anche se la pagina è CC BY

La pagina è [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/), ma l'autore può concedere solo i diritti che ha: il mech è la
MEKA di D.Va di Overwatch, personaggio e design di Blizzard Entertainment. La CC BY non dà niente di Blizzard. Anche se nel
simulatore si chiama PALADIN D-1 e tace il nome, il design (parabrezza verde, alette, gondole, cannoni a tre canne) resta
riconoscibile. Non ho trovato nessun permesso di Blizzard. Va sostituito.

### x10: generato da un'IA (Tripo), licenza e diritti poco chiari

- Il nome del materiale `tripo_mat_20eb5adf` e la geometria in 13 blocchi da 65.535 vertici (annotata in `specs/x10.mjs`) indicano
  che il modello viene da Tripo AI. **La pagina Sketchfab non lo dice** (descrizione promozionale, nessun tag IA, descrizione che
  parla di acquisto «before purchase» anche se il download è CC BY).
- Il profilo sidhm2025 è recente (gennaio 2026) e il modello è pubblicato come CC BY: ma chi pubblica un'uscita di un generatore può
  concedere solo quello che i termini del generatore gli lasciano. I testi di Tripo che ho trovato sono in contraddizione tra loro: il
  blog dice che il piano gratuito dà modelli «CC BY 4.0, uso commerciale con attribuzione», la pagina d'aiuto sull'uso commerciale
  dice che Tripo conserva i diritti sull'uscita degli utenti gratuiti, la tabella dei prezzi parla di proprietà di Tripo. Le pagine
  ufficiali (`tripo3d.ai/terms`, `tripo3d.ai/help/...`) rifiutano il fetch automatico (403) e non ho potuto leggere i Termini veri.
  In più, un'uscita interamente generata può non avere nessun diritto d'autore in molte giurisdizioni (Stati Uniti compresi), quindi
  nemmeno l'autore avrebbe qualcosa da concedere.
- Conclusione: non verificabile. Rischio medio. Passo consigliato: scrivere a sidhm2025 chiedendo con quale piano Tripo è stato
  generato e il permesso di usarlo in un prodotto venduto; in mancanza, sostituire.

### ragno2: caricato da chi ricarica lavori altrui

leoxx300 ha nel profilo armi di Warhammer 40k (lasgun, flamer, shotgun), un droide B1 di Star Wars e un revolver Mateba, con licenza
CC BY dichiarata: non sono suoi. Il mech «mech model 2» (326.476 triangoli, CC BY) ha l'aspetto di un lavoro vero e il titolo coincide
con `mech_model_2.glb`, ma non sono riuscito a trovare l'autore originale (ricerche su Sketchfab per titolo, per tipo «quadruped
mech» e «spider mech», sul web, senza risultato). C'è un secondo «mech model 2» dello stesso profilo (23.826 triangoli, licenza
Sketchfab «Free Standard», tag «noai»), ma è un bipede blu con l'aquila imperiale di Warhammer 40k: non è questo. Un «CC BY» messo da
chi non è l'autore non protegge. Va sostituito, o va trovato l'autore con una ricerca per immagine della miniatura.

### battle e military: tutorial ChamferZone

Entrambi i modelli sono esercizi svolti seguendo il corso di mech di ChamferZone (Tim Bergholz): la pagina di battle dice «Made in
ChamferZone's mech modeling tutorial», quella di military «Skill up with Tim Bergholz - ChamferZone tutorials»; i due mech hanno anche lo
stesso corpo massiccio e la stessa sigla «331». Gli studenti li hanno pubblicati in CC BY, e non ho trovato condizioni di ChamferZone che
vietino di usare le opere degli studenti. Non ho potuto leggere i termini del corso, quindi il rischio è basso ma non nullo: se si
vuole la certezza si chiede a ChamferZone.

### pvo e camo: autore plausibile, non certo

Sono il caso opposto di ragno2: i titoli e le miniature coincidono e le licenze sono CC BY, ma sono profili piccoli o titoli generici.
Per camo, in particolare, il nome «Mech model» compare su vari modelli di altri autori (tre di leoxx300 con aspetti diversi); ho scelto quello di Dmitriy Korotkov perché
è l'unico con le caratteristiche descritte nello spec (mimetico, cannoni gemelli, antenna). Basta che il proprietario confronti la
miniatura con il mech in app per confermare.

## Riepilogo

**Si possono vendere così come sono (con attribuzione in `CREDITS.md`):**
- tl22 (Comrade1280), military (Doaa Sheha), pvo (Radika-ma), ragno3 (Moon dong hwa), battle (Felipe Maciel), camo (Dmitriy Korotkov).
  Per battle, military e camo sono corrispondenze meno certe (media) o con la nota ChamferZone; per pvo resta il dubbio sul profilo
  piccolo.

**Da sostituire (o da sbloccare con un permesso scritto):**
- riot (CC BY-NC), arctic (CC BY-NC), treader (CC BY-NC-SA più concept di Jake Parker), dva (proprietà di Blizzard), ragno2 (autore
  originale ignoto, caricato da chi ricarica lavori altrui).

**Da far confermare al proprietario:**
- x10: se l'autore conferma di averlo fatto con un piano Tripo a pagamento (o con permesso scritto) si può tenere con attribuzione,
  altrimenti sostituire.
- battle: quale delle due copie (Felipe Maciel o Shreyash) è quella scaricata. Si accredita Felipe in ogni caso.
- camo: la miniatura di Dmitriy Korotkov corrisponde al HAWK M-1?

**Dopo la decisione:** aggiornare `CREDITS.md` e `THIRD-PARTY-NOTICES.txt` (rimuovere i «da verificare», aggiungere ragno3 e gli altri
nel formato degli altri modelli: titolo, autore, profilo, licenza, fonte, modifiche) e, per ogni modello sostituito, togliere il suo
glb e i pezzi del catalogo che lo usano.
