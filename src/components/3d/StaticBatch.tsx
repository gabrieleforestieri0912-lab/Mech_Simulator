import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame, type GroupProps } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { exposeMetal } from './materials'

/* ============================================================================
 * Batch statico
 * Un mecha è fatto di centinaia di piccole mesh: disegnarle una per una costa
 * una draw call ciascuna, due con le ombre. Le mesh che non si muovono l'una
 * rispetto all'altra vengono fuse in una geometria per materiale; le originali
 * restano montate ma nascoste, così React continua a gestirle normalmente.
 * Le originali non vengono mai disegnate, nemmeno prima della fusione: ognuna
 * sarebbe una geometria caricata sulla scheda video per essere buttata due
 * fotogrammi dopo.
 *
 * - `StaticBatch` fonde tutto quello che contiene: è il mecha fermo in baia.
 * - `Segment` è un pezzo rigido (uno scafo, una coscia, un'arma). Dentro uno
 *   `StaticBatch` è un gruppo qualunque; sotto `SegmentBatching`, cioè nel
 *   mecha in collaudo, ogni segmento diventa un batch a sé e resta mobile.
 * ========================================================================== */

/** Fotogrammi lasciati ai figli per mettersi in posa prima della fusione. */
const SETTLE_FRAMES = 2
/** Tempo di fusione concesso a un fotogramma: oltre, i batch che restano aspettano il successivo. */
const BAKE_BUDGET_MS = 4
const KEPT_ATTRIBUTES = ['position', 'normal', 'uv', 'color']
const BATCH_ROOT = 'batchRoot'
const BATCH_OUTPUT = 'batchOutput'

const OUTPUT_DATA = { [BATCH_OUTPUT]: true }
/** Le mesh con questo segno restano fuori dal batch: i modelli dei mech, con le loro texture e UV. */
export const UNBATCHED = 'unbatched'

interface Batch {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  castShadow: boolean
}

interface Baked {
  signature: string
  batches: Batch[]
  /** Mesh originali sostituite dai batch. */
  absorbed: THREE.Mesh[]
}

/** Copia della geometria nel sistema di `root`, ridotta agli attributi comuni a tutte. */
function normalised(mesh: THREE.Mesh, rootInverse: THREE.Matrix4): THREE.BufferGeometry {
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
  for (const name of Object.keys(source.attributes)) {
    if (!KEPT_ATTRIBUTES.includes(name)) source.deleteAttribute(name)
  }
  if (!source.attributes.normal) source.computeVertexNormals()
  if (!source.attributes.uv) {
    source.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(source.attributes.position.count * 2), 2))
  }
  if (!source.attributes.color) {
    source.setAttribute('color', new THREE.BufferAttribute(new Float32Array(source.attributes.position.count * 3).fill(1), 3))
  }
  source.morphAttributes = {}
  source.applyMatrix4(mesh.matrixWorld)
  const painted = Boolean((mesh.material as THREE.MeshStandardMaterial).roughnessMap)
  weather(source, painted)
  source.applyMatrix4(rootInverse)
  // Le scritte tengono le loro UV: proiettate sul cubo diventerebbero frammenti ripetuti.
  if (painted) projectUvs(source)
  return source
}

/** Fino a che altezza arrivano gli schizzi di fango, metri. */
const MUD_HEIGHT = 1.3
const MUD = [0.8, 0.66, 0.5]

/**
 * Sporco cotto nel colore dei vertici, in coordinate del mondo: fango che
 * sfuma salendo dai piedi e ombra sulle facce che guardano a terra, dove la
 * luce dell'officina non arriva. Non costa nulla a ogni fotogramma.
 * Il quarto canale porta l'esposizione del punto a `exposeMetal`.
 */
