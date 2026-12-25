/* ============================================================================
 * Banco di riparazione
 * La centralina di un modulo aperta sul banco: viti, fusibili, condensatori,
 * circuiti integrati, cavi e piste. Alcuni guasti si vedono, altri si trovano
 * solo col tester. Qui ci sono soltanto le regole; il disegno è in
 * `components/3d/BenchScene.tsx`.
 * ========================================================================== */

export type BenchTool = 'driver' | 'tester' | 'pliers' | 'iron'
export type PieceKind = 'screw' | 'fuse' | 'capacitor' | 'chip' | 'cable' | 'trace'
/** `faulty` va cambiato o rifatto, `empty` è lo zoccolo vuoto, `placed` è il pezzo nuovo ancora da saldare. */
export type PieceState = 'sound' | 'faulty' | 'empty' | 'placed'

export interface Piece {
  id: string
  kind: PieceKind
  /** Posto sulla scheda, dal centro. */
  x: number
  y: number
  state: PieceState
  /** Il guasto si vede, o il tester l'ha già misurato. */
  known: boolean
}

export interface Board {
  pieces: Piece[]
  powered: boolean
}

export type BenchEffect = 'unscrew' | 'measure' | 'pull' | 'insert' | 'solder' | 'plug' | 'short' | 'power'

export interface BenchResult {
  board: Board
  ok: boolean
  text: string
  effect?: BenchEffect
  /** Il pezzo su cui è successo: per un corto è quello che ha fatto la scintilla. */
  at?: string
}

export const TOOLS: Array<{ id: BenchTool; name: string; use: string }> = [
  { id: 'driver', name: 'Cacciavite', use: 'Toglie le viti del coperchio' },
  { id: 'tester', name: 'Tester', use: 'Misura un componente e scopre i guasti nascosti' },
  { id: 'pliers', name: 'Pinze', use: 'Estraggono un pezzo guasto, inseriscono il ricambio, riattaccano i cavi' },
  { id: 'iron', name: 'Saldatore', use: 'Fissa condensatori e circuiti nuovi, ricuce le piste interrotte' }
]

export const KIND_NAME: Record<PieceKind, string> = {
  screw: 'Vite',
  fuse: 'Fusibile',
  capacitor: 'Condensatore',
  chip: 'Circuito integrato',
  cable: 'Connettore',
  trace: 'Pista'
}

/** Mezza larghezza e mezza altezza della scheda. */
export const BOARD_HALF = [2.2, 1.4] as const

const LAYOUT: ReadonlyArray<[id: string, kind: PieceKind, x: number, y: number]> = [
  ['V1', 'screw', -2.02, 1.22],
  ['V2', 'screw', 2.02, 1.22],
  ['V3', 'screw', -2.02, -1.22],
  ['V4', 'screw', 2.02, -1.22],
  ['C1', 'cable', -1.85, 0.6],
  ['C2', 'cable', -1.85, -0.6],
  ['C3', 'cable', 1.85, 0],
  ['F1', 'fuse', -1.2, 0.95],
  ['F2', 'fuse', -1.2, 0],
  ['F3', 'fuse', -1.2, -0.95],
  ['K1', 'capacitor', -0.45, 0.95],
  ['K2', 'capacitor', -0.45, -0.95],
  ['K3', 'capacitor', 0.2, 0.95],
  ['K4', 'capacitor', 0.2, -0.95],
  ['U1', 'chip', -0.1, 0],
  ['U2', 'chip', 1.05, 0.7],
  ['U3', 'chip', 1.05, -0.7],
  ['T1', 'trace', -0.7, 0],
  ['T2', 'trace', 0.5, 0.35],
  ['T3', 'trace', 0.5, -0.35]
]

/** Il percorso della corrente: disegnato sulla scheda, e percorso dagli impulsi quando si accende. */
export const NETS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[-1.85, 0.6], [-1.6, 0.95], [-1.2, 0.95], [-0.45, 0.95], [0.2, 0.95], [0.8, 0.95], [1.05, 0.7], [1.5, 0.7], [1.85, 0]],
  [[-1.85, 0.6], [-1.6, 0], [-1.2, 0], [-0.7, 0], [-0.1, 0], [0.5, 0.35], [1.05, 0.7]],
  [[-1.85, -0.6], [-1.6, 0], [-1.2, 0], [-0.7, 0], [-0.1, 0], [0.5, -0.35], [1.05, -0.7]],
  [[-1.85, -0.6], [-1.6, -0.95], [-1.2, -0.95], [-0.45, -0.95], [0.2, -0.95], [0.8, -0.95], [1.05, -0.7], [1.5, -0.7], [1.85, 0]]
]

/** Una scheda con tanti guasti quanto è malridotto il pezzo. `random` si può fissare per le prove. */
export function createBoard(damage: number, random: () => number = Math.random): Board {
  const pieces = LAYOUT.map(([id, kind, x, y]): Piece => ({ id, kind, x, y, state: 'sound', known: kind === 'screw' }))
  const healthy = pieces.filter((piece) => piece.kind !== 'screw')
  const count = Math.min(9, 2 + Math.round(damage * 7))
  for (let k = 0; k < count; k += 1) {
    const [piece] = healthy.splice(Math.floor(random() * healthy.length), 1)
    piece.state = 'faulty'
    // Un cavo staccato si vede sempre; gli altri guasti una volta su due.
    piece.known = piece.kind === 'cable' || random() < 0.5
  }
  return { pieces, powered: false }
}

