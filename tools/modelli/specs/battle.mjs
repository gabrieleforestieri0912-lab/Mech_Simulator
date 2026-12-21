// «battle_mech» (Downloads). Squat, largo: busto enorme su gambe corte; braccio destro con mitragliatrice, sinistro con cannone lungo.
export default {
  stand: 0.66,
  id: 'battle',
  src: 'C:/Users/Utente/Downloads/battle_mech.glb',
  height: 5,
  shiftX: -0.3,
  shiftZ: 0.47,
  budget: 24000,
  rules: [
    { piece: 'arm', sideBy: 'comp', when: (t) => Math.abs(t.comp.cx) > 1.5 && t.comp.cy > 2.2 },
    { piece: 'gun', sideBy: 'comp', when: (t) => Math.abs(t.comp.cx) > 1.7 && t.comp.cy > 2.5 && t.comp.cy < 3.9 && t.comp.min[2] > 0.1 },
    { piece: 'thigh', sideBy: 'comp', when: (t) => t.comp.n > 300 && Math.abs(t.comp.cx) > 0.9 && t.comp.cy > 1.3 && t.comp.cy < 2.2 },
    { piece: 'shin', sideBy: 'comp', when: (t) => Math.abs(t.comp.cx) > 0.9 && t.comp.cy > 0.2 && t.comp.cy < 1.45 },
    { piece: 'foot', sideBy: 'comp', when: (t) => Math.abs(t.comp.cx) > 0.5 && t.comp.max[1] < 0.5 }
  ],
  leg: { hipX: 1.18, hip: [1.95, 0], knee: [1.2, 0], ankle: [0.42, 0] },
  shoulder: [2.0, 3.1, -0.6],
  gun: [2.13, 3.2, 0.5],
  // Il modello non ha lanciatori dorsali: le armi sulle spalle sono quelle disegnate in codice, su questo perno.
  pod: [1.0, 4.55, -0.5]
}