function weather(geometry: THREE.BufferGeometry, painted: boolean): void {
  const { position, normal, color } = geometry.attributes
  const worn = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4)
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i)
    const blotch = 0.65 + 0.35 * Math.sin(position.getX(i) * 9.1 + y * 5.3) * Math.sin(position.getZ(i) * 7.7 - y * 3.1)
    const mud = Math.min(1, Math.max(0, 1 - y / MUD_HEIGHT)) ** 1.6 * blotch
    const shade = 1 - 0.38 * Math.max(0, -normal.getY(i))
    if (!painted) {
      // Luci e vetri non si sporcano: le luci di via tengono il colore che hanno nei vertici.
      worn.setXYZW(i, color.getX(i), color.getY(i), color.getZ(i), 1)
      continue
    }
    // L'usura la dipinge lo shader a scaglie: nel colore ne resta solo un velo.
    const exposure = color.getX(i)
    const tone = THREE.MathUtils.clamp(exposure, 1, 1.1) * shade
    worn.setXYZW(i, tone * (1 + (MUD[0] - 1) * mud), tone * (1 + (MUD[1] - 1) * mud), tone * (1 + (MUD[2] - 1) * mud), exposure)
  }
  geometry.setAttribute('color', worn)
}

const weatheredMaterials = new WeakMap<THREE.Material, THREE.Material>()

/**
 * La versione di una vernice che legge il colore dei vertici. Solo per i
 * materiali con texture: ottiche, spie e vetri restano quelli condivisi, che
 * qualcuno anima.
 */
function weathered(material: THREE.Material): THREE.Material {
  const source = material as THREE.MeshStandardMaterial
  if (!source.isMeshStandardMaterial || !source.roughnessMap) return material
  let variant = weatheredMaterials.get(material)
  if (!variant) {
    variant = source.clone()
    variant.vertexColors = true
    exposeMetal(variant as THREE.MeshStandardMaterial)
    weatheredMaterials.set(material, variant)
  }
  return variant
}

/** Ripetizioni delle texture della vernice per metro: una piastrella da 1024 punti copre 1,33 m. */
const UV_PER_METRE = 0.75

/**
 * UV proiettate sulle tre facce di un cubo: ogni triangolo prende le due
 * coordinate perpendicolari alla sua normale dominante. Così sporco, giunti
 * e rivetti hanno la stessa scala su un prisma di due metri e su un perno di
 * dieci centimetri, che con le UV native della primitiva avrebbe la texture
 * intera schiacciata sopra.
 */
function projectUvs(geometry: THREE.BufferGeometry): void {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const uv = geometry.attributes.uv
  if (!position || !normal || !uv) return
  for (let i = 0; i + 2 < position.count; i += 3) {
    // Una sola proiezione per triangolo: con normali smussate i vertici potrebbero sceglierne due diverse.
    const nx = Math.abs(normal.getX(i) + normal.getX(i + 1) + normal.getX(i + 2))
    const ny = Math.abs(normal.getY(i) + normal.getY(i + 1) + normal.getY(i + 2))
    const nz = Math.abs(normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2))
    for (let k = i; k < i + 3; k += 1) {
      const x = position.getX(k) * UV_PER_METRE
      const y = position.getY(k) * UV_PER_METRE
      const z = position.getZ(k) * UV_PER_METRE
      if (nx >= ny && nx >= nz) uv.setXY(k, z, y)
      else if (ny >= nz) uv.setXY(k, x, z)
      else uv.setXY(k, x, y)
    }
  }
  uv.needsUpdate = true
}

/** Sostituto di `updateMatrixWorld` per le originali già fuse: non devono più essere aggiornate. */
function skipMatrixWorld(): void {}

/**
 * Fusione fatta: i rami di soli gruppi anonimi e originali assorbite non hanno più
 * nulla da mostrare né da muovere, e sono due terzi degli oggetti di un mech. Si
 * nascondono dal più alto, così three.js non li attraversa. Un nome tiene vivo il
 * ramo: è così che si cercano volate e agganci. Restituisce chi li rimette com'erano.
 */
