// «military_mech» (Downloads). Bipede tozzo grigio-nero con strisce arancio: busto enorme a scudo, cosce a botte,
// stinchi squadrati e piedi a tre artigli. Asimmetrico: a destra (+X) braccio con mitragliatrice a tre canne,
// a sinistra (−X) un grosso serbatoio cilindrico con una lancia/cannone sottile. Nessun lanciatore dorsale.
// Le parti sono già separate per nodo (Body_xx = scafo, ATT_xx/Attachment_xx = gambe, braccia, armi).
const has = (t, ...names) => names.some((n) => t.nodeName.startsWith(n))

export default {
  supportMargin: 0.6,
  stand: 0.75,
  id: 'military',
  src: 'C:/Users/Utente/Downloads/military_mech.glb',
  drop: (name) => name.startsWith('Plane'), // il pavimento quadrato
  height: 5,
  shiftX: -0.3,
  // La gamba −X del modello è un passo indietro (stinco e piede 0,23 più indietro della +X): le articolazioni sono
  // alla media delle due gambe, così l'errore si divide a metà fra i lati.
  shiftZ: 0.975,
  budget: 26000,
  rules: [
    { piece: 'thigh', sideBy: 'comp', when: (t) => has(t, 'ATT_14', 'ATT_22') },
    { piece: 'shin', sideBy: 'comp', when: (t) => has(t, 'ATT_17', 'ATT_19') },
    { piece: 'foot', sideBy: 'comp', when: (t) => has(t, 'ATT_18', 'ATT_20', 'Attachment_12', 'Attachment_40') },
    { piece: 'arm', sideBy: 'comp', when: (t) => has(t, 'ATT_11', 'ATT_25') },
    // +X: le tre canne con i loro anelli, davanti al blocco del braccio
    { piece: 'gun', sideBy: 'comp', when: (t) => has(t, 'ATT_11') && t.comp.min[2] > 1.03 },
    // −X: la lancia che sporge dal serbatoio
    { piece: 'gun', sideBy: 'comp', when: (t) => has(t, 'ATT_25') && t.comp.max[2] > 1.95 }
  ],
  // anca nel mozzo sopra la coscia a botte, ginocchio sul disco ai lati dello stinco, caviglia sotto lo stinco
  leg: { hipX: 1.18, hip: [2.05, 0], knee: [0.96, 0.3], ankle: [0.42, 0.15] },
  shoulder: [1.55, 3.3, 0.05],
  gun: [2.14, 3.55, 1.15],
  // Il modello non ha lanciatori dorsali: l'arma sul dorso è quella disegnata in codice, su questo perno.
  pod: [0.6, 4.4, -0.45]
}
