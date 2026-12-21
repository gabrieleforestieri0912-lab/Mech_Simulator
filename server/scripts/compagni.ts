import { readFileSync } from 'node:fs'
import { DEFAULT_LOADOUTS } from '../../src/data/defaultBays'
import { getWeapon } from '../../src/data/partsCatalog'
import type { MatePacket } from '../../src/net/packet'
import { normalizeCode, parseServer } from '../../src/net/protocol'
import type { BayId, MountId, ProjectileEvent } from '../../src/types/mecha'

/* ============================================================================
 * Compagni finti, per provare la squadra da soli e misurare i fotogrammi:
 *   npm run compagni -- K7M-4QX [quanti] [--ritardo 150] [--muti]
 * Entrano nella stanza, si dichiarano pronti e in campo camminano in cerchio
 * sparando a raffiche (con --muti camminano soltanto). Non abbattono nulla: i bersagli restano a chi prova.
 * ========================================================================== */

const args = process.argv.slice(2)
const flag = args.indexOf('--ritardo')
const delay = flag >= 0 ? Number(args.splice(flag, 2)[1]) : 0
const silent = args.includes('--muti')
const code = normalizeCode(args[0] ?? '')
const count = Math.min(3, Math.max(1, Number(args[1] ?? 3)))
if (!code || !Number.isFinite(delay) || !Number.isFinite(count)) {
  console.error('Uso: npm run compagni -- K7M-4QX [quanti, 1-3] [--ritardo millisecondi] [--muti]')
  process.exit(1)
}
const relay = process.env.VITE_RELAY_URL ?? 'ws://localhost:8787'
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

const CREW: Array<{ name: string; bay: BayId; centre: [number, number] }> = [
  { name: 'Falco', bay: 5, centre: [-14, 34] },
  { name: 'Lince', bay: 2, centre: [2, 48] },
  { name: 'Orso', bay: 4, centre: [-16, 58] }
]
const RADIUS = 9
const SPEED = 5
const DROP = 9

function enlist({ name, bay, centre }: (typeof CREW)[number]): void {
  const loadout = DEFAULT_LOADOUTS[bay]
  const socket = new WebSocket(`${relay}/join/${code}?v=${version}`)
  const send = (message: object) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message))
  const profile = (ready: boolean) => send({ t: 'profile', profile: { name, callsign: loadout.callsign, ready, busy: false, loadout } })
  let startedAt = 0
  let lastSent = 0
  socket.onopen = () => profile(true)
  socket.onclose = ({ code: reason }) => console.log(`${name}: scollegato (${reason})`)
  socket.onmessage = ({ data }) => {
    const room = parseServer(String(data))
    if (room?.t !== 'room') return
    if (room.started && !startedAt) {
      startedAt = performance.now() / 1000
      console.log(`${name}: in campo`)
    }
    if (!room.started && startedAt) {
      startedAt = 0
      send({ t: 'field', data: { gone: true } })
      profile(true)
    }
  }
  setInterval(() => send({ t: 'ping' }), 3000)

  const weapons = (Object.entries(loadout.weapons) as Array<[MountId, string | null]>).flatMap(([mount, id]) => {
    const weapon = getWeapon(id)
    return weapon && weapon.weaponClass !== 'melee' && weapon.weaponClass !== 'shield' && !weapon.arc ? [{ mount, weapon, next: 0 }] : []
  })
  setInterval(() => {
    if (!startedAt) return
    const now = performance.now() / 1000
    const time = now - startedAt
    const angle = (time * SPEED) / RADIUS
    const at: [number, number, number] = [centre[0] + Math.cos(angle) * RADIUS, 0, centre[1] + Math.sin(angle) * RADIUS]
    const heading = -angle
    const aim: [number, number, number] = [centre[0] + Math.sin(time * 0.3) * 30, 6, centre[1] + 120]
    const shots: ProjectileEvent[] = []
    const flashes: MountId[] = []
    // Tre secondi di fuoco, tre di pausa.
    if (!silent && time > DROP && time % 6 < 3) {
      for (const gun of weapons) {
        if (time < gun.next) continue
        gun.next = time + 1 / gun.weapon.rateOfFire
        const origin: [number, number, number] = [at[0], 5, at[2]]
        const reach = Math.hypot(aim[0] - origin[0], aim[1] - origin[1], aim[2] - origin[2])
        const speed = gun.weapon.weaponClass === 'missile' ? gun.weapon.projectileSpeed * 0.3 : gun.weapon.projectileSpeed
        flashes.push(gun.mount)
        shots.push({ bayId: 1, origin, velocity: [((aim[0] - origin[0]) / reach) * speed, ((aim[1] - origin[1]) / reach) * speed, ((aim[2] - origin[2]) / reach) * speed], gravityScale: 1, damage: gun.weapon.damage, momentum: 2000, color: gun.weapon.tracerColor, size: 0.6, kind: gun.weapon.weaponClass, owner: 'player', blast: gun.weapon.blastRadius, target: gun.weapon.weaponClass === 'missile' ? aim : undefined })
      }
    }
    const packet: MatePacket = {
      sent: now,
      time,
      phase: time < DROP ? 'drop' : 'combat',
      mech: [...at, heading, -Math.sin(angle) * SPEED, Math.cos(angle) * SPEED],
      aim,
      integrity: 0.55 + 0.45 * Math.cos(time * 0.1),
      foot: null,
      wind: [0, 4],
      down: [],
      shots,
      flashes
    }
    // Il ritardo cambia di continuo, ma l'ordine resta: è come si comporta il collegamento vero.
    lastSent = Math.max(lastSent, performance.now() + Math.random() * delay)
    setTimeout(() => send({ t: 'field', data: packet }), Math.max(0, lastSent - performance.now()))
  }, 1000 / 15)
}

CREW.slice(0, count).forEach(enlist)
console.log(`${count} compagni nella stanza ${code}. Ctrl+C per farli uscire.`)