function pruneDead(root: THREE.Group, absorbed: Set<THREE.Object3D>): () => void {
  const pruned: THREE.Object3D[] = []
  const dead = (object: THREE.Object3D): boolean => {
    const alone = object.children.map((child) => [child, dead(child)] as const)
    const empty = absorbed.has(object) || (object.type === 'Group' && !object.name && object.visible && !object.userData[BATCH_ROOT] && !object.userData[UNBATCHED])
    if (empty && object !== root && alone.every(([, gone]) => gone)) return true
    for (const [child, gone] of alone) {
      if (!gone || absorbed.has(child)) continue
      child.visible = false
      child.updateMatrixWorld = skipMatrixWorld
      pruned.push(child)
    }
    return false
  }
  dead(root)
  return () => {
    for (const object of pruned) {
      object.visible = true
      Reflect.deleteProperty(object, 'updateMatrixWorld')
    }
  }
}

/** Mesh nascoste in attesa della fusione: per il resto contano come visibili. */
const withheld = new WeakSet<THREE.Object3D>()

/** Le mesh che il batch di `root` assorbe: quelle visibili, escluse quelle dei batch annidati. */
function absorbable(root: THREE.Group): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  const visit = (object: THREE.Object3D): void => {
    if (!object.visible && !withheld.has(object)) return
    // Un batch annidato si fonde da solo, e il suo risultato non va rifuso.
    if (object.userData[BATCH_OUTPUT] || object.userData[UNBATCHED] || (object !== root && object.userData[BATCH_ROOT])) return
    const mesh = object as THREE.Mesh
    if (mesh.isMesh && !(mesh as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material)) found.push(mesh)
    for (const child of object.children) visit(child)
  }
  visit(root)
  return found
}

/** Fonde le mesh di `root` e restituisce i batch e le mesh assorbite. */
function bake(root: THREE.Group): { batches: Batch[]; absorbed: THREE.Mesh[] } {
  root.updateWorldMatrix(true, true)
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const groups = new Map<string, Omit<Batch, 'geometry'> & { geometries: THREE.BufferGeometry[] }>()
  const absorbed = absorbable(root)

  // Un batch per materiale: tutto ciò che è opaco proietta e riceve ombra.
  for (const mesh of absorbed) {
    const material = weathered(mesh.material as THREE.Material)
    let group = groups.get(material.uuid)
    if (!group) {
      group = { material, castShadow: !material.transparent, geometries: [] }
      groups.set(material.uuid, group)
    }
    group.geometries.push(normalised(mesh, rootInverse))
  }

  const batches: Batch[] = []
  for (const group of groups.values()) {
    const geometry = mergeGeometries(group.geometries, false)
    for (const part of group.geometries) part.dispose()
    if (geometry) {
      batches.push({ geometry, material: group.material, castShadow: group.castShadow })
    }
  }
  return { batches, absorbed }
}

/* --------------------------------------------------------------------------
 * Le geometrie fuse si liberano un giro dopo, e solo se nessuno le ha riprese.
 * Un effetto può essere smontato e rimontato senza che il batch cambi (lo fa
 * la ricarica a caldo): liberare subito una geometria ancora a schermo la
 * farebbe sparire. three.js ricarica i buffer una sola volta per fotogramma,
 * e nel fotogramma che segue una passata di ombre considera il lavoro già
 * fatto: il pezzo resterebbe con un VAO vuoto.
 * ------------------------------------------------------------------------ */

const pendingRelease = new Map<Baked, number>()

function retain(baked: Baked): void {
  const timer = pendingRelease.get(baked)
  if (timer === undefined) return
  window.clearTimeout(timer)
  pendingRelease.delete(baked)
}

function release(baked: Baked): void {
  const timer = window.setTimeout(() => {
    pendingRelease.delete(baked)
    for (const batch of baked.batches) batch.geometry.dispose()
  }, 0)
  pendingRelease.set(baked, timer)
}

/* --------------------------------------------------------------------------
 * Le fusioni si distribuiscono sui fotogrammi. Un mecha in collaudo sono una
 * ventina di batch: fusi tutti insieme fermano il rendering per un decimo di
 * secondo. `frame` è il tempo del clock di R3F, uguale per tutti i batch dello
 * stesso fotogramma.
 * ------------------------------------------------------------------------ */

const bakeBudget = { frame: -1, spent: 0 }

