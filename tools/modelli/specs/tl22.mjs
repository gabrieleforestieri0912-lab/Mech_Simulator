// «mech_tl-22» (Downloads). Bipede mimetico accovacciato, gambe a tre segmenti (coscia in avanti, segmento lungo
// all'indietro fino al grande giunto a ingranaggio, stinco che scende in avanti alla caviglia), due cannoni lunghi
// sotto gli spallacci e due coppie di canne gemelle sul dorso. Il modello è in posa: busto girato di 5°, gambe in
// passo e un po' diverse fra loro. Si raddrizza il busto con rotY e si usa il lato +X specchiato (sym: 'mirror').
//
// Nel rig la gamba ha tre pezzi: la coscia è tutto il tratto anca → giunto a ingranaggio (che diventa il ginocchio,
// piegato all'indietro), lo stinco va dall'ingranaggio alla caviglia, il piede ha le dita davanti e gli speroni dietro.

const KNEE = [1.58, -1.14] // [y, z]: il giunto a ingranaggio dietro
const ANKLE = [0.36, -0.34] // il disco sopra il piede
// Retta che separa coscia e stinco: passa per il ginocchio, lungo la bisettrice fra i due segmenti.
const kneeSide = (c) => (c.cy - KNEE[0]) * 0.933 + (c.cz - KNEE[1]) * 0.36 // > 0: coscia
// Distanza oltre la caviglia lungo l'asse dello stinco (> 0: già nel piede).
const pastAnkle = (c) => (c.cy - ANKLE[0]) * -0.811 + (c.cz - ANKLE[1]) * 0.584
const leg = (t) => t.node !== 2 && t.comp.cy < 3.15 && Math.abs(t.comp.cx) > 0.45 && t.comp.max[1] < 3.4

export default {
  supportMargin: 0.35,
  id: 'tl22',
  src: 'C:/Users/Utente/Downloads/mech_tl-22.glb',
  rotY: 0.0873,
  height: 5,
  shiftX: -0.23,
  shiftZ: 0.56,
  sym: 'mirror',
  // Il modello ha i vertici sdoppiati su ogni spigolo vivo e cucitura UV (circa il doppio delle posizioni distinte):
  // il semplificatore si ferma lì, a circa 28.000 triangoli qualunque sia il budget. Con error oltre 0,03 le volate
  // dei cannoni si appuntiscono e compaiono triangoli neri sul busto.
  budget: 14000,
  error: 0.03,
  maxTexture: 1024,
  jpegQuality: 75,
  rules: [
    // Spallaccio e culla del cannone (gusci del busto fuori dalla spalla).
    { piece: 'arm', sideBy: 'comp', when: (t) => t.node === 1 && t.comp.cy > 3.15 && Math.abs(t.comp.cx) >= 1.0 },
    // I due cannoni lunghi ai lati e le due coppie di canne gemelle sul dorso (nodo gun_gun_0).
    { piece: 'gun', sideBy: 'comp', when: (t) => t.node === 2 && Math.abs(t.comp.cx) > 0.9 },
    { piece: 'pod', sideBy: 'comp', when: (t) => t.node === 2 && Math.abs(t.comp.cx) <= 0.9 },
    { piece: 'thigh', sideBy: 'comp', when: (t) => leg(t) && kneeSide(t.comp) > 0 },
    { piece: 'shin', sideBy: 'comp', when: (t) => leg(t) && kneeSide(t.comp) <= 0 },
    // Dischi e bulloni del giunto a ingranaggio: tutti con lo stinco.
    { piece: 'shin', sideBy: 'comp', when: (t) => leg(t) && t.comp.n < 2000 && Math.hypot(t.comp.cy - KNEE[0], t.comp.cz - KNEE[1]) < 0.2 },
    { piece: 'foot', sideBy: 'comp', when: (t) => leg(t) && (t.comp.cy < 0.44 || (pastAnkle(t.comp) > 0.2 && t.comp.cy < 0.7)) },
    // Bulloni e minuterie sotto 0,15 unità (50 cm): non si vedono e il semplificatore non li riduce (sono isole
    // chiuse). Un pezzo senza articolazione non entra nel .glb.
    { piece: 'scarto', when: (t) => Math.hypot(t.comp.max[0] - t.comp.min[0], t.comp.max[1] - t.comp.min[1], t.comp.max[2] - t.comp.min[2]) < 0.15 }
  ],
  leg: { hipX: 0.71, hip: [3.09, 0], knee: KNEE, ankle: ANKLE },
  shoulder: [1.05, 3.85, -0.24],
  gun: [1.22, 3.55, 0.16],
  pod: [0.44, 4.76, -0.34]
}
