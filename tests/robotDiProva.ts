import * as THREE from 'three'
import type { ProgettoMech } from '@/data/progetti'
import { preparaMech, type Orientamento, type Taglio } from '@/lib/modello3d'
import { WAIST_HEIGHT } from '@/sim/rig'

/* Un robot di scatole come lo esporterebbe un CAD: in millimetri, con Z in alto. Serve alle prove dei progetti importati. */

export const DA_CAD: Orientamento = { alto: 'z', giro: 180 }
export const TAGLIO: Taglio = { cammina: true, anche: 0.5, gambe: 0.6 }

export function robotDiScatole(): THREE.Group {
  const robot = new THREE.Group()
  const scatola = (x: number, z: number, y: number, larga: number, alta: number, fonda: number) =>
    // Nel CAD il fronte guarda verso +Y e la quota è Z.
    robot.add(new THREE.Mesh(new THREE.BoxGeometry(larga, fonda, alta).translate(x, y, z), new THREE.MeshPhongMaterial({ color: '#336699' })))
  scatola(0, 7500, 0, 4000, 5000, 3000)
  for (const lato of [-1, 1]) {
    scatola(lato * 1200, 2600, 0, 1200, 5200, 1400)
    scatola(lato * 1200, 300, 400, 1500, 600, 3000)
    scatola(lato * 2600, 6000, 0, 900, 4400, 900)
  }
  return robot
}

export function progettoDiProva(base: string): ProgettoMech {
  const { misure } = preparaMech(robotDiScatole(), DA_CAD, TAGLIO, WAIST_HEIGHT)
  return { tipo: 'mech', id: 'progetto-prova1', nome: 'Colosso', azienda: 'Officine Rossi', file: 'colosso.stl', base, orientamento: DA_CAD, taglio: TAGLIO, misure }
}
