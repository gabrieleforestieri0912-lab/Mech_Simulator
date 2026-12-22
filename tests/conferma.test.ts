import './localStorage'
import assert from 'node:assert/strict'
import { useConfirmStore } from '@/store/useConfirmStore'
import { useHangarStore } from '@/store/useHangarStore'
import { CONFIRM_THRESHOLD, missingCredits, needsConfirm, replaceEffect, reputationReason, spendSummary } from '@/lib/conferma'
import { formatClock, formatCredits, formatNumber, formatTons } from '@/lib/format'

/* Riassunti delle conferme, motivi dei pulsanti spenti e formati dell'interfaccia. `npm test`. */

// Lo spazio prima di «cr» non va a capo.
const cr = (n: string) => `${n}\u00a0cr`

assert.equal(formatNumber(8416), '8.416', 'il separatore delle migliaia c\'è anche sotto 10.000')
assert.equal(formatNumber(10797), '10.797')
assert.equal(formatCredits(722000.4), cr('722.000'))
assert.equal(formatTons(1_234_000), '1.234 t')
assert.equal(formatClock(25), '00:25')
assert.equal(formatClock(30.9), '00:30')
assert.equal(formatClock(61), '01:01')
assert.equal(formatClock(3725), '62:05')
console.log('ok  un formato solo per numeri, crediti e durate')

const summary = spendSummary({ title: 'T', confirmLabel: 'Ordina', cost: 722_000, credits: 1_000_000, delivery: '12 giorni', effects: ['x'] })
assert.deepEqual(summary.rows, [
  ['Costo', cr('722.000')],
  ['Saldo dopo', cr('278.000')],
  ['Consegna', '12 giorni']
])
assert.equal(spendSummary({ title: 'T', confirmLabel: 'C', cost: 5_000, credits: 9_000 }).rows.length, 2)
assert.equal(needsConfirm(CONFIRM_THRESHOLD - 1), false, 'spesa piccola senza conseguenze: un clic')
assert.equal(needsConfirm(CONFIRM_THRESHOLD), true)
assert.equal(needsConfirm(0, ['rottama']), true, 'una conseguenza si conferma anche gratis')
console.log('ok  conferme: costo, saldo dopo, consegna e soglia')

assert.equal(missingCredits(100_000, 60_000), `Mancano ${cr('40.000')}`)
assert.equal(missingCredits(1000, 999.6), `Mancano ${cr('1')}`)
assert.equal(missingCredits(1000, 1000), null)
assert.equal(reputationReason(60, 42), 'Serve reputazione 60 (oggi 42)')
assert.equal(reputationReason(60, 60), null)
assert.equal(replaceEffect('Baia 03', 'empty'), null)
assert.match(replaceEffect('Baia 03', undefined) ?? '', /Baia 03 verrà smontato/)
assert.match(replaceEffect('Baia 03', 'assess') ?? '', /rottamato/)
assert.match(replaceEffect('Baia 03', 'repairing') ?? '', /non tornano in magazzino/)
console.log('ok  motivi dei comandi spenti e sorte del mech sostituito')

// Una missione di squadra parte senza che si tocchi nulla: la domanda rimasta aperta si chiude.
useConfirmStore.getState().ask({ title: 'T', confirmLabel: 'C', rows: [], effects: [], onConfirm: () => assert.fail('non si conferma da sola') })
useHangarStore.setState({ activeBay: 2 })
assert.ok(useConfirmStore.getState().pending, 'un cambio qualsiasi non la chiude')
useHangarStore.setState((state) => ({ bays: state.bays.map((bay) => (bay.id === 2 ? { ...bay, testMode: true } : bay)) }))
assert.equal(useConfirmStore.getState().pending, null)
console.log('ok  la conferma si chiude quando parte una missione')
