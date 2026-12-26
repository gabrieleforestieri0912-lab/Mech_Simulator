import './localStorage'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { offerPrice, productionCost } from '@/data/mechCatalog'
import { ALL_PARTS, getPart, partsFor } from '@/data/partsCatalog'
import { BASI_ARMA, BASI_MECH, findOffer, loadoutDiSerie, ownOffers, progettoValido, registraProgetto, senzaProgettiPersi, togliProgetto } from '@/data/progetti'
import { ALTEZZA_MECH, dividi, formatoDi, leggiFile3d, preparaArma, preparaMech, rimonta, zuppeDi, type Zuppa } from '@/lib/modello3d'
import { computeBuildLevel } from '@/lib/stats'
import { WAIST_HEIGHT, computeMechRig } from '@/sim/rig'
import { DA_CAD, TAGLIO, progettoDiProva, robotDiScatole } from './robotDiProva'

/* Progetti 3D importati: lettura, taglio nei pezzi del rig, catalogo. La marcia di un importato sta in marcia.test.ts. */

const area = (zuppe: Zuppa[]): number => {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let somma = 0
  for (const { dati } of zuppe) for (let i = 0; i < dati.length; i += 33) somma += new THREE.Triangle(a.fromArray(dati, i), b.fromArray(dati, i + 11), c.fromArray(dati, i + 22)).getArea()
  return somma
}
const vicino = (a: number, b: number, scarto = 1e-3) => assert.ok(Math.abs(a - b) < scarto, `${a} invece di ${b}`)

