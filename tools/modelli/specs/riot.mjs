// «riot_mech_model» (Downloads). Bipede snello color sabbia, in posa di camminata col busto piegato all'indietro:
// `pose` raddrizza il busto sulla cerniera della vita e porta in avanti le due coppie di cannoni.
const up = (t) => t.nodeName.includes('BodyUp')
const down = (t) => t.nodeName.includes('BodyDown')
const waist = (t) => t.ax < 0.5 && t.y < 3.1 && t.z < 0 && t.z > -0.75
const HUB = [3.41, -0.12] // asse attorno a cui sono girati i due gruppi di cannoni nella posa del modello
const legOf = (t) => down(t) && (t.ax > 0.45 || (t.ax > 0.3 && t.y < 2.15) || t.y < 1.9)
export default {
  supportMargin: 0.35,
  stand: 0.82,
  id: 'riot',
  src: 'C:/Users/Utente/Downloads/riot_mech_model.glb',
  rotY: -0.4,
  height: 5,
  shiftX: 0,
  shiftZ: -0.11,
  pose: [
    { when: (t) => up(t) && !waist(t), pivot: [3.22, -0.36], rotX: 0.785 },
    { when: (t) => up(t) && t.x > 1.06, pivot: HUB, rotX: -Math.PI / 2 },
    { when: (t) => up(t) && t.x < -1.06, pivot: HUB, rotX: -0.284 }
  ],
  // La gamba −X è in un altro passo: si butta e si rifà specchiando la +X. Le braccia restano le loro.
  sym: 'mirror',
  mirrorOnly: ['thigh', 'shin', 'foot'],
  budget: 24000,
  rules: [
    { piece: 'pod', when: (t) => up(t) && t.ax > 0.38 && t.y > 4.0 },
    { piece: 'arm', when: (t) => up(t) && !waist(t) && t.y <= 4.0 && ((t.ax > 0.36 && t.ax <= 0.5 && t.y > 3.42) || (t.ax > 0.5 && t.ax <= 1.06)) },
    { piece: 'gun', when: (t) => up(t) && t.ax > 1.06 },
    // bossoli in volo nel modello originale
    { piece: 'drop', when: (t) => up(t) && t.ax <= 1.06 && t.y < 2.75 },
    { piece: 'shin', when: (t) => legOf(t) },
    { piece: 'thigh', when: (t) => legOf(t) && t.x > 0 && (t.y > 1.8 || (t.z > 0.72 && t.y > 1.5)) },
    { piece: 'foot', when: (t) => legOf(t) && t.x > 0 && t.y < 0.5 }
  ],
  leg: { hipX: 0.75, hip: [2.59, 0], knee: [1.7, 0.76], ankle: [0.46, 0.35] },
  shoulder: [0.42, 3.7, -0.1],
  gun: [1.1, 3.32, -0.12],
  pod: [0.645, 4.24, -0.25]
}
