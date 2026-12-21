// «mech_model_2» (Downloads): quadrupede arancione con due cannoni lunghi sul dorso e quattro gambe a X.
const FR = { hip: [0.85, 2.35, 0.35], knee: [1.95, 1.7, 1.15], ankle: [2.3, 0.36, 1.86] } // davanti-destra (+x, +z)
const leg = (sx, sz) => ({ hip: [FR.hip[0] * sx, FR.hip[1], FR.hip[2] * sz], knee: [FR.knee[0] * sx, FR.knee[1], FR.knee[2] * sz], ankle: [FR.ankle[0] * sx, FR.ankle[1], FR.ankle[2] * sz] })
const quadrant = (c) => (c.cz > 0 ? (c.cx < 0 ? 0 : 1) : c.cx < 0 ? 2 : 3)
export default {
  id: 'ragno2',
  src: 'C:/Users/Utente/Downloads/mech_model_2.glb',
  height: 4.6,
  shiftZ: 0.17,
  budget: 26000,
  rules: [
    { piece: 'thigh', leg: (t) => quadrant(t.comp), when: (t) => Math.abs(t.comp.cx) > 0.45 && Math.abs(t.comp.cx) < 2.0 && t.comp.cy < 2.95 && t.comp.n < 30000 },
    { piece: 'shin', leg: (t) => quadrant(t.comp), when: (t) => Math.abs(t.comp.cx) >= 1.8 && t.comp.cy > 0.3 && t.comp.n < 30000 },
    { piece: 'foot', leg: (t) => quadrant(t.comp), when: (t) => Math.abs(t.comp.cx) >= 1.8 && t.comp.max[1] < 0.5 },
    { piece: 'pod', sideBy: 'comp', when: (t) => t.comp.n < 30000 && t.comp.min[1] > 2.9 && Math.abs(t.comp.cx) < 0.95 }
  ],
  quad: { hipY: 2.35, legs: [leg(-1, 1), leg(1, 1), leg(-1, -1), leg(1, -1)] },
  shoulder: [1.1, 3.0, 0.6],
  gun: [1.1, 2.9, 0.9],
  pod: [0.35, 3.4, -0.1]
}
