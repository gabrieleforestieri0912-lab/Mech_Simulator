import * as THREE from 'three'
import { getProgetto } from '@/data/progetti'
import { getWeapon } from '@/data/partsCatalog'
import { leggiModello } from '@/lib/archivioModelli'
import { leggiFile3d, preparaArma, preparaMech, type Pezzi } from '@/lib/modello3d'
import { WAIST_HEIGHT } from '@/sim/rig'

/** Al posto di un file che manca o non si legge più: il mech resta visibile e si capisce che gli manca la forma. */
function sagoma(): Pezzi {
  const cassa = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.8, 1.2).translate(0, 3.4, 0), new THREE.MeshStandardMaterial({ color: '#5b6168', roughness: 0.7 }))
  const canna = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 1.2).translate(0, 0, 0.5), cassa.material)
  return { hull: cassa, arma: canna }
}

async function carica(id: string): Promise<Pezzi> {
  try {
    const progetto = getProgetto(id)
    const dati = progetto && (await leggiModello(id))
    if (!progetto || !dati) return sagoma()
    const oggetto = await leggiFile3d(progetto.file, dati)
    if (progetto.tipo === 'mech') return preparaMech(oggetto, progetto.orientamento, progetto.taglio, WAIST_HEIGHT).pezzi
    return preparaArma(oggetto, progetto.orientamento, getWeapon(progetto.base)?.barrelLength ?? 2)
  } catch (errore) {
    console.error(`Modello importato non leggibile: ${id}`, errore)
    return sagoma()
  }
}

/** Lettore per `useLoader`: dall'identificativo di un progetto ai suoi pezzi, tagliati come quando è stato importato. */
export class ProgettoLoader extends THREE.Loader<{ nodes: Pezzi }> {
  override load(id: string, onLoad: (dati: { nodes: Pezzi }) => void): void {
    void carica(id).then((nodes) => onLoad({ nodes }))
  }
}
