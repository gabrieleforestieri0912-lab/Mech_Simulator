/** Il meteo: quante volte piove, e come si bagna e si asciuga il terreno. */
import assert from 'node:assert/strict'
import './localStorage'
import { squadRandom } from '@/net/role'
import { useRoomStore } from '@/store/useRoomStore'
import { RAIN_CHANCE, drawForecast, startWeather, stepWeather, weather } from '../src/lib/weather'

const DAYS = 20000
const wetDays = Array.from({ length: DAYS }, () => drawForecast()).filter((day) => day.from !== null)
assert.ok(Math.abs(wetDays.length / DAYS - RAIN_CHANCE) < 0.02, 'piove a caso, circa una volta su tre')
assert.ok(wetDays.some((day) => day.from === 0) && wetDays.some((day) => (day.from ?? 0) > 0), 'a volte piove già, a volte arriva dopo')

const run = (seconds: number): void => {
  for (let t = 0; t < seconds; t += 0.1) stepWeather(0.1)
}
startWeather({ from: null, until: 0, strength: 0 })
run(60)
assert.deepEqual([weather.rain, weather.wet], [0, 0], 'giornata asciutta')
startWeather({ from: 10, until: 100, strength: 0.8 })
run(9)
assert.equal(weather.rain, 0)
run(80)
assert.ok(Math.abs(weather.rain - 0.8) < 1e-6 && weather.wet === 1, 'pioggia al pieno, terreno fradicio')
run(40)
assert.ok(weather.rain === 0 && weather.wet > 0.3, 'ha smesso, ma il terreno è ancora bagnato')
run(120)
assert.equal(weather.wet, 0, 'asciutto')
startWeather({ from: 0, until: 100, strength: 0.5 })
assert.deepEqual([weather.rain, weather.wet], [0.5, 1], 'se piove già si arriva sul bagnato')
// In squadra: la stessa previsione per tutti, e chi si è bloccato per un po' ritrova lo stesso tempo degli altri.
const setup = { mode: 'raid', map: 'district', difficulty: 'hard' } as const
const forecasts = (code: string) => [1, 2].map((you) => {
  useRoomStore.setState({ room: { t: 'room', code, you, pilots: [], setup, started: true } })
  return drawForecast(squadRandom())
})
const rooms = Array.from({ length: 40 }, (_, i) => forecasts(`K7M4Q${String.fromCharCode(65 + (i % 26))}${i}`))
for (const [one, two] of rooms) assert.deepEqual(one, two, 'stessa stanza, stessa previsione')
assert.ok(rooms.some(([day]) => day.from !== null) && rooms.some(([day]) => day.from === null), 'stanze diverse, tempo diverso')
const after = (steps: number[]) => {
  startWeather({ from: 5, until: 40, strength: 0.8 })
  steps.forEach(stepWeather)
  return [weather.time, weather.rain, weather.wet]
}
const smooth = after(Array.from({ length: 600 }, () => 0.1))
after([10, 50]).forEach((value, i) => assert.ok(Math.abs(value - smooth[i]) < 0.05, 'un blocco non cambia il tempo che si ritrova'))
console.log('meteo: ok')