export const isOpen = (board: Board): boolean => board.pieces.every((piece) => piece.kind !== 'screw' || piece.state === 'empty')

/** I pezzi che impediscono alla scheda di funzionare. */
export const pending = (board: Board): Piece[] => board.pieces.filter((piece) => piece.kind !== 'screw' && piece.state !== 'sound')

const READING: Record<Exclude<PieceKind, 'screw'>, [sound: string, faulty: string]> = {
  fuse: ['0,1 Ω, passa', 'circuito aperto, è bruciato'],
  capacitor: ['470 µF, a posto', '12 µF, è esaurito'],
  chip: ['5,0 V in uscita, a posto', '0,0 V in uscita, è bruciato'],
  cable: ['contatto buono', 'nessun contatto, è staccato'],
  trace: ['0,2 Ω, continua', 'resistenza infinita, è interrotta']
}

/** Usa un attrezzo su un componente. */
export function applyTool(board: Board, id: string, tool: BenchTool): BenchResult {
  const piece = board.pieces.find((entry) => entry.id === id)
  const refuse = (text: string): BenchResult => ({ board, ok: false, text })
  if (!piece || board.powered) return refuse('La scheda è già in funzione')
  const name = `${KIND_NAME[piece.kind]} ${piece.id}`
  const become = (state: PieceState, effect: BenchEffect, text: string): BenchResult => ({
    board: { ...board, pieces: board.pieces.map((entry) => (entry === piece ? { ...entry, state, known: true } : entry)) },
    ok: true,
    text,
    effect,
    at: id
  })

  if (piece.kind === 'screw') {
    if (piece.state === 'empty') return refuse('Questa vite è già fuori')
    if (tool !== 'driver') return refuse('Per le viti serve il cacciavite')
    const left = board.pieces.filter((entry) => entry.kind === 'screw' && entry.state === 'sound').length - 1
    return become('empty', 'unscrew', left > 0 ? `Vite tolta, ne restano ${left}` : 'Coperchio tolto: cerca i guasti')
  }
  if (!isOpen(board)) return refuse('Prima togli le quattro viti del coperchio')
  if (tool === 'driver') return refuse('Qui il cacciavite non serve')

  if (tool === 'tester') {
    const reading = piece.state === 'empty' ? 'zoccolo vuoto' : piece.state === 'placed' ? 'il pezzo è nuovo ma va saldato' : READING[piece.kind][piece.state === 'faulty' ? 1 : 0]
    return become(piece.state, 'measure', `${name}: ${reading}`)
  }
  if (piece.state === 'sound') return refuse(piece.known ? `${name} è a posto, non toccarlo` : `${name}: misuralo prima col tester`)
  if (!piece.known) return refuse(`${name}: misuralo prima col tester`)

  if (piece.kind === 'trace') return tool === 'iron' ? become('sound', 'solder', `${name} ricucita`) : refuse('Una pista interrotta si ricuce col saldatore')
  if (piece.kind === 'cable') return tool === 'pliers' ? become('sound', 'plug', `${name} riattaccato`) : refuse('Un cavo si riattacca con le pinze')
  if (piece.state === 'placed') return tool === 'iron' ? become('sound', 'solder', `${name} saldato`) : refuse(`${name}: ora va saldato`)
  if (tool !== 'pliers') return refuse(piece.state === 'faulty' ? `${name}: prima estrailo con le pinze` : `${name}: prima metti il ricambio con le pinze`)
  if (piece.state === 'faulty') return become('empty', 'pull', `${name} estratto, ora metti il ricambio`)
  // Il fusibile entra a incastro, gli altri vogliono lo stagno.
  return piece.kind === 'fuse' ? become('sound', 'insert', `${name} nuovo inserito`) : become('placed', 'insert', `${name} nuovo al suo posto, ora saldalo`)
}

/** Dà corrente: se qualcosa non va fa un corto, e il corto mostra uno dei guasti rimasti. */
export function powerOn(board: Board): BenchResult {
  if (board.powered) return { board, ok: false, text: 'La scheda è già in funzione' }
  if (!isOpen(board)) return { board, ok: false, text: 'Prima togli il coperchio e controlla la scheda' }
  const left = pending(board)
  if (left.length === 0) return { board: { ...board, powered: true }, ok: true, text: 'La corrente passa: il modulo risponde', effect: 'power' }
  const culprit = left.find((piece) => !piece.known) ?? left[0]
  return {
    board: { ...board, pieces: board.pieces.map((piece) => (piece === culprit ? { ...piece, known: true } : piece)) },
    ok: false,
    text: `Corto su ${culprit.id}: ${left.length === 1 ? 'è l’ultimo guasto' : `restano ${left.length} guasti`}`,
    effect: 'short',
    at: culprit.id
  }
}
