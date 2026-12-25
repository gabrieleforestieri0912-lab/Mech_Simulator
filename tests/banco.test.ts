import './localStorage'
import assert from 'node:assert/strict'
import { applyTool, createBoard, isOpen, pending, powerOn, type BenchTool, type Board } from '@/lib/bench'
import { getPart } from '@/data/partsCatalog'
import { DEFAULT_LOADOUTS } from '@/data/defaultBays'
import { useBenchStore } from '@/store/useBenchStore'
import { useCompanyStore } from '@/store/useCompanyStore'
import { useHangarStore } from '@/store/useHangarStore'

/* Banco di riparazione: ogni scheda si può sistemare, solo con l'attrezzo giusto, e il lavoro ripara davvero. */

const prova = (nome: string, corpo: () => void) => {
  corpo()
  console.log(`ok  ${nome}`)
}
const usa = (board: Board, id: string, tool: BenchTool, riesce = true): Board => {
  const esito = applyTool(board, id, tool)
  assert.equal(esito.ok, riesce, `${id} con ${tool}: ${esito.text}`)
  return esito.board
}
const apri = (board: Board): Board => ['V1', 'V2', 'V3', 'V4'].reduce((now, id) => usa(now, id, 'driver'), board)

prova('col coperchio chiuso non si tocca nulla e non si dà corrente', () => {
  const board = createBoard(0.5)
  usa(board, 'F1', 'tester', false)
  usa(board, 'V1', 'pliers', false)
  assert.equal(powerOn(board).ok, false)
  assert.ok(isOpen(apri(board)))
})

prova('più il pezzo è rovinato, più guasti ha la scheda', () => {
  assert.equal(pending(createBoard(0.02)).length, 2)
  assert.equal(pending(createBoard(0.85)).length, 8)
})

prova('duecento schede a caso si sistemano tutte, un gesto alla volta', () => {
  for (let k = 0; k < 200; k += 1) {
    let board = apri(createBoard(Math.random() * 0.85))
    // Il corto indica i guasti nascosti; un pezzo mai misurato non si può estrarre.
    for (const piece of pending(board)) if (!piece.known) usa(board, piece.id, piece.kind === 'trace' ? 'iron' : 'pliers', false)
    for (const { id, kind } of pending(board)) {
      board = usa(board, id, 'tester')
      if (kind === 'trace') board = usa(board, id, 'iron')
      else if (kind === 'cable') board = usa(board, id, 'pliers')
      else {
        assert.equal(powerOn(board).ok, false)
        board = usa(usa(board, id, 'pliers'), id, 'pliers')
        if (kind !== 'fuse') board = usa(board, id, 'iron')
      }
    }
    const acceso = powerOn(board)
    assert.ok(acceso.ok && acceso.board.powered)
  }
})

prova('un corto svela un guasto nascosto', () => {
  let board = apri(createBoard(0.8, () => 0.7))
  const nascosti = pending(board).filter((piece) => !piece.known).length
  assert.ok(nascosti > 0)
  const esito = powerOn(board)
  board = esito.board
  assert.equal(esito.effect, 'short')
  assert.equal(pending(board).filter((piece) => !piece.known).length, nascosti - 1)
})

prova('finito il lavoro il pezzo è riparato: materiali sì, manodopera no', () => {
  const loadout = useHangarStore.getState().bays[0].loadout ?? DEFAULT_LOADOUTS[1]
  assert.ok(getPart(loadout.legsId))
  useCompanyStore.setState({ wear: { 1: { status: 'assess', parts: { legs: 0.5, arms: 0.1 }, loadout } } } as never)
  const sistema = () => {
    const bench = useBenchStore.getState()
    let board = apri(bench.board as Board)
    board = { ...board, pieces: board.pieces.map((piece) => (piece.kind === 'screw' ? piece : { ...piece, state: 'sound' as const })) }
    useBenchStore.setState({ board })
    bench.power()
  }
  const { credits, clock, materials } = useCompanyStore.getState()
  useBenchStore.getState().open(1, 'legs')
  assert.equal(useBenchStore.getState().practice, false)
  // Senza materiali non si ripara e la scheda resta spenta.
  useCompanyStore.setState({ materials: { steel: 0, titanium: 0, electronics: 0, actuators: 0, cells: 0 } })
  sistema()
  assert.equal(useCompanyStore.getState().wear[1]?.parts.legs, 0.5)
  assert.equal(useBenchStore.getState().board?.powered, false)
  const pieno = { steel: 999, titanium: 999, electronics: 999, actuators: 999, cells: 999 }
  useCompanyStore.setState({ materials: pieno })
  useBenchStore.getState().power()
  const dopo = useCompanyStore.getState()
  assert.equal(dopo.wear[1]?.parts.legs, 1)
  assert.equal(dopo.credits, credits)
  assert.equal(dopo.clock, clock)
  assert.ok(dopo.materials.steel < 999)
  // Un pezzo distrutto non si ripara a mano.
  assert.equal(dopo.repairByHand(1, 'arms'), false)
  useCompanyStore.setState({ wear: { 1: { status: 'assess', parts: { legs: 0.5 }, loadout } } } as never)
  assert.equal(useCompanyStore.getState().repairByHand(1, 'legs'), true)
  assert.equal(useCompanyStore.getState().wear[1], undefined, 'tutto a posto: il mech torna operativo')
  // Su un mech intero è pratica: non consuma nulla.
  useCompanyStore.setState({ materials })
  useBenchStore.getState().open(1)
  assert.equal(useBenchStore.getState().practice, true)
  sistema()
  assert.equal(useBenchStore.getState().board?.powered, true)
  assert.deepEqual(useCompanyStore.getState().materials, materials)
  useHangarStore.getState().setCameraMode('overview')
  assert.equal(useBenchStore.getState().bayId, null, 'tornando in hangar il banco si chiude')
})