function bakeWithinBudget<T>(frame: number, work: () => T): T | null {
  if (bakeBudget.frame !== frame) {
    bakeBudget.frame = frame
    bakeBudget.spent = 0
  }
  if (bakeBudget.spent >= BAKE_BUDGET_MS) return null
  const started = performance.now()
  const result = work()
  bakeBudget.spent += performance.now() - started
  return result
}

/** Un insieme di batch che deve comparire tutto insieme (vedi `SegmentBatching`). */
interface BatchGroup {
  signature: string
  /** Il batch `member` ha una fusione in corso. */
  wait: (member: object) => void
  /** Il batch `member` è a schermo, oppure non esiste più. */
  settle: (member: object) => void
}

interface StaticBatchProps {
  /** Cambia quando cambia l'aspetto dei figli: fa rifare la fusione. */
  signature: string
  children: ReactNode
}

/**
 * Disegna i figli fusi in poche mesh. Tutto quello che contiene viene
 * congelato nella posa che ha al momento della fusione. Finché la fusione non
 * è pronta resta a schermo quella precedente, se c'è.
 */
export function StaticBatch({ signature, children, group }: StaticBatchProps & { group?: BatchGroup }) {
  const source = useRef<THREE.Group>(null)
  const frames = useRef(0)
  /** Firma già fusa e in attesa del commit: evita una seconda fusione nel frattempo. */
  const requested = useRef<string | null>(null)
  const [baked, setBaked] = useState<Baked | null>(null)
  const current = baked?.signature === signature ? baked : null

  useEffect(() => {
    frames.current = 0
    requested.current = null
  }, [signature])

  // Le originali si nascondono appena montate, prima del primo fotogramma.
  useLayoutEffect(() => {
    if (!source.current) return
    for (const mesh of absorbable(source.current)) {
      withheld.add(mesh)
      mesh.visible = false
    }
  }, [signature])

  // A fusione fatta non serve nemmeno ricalcolarne la matrice a ogni
  // fotogramma. `matrixAutoUpdate` non basta: un genitore che si muove forza
  // comunque il ricalcolo della matrice mondo di tutto il sottoalbero, e un
  // mech ha circa 600 originali nascoste. Le foglie quindi saltano del tutto
  // `updateMatrixWorld`; `bake` aggiorna le matrici da sé prima di fondere.
  // Quando la fusione non vale più tornano come appena montate, così
  // l'effetto qui sopra le ritrova.
  useLayoutEffect(() => {
    if (!current) return
    for (const mesh of current.absorbed) {
      mesh.visible = false
      mesh.matrixAutoUpdate = false
      if (mesh.children.length === 0) mesh.updateMatrixWorld = skipMatrixWorld
    }
    const restore = source.current ? pruneDead(source.current, new Set(current.absorbed)) : undefined
    return () => {
      restore?.()
      for (const mesh of current.absorbed) {
        mesh.visible = true
        mesh.matrixAutoUpdate = true
        if (mesh.updateMatrixWorld === skipMatrixWorld) Reflect.deleteProperty(mesh, 'updateMatrixWorld')
      }
    }
  }, [current])

  const member = source
  useLayoutEffect(() => {
    if (!group) return
    if (current) group.settle(member)
    else group.wait(member)
  }, [group, current, member])
  useLayoutEffect(() => {
    if (!group) return
    return () => group.settle(member)
  }, [group, member])

  useEffect(() => {
    if (!baked) return
    retain(baked)
    return () => release(baked)
  }, [baked])

  useFrame((state) => {
    const root = source.current
    if (current || requested.current === signature || !root) return
    frames.current += 1
    if (frames.current < SETTLE_FRAMES) return
    const result = bakeWithinBudget(state.clock.elapsedTime, () => bake(root))
    if (!result) return
    requested.current = signature
    setBaked({ signature, ...result })
  })

  return (
    <>
      <group ref={source} userData={{ [BATCH_ROOT]: true }}>
        {children}
      </group>
      {baked?.batches.map((batch, index) => (
        <mesh
          key={index}
          geometry={batch.geometry}
          material={batch.material}
          castShadow={batch.castShadow}
          receiveShadow
          userData={OUTPUT_DATA}
        />
      ))}
    </>
  )
}