async function main(): Promise<void> {
  {
    const intero = zuppeDi(robotDiScatole(), DA_CAD)
    const [sotto, sopra] = dividi(intero, 1, 4321)
    vicino((area(sotto) + area(sopra)) / area(intero), 1, 1e-5)
    for (const [parte, segno] of [[sotto, 1], [sopra, -1]] as const) for (const { dati } of parte) for (let i = 1; i < dati.length; i += 11) assert.ok((dati[i] - 4321) * segno <= 0.01, 'un vertice sta dalla parte sbagliata del taglio')
  }
  console.log('ok  taglio: nessuna superficie persa e ogni pezzo dalla sua parte')

  {
    const { pezzi, misure } = preparaMech(robotDiScatole(), DA_CAD, TAGLIO, WAIST_HEIGHT)
    assert.deepEqual(Object.keys(pezzi).sort(), ['foot-n', 'foot-p', 'hull', 'shin-n', 'shin-p', 'thigh-n', 'thigh-p'])
    const tutto = rimonta(pezzi, misure)
    tutto.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(tutto, true)
    const misura = box.getSize(new THREE.Vector3())
    vicino(box.min.y, 0)
    vicino(misura.y, ALTEZZA_MECH)
    // Le braccia stanno più in basso delle anche ma restano allo scafo: la larghezza è quella intera, 6100 su 10000.
    vicino(misura.x, 0.61 * ALTEZZA_MECH)
    vicino(misura.z, 0.34 * ALTEZZA_MECH)
    vicino(misure.torso[0], 0.61 * ALTEZZA_MECH)
    // Con la rotazione giusta la punta dei piedi sta davanti (+Z).
    assert.ok(misure.rig.legs.toeZ > -misure.rig.legs.heelZ, `punta ${misure.rig.legs.toeZ}, tallone ${misure.rig.legs.heelZ}`)
    const zoppo = new THREE.Group()
    zoppo.add(new THREE.Mesh(new THREE.BoxGeometry(4, 2, 2).translate(0, 3, 0)), new THREE.Mesh(new THREE.BoxGeometry(0.5, 2, 1).translate(1, 1, 0)))
    assert.throws(() => preparaMech(zoppo, { alto: 'y', giro: 0 }, TAGLIO, WAIST_HEIGHT), /Non trovo due gambe/)
    assert.deepEqual(Object.keys(preparaMech(robotDiScatole(), DA_CAD, { ...TAGLIO, cammina: false }, WAIST_HEIGHT).pezzi), ['hull'])
  }
  console.log('ok  mech importato: sette pezzi che rimontati ridanno il modello, alto quanto quelli della casa')

  {
    const canna = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 200).rotateX(Math.PI / 2).translate(40, 70, 0))
    const box = new THREE.Box3().setFromObject(preparaArma(canna, { alto: 'y', giro: 0 }, 2.4).arma, true)
    vicino(box.max.z, 2.4)
    vicino(box.min.x + box.max.x, 0)
    vicino(box.min.y + box.max.y, 0)
  }
  console.log('ok  arma importata: volata sulla linea di tiro, in fondo alla canna')

  {
    const obj = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 2 4\n'
    const letto = zuppeDi(await leggiFile3d('pezzo.OBJ', new TextEncoder().encode(obj).buffer as ArrayBuffer), { alto: 'y', giro: 0 })
    assert.equal(letto.reduce((somma, { dati }) => somma + dati.length / 33, 0), 2)
    const stl = 'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a\n'
    assert.equal(zuppeDi(await leggiFile3d('pezzo.stl', new TextEncoder().encode(stl).buffer as ArrayBuffer), DA_CAD).length, 1)
    assert.equal(formatoDi('Mech finale.v2.GLB'), 'glb')
    await assert.rejects(leggiFile3d('mech.step', new ArrayBuffer(8)), /Formato non riconosciuto/)
    const muto = console.error
    console.error = () => {}
    await assert.rejects(leggiFile3d('rotto.glb', new TextEncoder().encode('non un modello').buffer as ArrayBuffer), /Il file non si apre/)
    console.error = muto
  }
  console.log('ok  lettura: OBJ e STL, formati estranei e file rotti rifiutati con un motivo')

  {
    const prima = ALL_PARTS.length
    const base = BASI_MECH.find((offer) => offer.mechClass === 'standard')!
    const progetto = progettoDiProva(base.id)
    assert.ok(progettoValido(JSON.parse(JSON.stringify(progetto))))
    assert.ok(!progettoValido({ ...progetto, id: '../../x' }) && !progettoValido({ ...progetto, misure: null }) && !progettoValido(null))
    assert.ok(registraProgetto(progetto) && registraProgetto(progetto), 'registrarlo due volte non lo raddoppia')
    assert.equal(ALL_PARTS.length, prima + 3)
    const offerta = findOffer(progetto.id)!
    assert.deepEqual(ownOffers(), [offerta])
    assert.equal(computeBuildLevel(offerta.loadout), computeBuildLevel(base.loadout))
    assert.ok(Math.abs(offerPrice(offerta) - productionCost(base.loadout)) <= 500, 'si produce al costo del modello di serie')
    assert.equal(computeMechRig(offerta.loadout).legs.length, 2)
    const { chassisId, legsId, armsId, weapons } = loadoutDiSerie(offerta.loadout)
    assert.deepEqual([chassisId, legsId, armsId, weapons], [base.loadout.chassisId, base.loadout.legsId, base.loadout.armsId, base.loadout.weapons], 'ai compagni arriva il modello di serie')

    const arma = BASI_ARMA[0]
    registraProgetto({ tipo: 'arma', id: 'progetto-prova2', nome: 'Lancia', azienda: 'Officine Rossi', file: 'lancia.glb', base: arma.id, orientamento: DA_CAD })
    assert.ok(partsFor('weapon', arma.mechClass ?? 'standard').some((part) => part.id === 'progetto-prova2'), "l'arma è nell'arsenale")

    const montato = { ...offerta.loadout, weapons: { rightHand: 'progetto-prova2' } }
    assert.equal(senzaProgettiPersi(montato, DEFAULT_LOADOUTS[4]), montato)
    togliProgetto(progetto.id)
    togliProgetto('progetto-prova2')
    assert.equal(ALL_PARTS.length, prima)
    assert.equal(getPart('progetto-prova1-telaio'), undefined)
    const orfano = senzaProgettiPersi(montato, DEFAULT_LOADOUTS[4])
    assert.deepEqual([orfano.chassisId, orfano.weapons.rightHand, orfano.callsign], [DEFAULT_LOADOUTS[4].chassisId, null, montato.callsign])
    assert.equal(registraProgetto({ ...progetto, base: 'mai-esistito' }), false)
  }
  console.log('ok  catalogo: il progetto entra con le prestazioni di serie, esce pulito e un mech orfano torna di fabbrica')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
