/** Il meteo: quante volte piove, e come si bagna e si asciuga il terreno. */
import assert from 'node:assert/strict'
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
console.log('meteo: ok')