/* --------------------------------------------------------------------------
 * Figura articolata
 * Un batch per segmento e per materiale fa un centinaio di mesh, il doppio con
 * le ombre. Per un mech che si guarda soltanto si fondono tutti in una mesh
 * per materiale, con i segmenti come ossa: si muove uguale e costa dieci volte
 * meno. Un segmento nascosto (un'arma sganciata, il muso visto dalla cabina) ha
 * l'osso a zero: i suoi triangoli si chiudono in un punto e non si disegnano.
 * ------------------------------------------------------------------------ */

/** Un pezzo rigido ha un osso solo: three.js ne legge quattro per vertice, e sulla grafica integrata si sente. */
function singleBone(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <skinbase_vertex>', 'mat4 bone = bindMatrixInverse * getBoneMatrix( skinIndex.x ) * bindMatrix;')
    .replace('#include <skinnormal_vertex>', 'objectNormal = mat3( bone ) * objectNormal;')
    .replace('#include <skinning_vertex>', 'transformed = ( bone * vec4( transformed, 1.0 ) ).xyz;')
}

const skinnedMaterials = new WeakMap<THREE.Material, THREE.Material>()
/** Copia per le mesh con ossa: con lo stesso materiale su mesh diverse three.js ricontrollerebbe il programma a ogni disegno. */
function skinned(material: THREE.Material): THREE.Material {
  let variant = skinnedMaterials.get(material)
  if (!variant) {
    variant = material.clone()
    variant.onBeforeCompile = (shader, renderer) => {
      material.onBeforeCompile(shader, renderer)
      singleBone(shader)
    }
    variant.customProgramCacheKey = () => `${material.customProgramCacheKey()}-osso`
    skinnedMaterials.set(material, variant)
  }
  return variant
}

const skinnedDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
skinnedDepth.onBeforeCompile = singleBone

/** Ossa che seguono anche la visibilità dei gruppi che le reggono. */
class SegmentSkeleton extends THREE.Skeleton {
  override update(): void {
    super.update()
    this.bones.forEach((bone, index) => {
      let object: THREE.Object3D | null = bone
      while (object?.visible) object = object.parent
      if (object) this.boneMatrices.fill(0, index * 16, index * 16 + 16)
    })
  }
}

/** Fonde i batch dei segmenti sotto `root` e nasconde gli originali. */
function fuseSegments(root: THREE.Group): THREE.SkinnedMesh[] {
  const bones: THREE.Object3D[] = []
  const groups = new Map<THREE.Material, { castShadow: boolean; geometries: THREE.BufferGeometry[] }>()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || !mesh.userData[BATCH_OUTPUT] || !mesh.parent) return
    let bone = bones.indexOf(mesh.parent)
    if (bone < 0) bone = bones.push(mesh.parent) - 1
    const geometry = mesh.geometry.clone()
    const count = geometry.attributes.position.count
    const index = new Uint16Array(count * 4)
    const weight = new Float32Array(count * 4)
    for (let i = 0; i < count; i += 1) {
      index[i * 4] = bone
      weight[i * 4] = 1
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
    const material = mesh.material as THREE.Material
    const group = groups.get(material) ?? { castShadow: mesh.castShadow, geometries: [] }
    group.geometries.push(geometry)
    groups.set(material, group)
    mesh.visible = false
    mesh.updateMatrixWorld = skipMatrixWorld
  })
  // La geometria è già nel sistema del suo segmento: l'osso la porta dritta nel mondo.
  const skeleton = new SegmentSkeleton(bones as THREE.Bone[], bones.map(() => new THREE.Matrix4()))
  const sphere = new THREE.Sphere()
  return [...groups].flatMap(([material, { castShadow, geometries }]) => {
    const geometry = mergeGeometries(geometries, false)
    for (const part of geometries) part.dispose()
    if (!geometry) return []
    const mesh = new THREE.SkinnedMesh(geometry, skinned(material))
    mesh.bindMode = THREE.DetachedBindMode
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.matrixAutoUpdate = false
    mesh.matrixWorldAutoUpdate = false
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    mesh.customDepthMaterial = skinnedDepth
    mesh.boundingSphere = sphere
    return [mesh]
  })
}

