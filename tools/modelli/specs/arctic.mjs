// «arctic_bull_warrior_mech» (Downloads). Bipede pesante: coscia a S con l'anca dietro e in alto, ginocchio all'indietro;
// su ciascun fianco una mitragliatrice rotante con tamburo, su una culla attaccata al disco della spalla; sopra ciascuna
// spalla un cassone missilistico. Simmetrico.
const SZ = 0.99 // le anche (il tamburo dietro la cima della coscia) stanno a z = -0,99 nel modello centrato
const ax = (t) => Math.abs(t.comp.cx)
const cz = (t) => t.comp.cz - SZ // z nel modello centrato, prima dello spostamento
export default {
  supportMargin: 0.35,
  stand: 0.74,
  id: 'arctic',
  src: 'C:/Users/Utente/Downloads/arctic_bull_warrior_mech_robot_ready_for_gamedev.glb',
  height: 5,
  shiftX: 0,
  shiftZ: SZ,
  budget: 16000,
  error: 0.1,
  maxTexture: 1024,
  jpegQuality: 78,
  rules: [
    // gamba: prima tutta coscia, poi stinco e piede la sovrascrivono
    { piece: 'thigh', sideBy: 'comp', when: (t) => ax(t) > 0.55 && ax(t) < 1.55 && t.comp.cy < 2.97 && t.comp.max[1] < 3.12 },
    { piece: 'shin', sideBy: 'comp', when: (t) => ax(t) > 0.55 && ax(t) < 1.55 && t.comp.max[1] < 3.12 && (t.comp.cy < 1.27 || (cz(t) < -1.0 && t.comp.cy < 1.7)) },
    { piece: 'foot', sideBy: 'comp', when: (t) => ax(t) > 0.15 && t.comp.cy < 0.4 },
    // spalla: disco, culla dell'arma e casse posteriori
    { piece: 'arm', sideBy: 'comp', when: (t) => ax(t) > 0.95 && ax(t) < 1.7 && t.comp.cy > 2.98 && t.comp.cy < 4.12 && t.comp.max[1] < 4.32 },
    // arma: mitragliatrice rotante, tamburo, nastri, canna rossa davanti alla culla
    { piece: 'gun', sideBy: 'comp', when: (t) => ax(t) > 1.54 && t.comp.cy > 2.3 && t.comp.cy < 3.8 },
    { piece: 'gun', sideBy: 'comp', when: (t) => ax(t) > 1.3 && ax(t) < 1.55 && cz(t) > 0.75 && t.comp.cy > 3.1 && t.comp.cy < 3.6 },
    // cassone missilistico sopra la spalla
    { piece: 'pod', sideBy: 'comp', when: (t) => ax(t) > 0.9 && ax(t) < 1.6 && t.comp.min[1] > 4.1 }
  ],
  leg: { hipX: 0.96, hip: [2.63, 0], knee: [1.275, 0.075], ankle: [0.5, 0.64] },
  shoulder: [1.07, 3.89, 0.76],
  gun: [1.65, 3.3, 0.74],
  pod: [1.22, 4.13, 0.69]
}
