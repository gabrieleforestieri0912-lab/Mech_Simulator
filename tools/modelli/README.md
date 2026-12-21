# Taglio dei modelli 3D

Il rig del mech vuole **pezzi rigidi con l'origine nella propria articolazione**: scafo, coscia, stinco e piede
per ogni gamba, spalla, arma da braccio e lanciatore dorsale (vedi `src/data/skins.ts`). Questo strumento li ricava
da un modello 3D intero, con regole scritte a mano per ogni modello, e scrive il `.glb` e le misure per il rig.

```powershell
cd tools/modelli
npm install                                   # una volta
node cut.mjs specs/<id>.mjs prep              # misure e viste colorate del modello normalizzato
node cut.mjs specs/<id>.mjs cut               # applica le regole: out/<id>/<id>.glb, report.json, viste
node cut.mjs specs/<id>.mjs cut install       # come sopra, e li copia in src/assets/models e src/data/skinRigs.json
```

Le specifiche dei modelli tolti per motivi di licenza (`riot`, `arctic`, `x10`, `ragno2`, `dva`, `treader`) sono state
cancellate insieme ai loro `.glb` (vedi `docs/superpowers/audit/2026-12-22-licenze-modelli.md`): in `specs/` restano solo quelle
dei modelli tenuti, che si possono rifare se si riscarica l'originale. Una spec nuova va scritta solo per un modello di cui si
conosce la licenza (CC BY o acquistata) e che si aggiunge subito a `src/assets/models/CREDITS.md` e a `src/data/credits.ts`.

Tutto esce in `out/<id>/` (non versionata). Le viste sono PNG a quattro riquadri: davanti, fianco, sopra, tre quarti.

## Cosa fa

1. **Orienta e porta a misura.** Il modello deve guardare verso **+Z**, con **+X a destra** guardandolo da davanti e **+Y in
   alto**. `rotY` lo gira: ruotando di θ il punto (1,0,0) va in (cos θ, 0, −sin θ), quindi un modello che guarda +X
   ha `rotY: -Math.PI / 2`. I piedi vanno a terra (y = 0) e il modello è alto `height` unità di progetto
   (1 unità = 3,3 m; un mech medio è alto 5). `shiftX` e `shiftZ` (in unità di progetto) mettono il centro dello scafo a
   x = 0 e le anche a z = 0: **le anche stanno sempre a z = 0** e le gambe sono simmetriche rispetto a x = 0.
2. **Divide in componenti** (gruppi di triangoli collegati) e assegna ogni triangolo a un pezzo con le `rules`.
3. **Mette ogni pezzo nel suo sistema di riferimento**: cosce e stinchi sono raddrizzati lungo −Y, con l'origine
   nell'anca e nel ginocchio; il piede ha l'origine alla caviglia; spalla, arma e lanciatore l'hanno nel loro perno.
4. **Semplifica** (`budget` triangoli in tutto), riduce le texture a `maxTexture` px in JPEG e scrive il `.glb`.
5. **Ricompone** i pezzi nella posa del modello (`final_*.png`, con le texture): deve somigliare all'originale.

## I pezzi

| Pezzo | Che cos'è | Origine |
| --- | --- | --- |
| `hull` | tutto ciò che non è assegnato altrove: busto, cabina, bacino, antenne | l'origine del modello |
| `thigh`, `shin`, `foot` | coscia, stinco, piede (con dita e artigli) di ciascuna gamba | anca, ginocchio, caviglia |
| `arm` | spalla e braccio rigidi, senza l'arma | la spalla (`shoulder`) |
| `gun` | l'arma del braccio, che punta da sola | il suo perno (`gun`): dove si attacca |
| `pod` | il lanciatore o cannone dorsale, che punta da solo | il suo perno (`pod`) |

I pezzi con lato (`thigh`, `shin`, `foot`, `arm`, `gun`, `pod`) ricevono da soli il suffisso `-p` (lato +X) o `-n`
(lato −X) dal segno della x. `gun` e `pod` sono facoltativi: se il modello non ha un'arma staccabile non si scrive la
regola, e nel simulatore l'arma montata sarà quella disegnata in codice, sul perno indicato. `sym: 'mirror'` ricava il
lato −X dallo specchio del +X, utile se il modello ha un lato solo scolpito bene.

## La spec

```js
export default {
  id: 'battle',                       // nome del .glb e della skin
  src: 'C:/Users/Utente/Downloads/battle_mech.glb',
  rotY: 0,                            // vedi sopra
  drop: (name, index) => false,       // true = nodo da scartare (pavimenti, basi)
  height: 5, shiftX: -0.3, shiftZ: 0.47,
  budget: 24000, maxTexture: 1024,
  stand: 0.9,                         // le gambe in piedi sono distese al 90%: il ginocchio resta piegato
  rules: [ { piece: 'thigh', sideBy: 'comp', when: (t) => ... } ],
  leg: { hipX: 1.18, hip: [y, z], knee: [y, z], ankle: [y, z] },   // lato +X, unità di progetto
  shoulder: [x, y, z], gun: [x, y, z], pod: [x, y, z]              // lato +X, assoluti
}
```

`rules` si applicano in ordine, **l'ultima che vale vince**. Il predicato riceve `t`: `x y z` (centro del triangolo), `ax`
(|x|), `node`, `nodeName`, `mat`, e `comp` (il componente: `n` triangoli, `min`/`max`, `cx cy cz`, `nodes`). Con
`sideBy: 'comp'` il lato è quello del centro del componente, altrimenti del triangolo. Se il modello è un unico
pezzo fuso (gambe e busto saldati) si lavora per triangolo, tagliando con piani a quote che passano per le articolazioni
(`t.y < …`) e limitando con `t.ax` per non portarsi via il bacino.

Le articolazioni sono in coordinate normalizzate, lato +X (`prep` e `cut` disegnano un segnalino per ognuna, e il
suo specchio): **anca** = centro del giunto in cima alla coscia, **ginocchio** = centro del giunto, **caviglia** =
centro del giunto sopra il piede; `[y, z]`. Con `z` relativo alle anche (a 0). La distanza anca → caviglia deve essere
**minore di coscia + stinco** (`legPlane.margin` > 0.02 nel rapporto): altrimenti il ginocchio non ha da piegarsi.

## Il rapporto

`report.json` contiene `skin` (va in `src/data/skinRigs.json`) e `suggested` (da riportare nel catalogo dei pezzi:
`hipHeight`, `supportWidth`, `supportDepth`, `silhouetteTorso`). `legPlane` dice quanto è piegata la gamba del modello.