function dropFigure(figure: THREE.SkinnedMesh[]): void {
  for (const mesh of figure) {
    mesh.removeFromParent()
    mesh.geometry.dispose()
  }
  figure[0]?.skeleton.dispose()
}

const SegmentContext = createContext<BatchGroup | null>(null)

interface SegmentBatchingProps extends StaticBatchProps {
  /** Tutti i segmenti sono fusi e a schermo. */
  onReady?: () => void
  /** Fonde anche i segmenti fra loro, in una figura articolata: raggio che la contiene, dal suo primo segmento. */
  fused?: number
}

/**
 * Sotto questo componente ogni `Segment` diventa un batch a sé.
 * I segmenti si fondono un po' per fotogramma e compaiono tutti insieme, a
 * fusione finita: chi monta questo componente tiene a schermo il modello
 * precedente fino a `onReady`.
 */
export function SegmentBatching({ signature, onReady, fused, children }: SegmentBatchingProps) {
  const wrapper = useRef<THREE.Group>(null)
  const shown = useRef(false)
  const notify = useRef(onReady)
  notify.current = onReady

  const group = useMemo<BatchGroup & { waiting: Set<object>; show: () => void }>(() => {
    const waiting = new Set<object>()
    const show = (): void => {
      if (shown.current) return
      shown.current = true
      if (wrapper.current) wrapper.current.visible = true
      notify.current?.()
    }
    return {
      signature,
      waiting,
      show,
      wait: (member) => waiting.add(member),
      settle: (member) => {
        waiting.delete(member)
        if (waiting.size === 0) show()
      }
    }
  }, [signature])

  const figure = useRef<THREE.SkinnedMesh[]>([])
  /** Montaggio con cui è fatta la figura: se cambia si rifà, altrimenti restano appese le armi di prima. */
  const figureOf = useRef<string | null>(null)
  useFrame(({ clock }) => {
    const root = wrapper.current
    if (!fused || !root || !shown.current) return
    if (figureOf.current !== signature && group.waiting.size === 0) {
      // Un'ondata porta più mech insieme: se ne fonde uno per fotogramma.
      const next = bakeWithinBudget(clock.elapsedTime, () => fuseSegments(root))
      if (next) {
        dropFigure(figure.current)
        figure.current = next
        figureOf.current = signature
        for (const mesh of next) root.add(mesh)
      }
    }
    // La sfera è una per tutte: segue il primo osso, così fuori campo non si disegna.
    const sphere = figure.current[0]?.boundingSphere
    if (sphere) {
      sphere.radius = fused
      sphere.center.setFromMatrixPosition(figure.current[0].skeleton.bones[0].matrixWorld)
    }
  })
  useEffect(
    () => () => {
      dropFigure(figure.current)
      figure.current = []
      figureOf.current = null
    },
    []
  )

  // Gli effetti dei segmenti sono già passati: se nessuno aspetta, non c'è nulla da fondere.
  useLayoutEffect(() => {
    if (wrapper.current) wrapper.current.visible = shown.current
    if (group.waiting.size === 0) group.show()
  }, [group])

  return (
    <SegmentContext.Provider value={group}>
      <group ref={wrapper}>{children}</group>
    </SegmentContext.Provider>
  )
}

/**
 * Un pezzo rigido del modello: i suoi figli non si muovono l'uno rispetto
 * all'altro. Accetta le stesse proprietà di un gruppo.
 */
export function Segment({ children, ...group }: GroupProps) {
  const batching = useContext(SegmentContext)
  return (
    <group {...group}>
      {batching === null ? (
        children
      ) : (
        <StaticBatch signature={batching.signature} group={batching}>
          {children}
        </StaticBatch>
      )}
    </group>
  )
}
