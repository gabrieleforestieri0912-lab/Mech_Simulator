// «mech_model» (Downloads). Bipede alto mimetico verde-bruno, simmetrico: gambe a colonna quasi diritte (coscia con
// piastra esagonale, stinco con ginocchiera in avanti e piastra del polpaccio dietro), busto squadrato con la cabina a
// vetro blu davanti, due coppie di cassoni grigi: i due esterni ai fianchi del busto portano ciascuno un cannone a
// canne gemelle lunghe in avanti (braccio + arma), i due interni stanno sul dorso con una bocca tonda davanti (pod).
// In cima un'asta con antenna. Il davanti è già +Z: niente rotazione.
//
// Le coordinate qui sotto sono quelle normalizzate dopo shiftZ (anche a z = 0); `raw` riporta la z del modello.

const S = 0.77 // shiftZ: l'asse delle anche nel modello sta a z = -0,77
const raw = (z) => z - S
/** Distanza dall'asse x = 0 del bordo interno ed esterno di un componente (le due metà sono specchiate). */
const inner = (c) => (c.cx >= 0 ? c.min[0] : -c.max[0])
const outer = (c) => (c.cx >= 0 ? c.max[0] : -c.min[0])
// Gamba: tutto fra 0,28 e 1,25 dall'asse sotto il bacino, tranne i perni dell'anca (restano al bacino) e i
// dettagli del retro del bacino.
const leg = (c) => inner(c) > 0.28 && outer(c) < 1.25 && c.cy < 2.9 && !(c.cy > 2.6 && inner(c) < 0.5)
// Cassone esterno (braccio) e cannone gemello davanti a lui.
const side = (c) => Math.abs(c.cx) >= 1.0 && c.cy > 3.3
const cannon = (c) => side(c) && Math.abs(c.cx) < 1.42 && raw(c.cz) > -0.2
// Cassone interno sul dorso, con le sue lamelle.
const dorsal = (c) => c.cy > 3.3 && inner(c) > 0.2 && Math.abs(c.cx) > 0.25 && Math.abs(c.cx) < 0.62

export default {
  supportMargin: 0.35,
  id: 'camo',
  src: 'C:/Users/Utente/Downloads/mech_model.glb',
  rotY: 0,
  height: 5,
  shiftX: 0,
  shiftZ: S,
  stand: 0.88,
  budget: 24000,
  maxTexture: 1024,
  rules: [
    { piece: 'arm', sideBy: 'comp', when: (t) => side(t.comp) },
    { piece: 'gun', sideBy: 'comp', when: (t) => cannon(t.comp) },
    { piece: 'pod', sideBy: 'comp', when: (t) => dorsal(t.comp) },
    { piece: 'shin', sideBy: 'comp', when: (t) => leg(t.comp) },
    { piece: 'thigh', sideBy: 'comp', when: (t) => leg(t.comp) && t.comp.cy > 1.82 },
    { piece: 'foot', sideBy: 'comp', when: (t) => leg(t.comp) && t.comp.cy < 0.65 }
  ],
  // Anca: centro del perno cilindrico fra bacino e coscia. Ginocchio: mozzo fra coscia e stinco (sul bordo davanti:
  // la gamba del modello è quasi diritta). Caviglia: l'asse sopra il piede.
  leg: { hipX: 0.75, hip: [2.575, 0], knee: [1.7, 0.29], ankle: [0.49, 0.17] },
  shoulder: [1.1, 3.9, -0.03],
  gun: [1.28, 3.8, 0.57],
  pod: [0.43, 4.0, 0.07]
}
