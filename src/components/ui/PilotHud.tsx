import { sound } from '@/audio/engine'
import { SPECIALTIES, KITS } from '@/data/crew'
import { field } from '@/field/fieldState'
import { boardingHint, hijack } from '@/field/hijack'
import { dropItem, loadedRounds, nearestLoot, useItem } from '@/field/infantry'
import { AMMO_LABEL, FOOT_WEAPONS, ITEMS, carriedWeight, weaponsIn, type AmmoId, type FootWeaponId, type ItemId } from '@/field/pilotKit'
import { formatDecimal } from '@/lib/format'
import { formatLength } from '@/lib/scale'
import { keyName, useSettingsStore } from '@/store/useSettingsStore'

/* ============================================================================
 * La plancia del pilota a piedi
 * Fuori dal mech il pilota non ha più gli strumenti di bordo: sul casco restano
 * la sua salute, il giubbotto, il fiato, le statistiche, l'arma che impugna e
 * lo zaino. Come il resto della plancia si ridisegna dieci volte al secondo
 * leggendo lo stato della missione (il genitore la aggiorna).
 * ========================================================================== */

function Bar({ label, value, max, status }: { label: string; value: number; max: number; status?: 'warn' | 'crit' | 'neutral' | 'heat' }) {
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <li className="grid grid-cols-[72px_1fr_66px] items-center gap-2">
      <span className="text-meta text-fg-3">{label}</span>
      <span className="meter-track">
        <span className="meter-fill block" data-status={status ?? (share < 0.3 ? 'crit' : share < 0.6 ? 'warn' : 'neutral')} style={{ transform: `scaleX(${share})` }} />
      </span>
      <span className="num text-right text-meta text-fg-2">
        {Math.round(value)} / {Math.round(max)}
      </span>
    </li>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="hud-label">{label}</p>
      <p className="num text-label text-fg">{value}</p>
    </div>
  )
}

/** Salute, giubbotto, fiato e statistiche del pilota: dove stava l'integrità del mech. */
export function PilotPanel() {
  const foot = field.foot
  const { stats, record } = foot
  const weight = carriedWeight(foot.inventory)
  const accuracy = record.shots > 0 ? Math.round((record.hits / record.shots) * 100) : 0
  return (
    <div className="hud-panel absolute bottom-4 left-4 w-[330px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-label text-fg">
          {stats.name} <span className="text-fg-3">«{stats.callsign}»</span>
        </span>
        <span className="num text-meta text-fg-3">liv. {stats.level}</span>
      </div>
      <p className="text-meta text-fg-3">
        {SPECIALTIES[stats.specialty].name} · {KITS[stats.kit]}
      </p>
      <ul className="mt-2 space-y-1.5">
        <Bar label="Salute" value={foot.hp} max={stats.maxHp} />
        <Bar label="Giubbotto" value={foot.armor} max={stats.maxArmor} status={foot.armor <= 0 ? 'crit' : 'neutral'} />
        <Bar label="Fiato" value={foot.stamina} max={stats.maxStamina} status={field.time < foot.stimUntil ? 'heat' : foot.stamina < 20 ? 'warn' : 'neutral'} />
      </ul>
      {field.time - foot.hitAt < 2 && foot.hp > 0 ? <p className="hud-alert mt-2 text-label text-crit">Colpito</p> : null}
      {foot.action.kind === 'heal' ? <p className="mt-2 text-label text-warn">Medicazione · {Math.max(0, Math.ceil(foot.action.until - field.time))} s</p> : null}
      {foot.action.kind === 'plate' ? <p className="mt-2 text-label text-warn">Piastra nel giubbotto…</p> : null}
      <div className="mt-3 grid grid-cols-4 gap-2">
        <Stat label="Mira" value={`${Math.round((1 / stats.aim) * 100)}`} />
        <Stat label="Mischia" value={`${Math.round(stats.melee * 100)}`} />
        <Stat label="Passo" value={`${Math.round(stats.speed * 100)}`} />
        <Stat label="Carico" value={`${formatDecimal(weight)}/${stats.carry}`} />
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        <Stat label="Abbattuti" value={`${record.kills}`} />
        <Stat label="Precisione" value={`${accuracy}%`} />
        <Stat label="Danni" value={`${Math.round(record.damageDealt)}`} />
        <Stat label="Percorsi" value={formatLength(record.distance)} />
      </div>
    </div>
  )
}

const SLOT_KEYS: Array<{ key: number; item: ItemId }> = [
  { key: 4, item: 'grenade' },
  { key: 5, item: 'medkit' },
  { key: 6, item: 'plate' },
  { key: 7, item: 'stim' }
]

/** L'arma impugnata, le munizioni e i tasti rapidi: dove stavano le armi del mech. */
export function PilotWeapon() {
  const foot = field.foot
  const bindings = useSettingsStore((state) => state.bindings)
  const weapon = FOOT_WEAPONS[foot.weapon]
  const loaded = loadedRounds()
  const reloading = foot.reloadUntil > 0
  const list = weaponsIn(foot.inventory)
  const count = (item: ItemId) => foot.inventory.slots.find((slot) => slot.item === item)?.count ?? 0
  return (
    <div className="hud-panel absolute bottom-4 right-4 w-[340px]">
      <div className="flex items-baseline justify-between">
        <span className="hud-label">In pugno</span>
        <span className="num text-meta text-fg-3">{weapon.automatic ? 'raffica' : weapon.ammo ? 'colpo singolo' : 'arma bianca'}</span>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="truncate text-[18px] text-fg">{weapon.name}</span>
        <span className={`num text-[22px] ${weapon.ammo && loaded === 0 ? 'text-crit' : 'text-fg'}`}>
          {weapon.ammo ? (reloading ? '—' : loaded) : '∞'}
          {weapon.ammo ? <span className="text-label text-fg-3"> / {foot.inventory.ammo[weapon.ammo]}</span> : null}
        </span>
      </div>
      {reloading ? <p className="text-label text-warn">Cambio caricatore…</p> : weapon.ammo ? <p className="text-meta text-fg-3">{AMMO_LABEL[weapon.ammo]}</p> : null}
      <ul className="mt-2 grid grid-cols-3 gap-1.5">
        {list.map((id: FootWeaponId) => (
          <li key={id} className={`hud-weapon text-meta ${id === foot.weapon ? 'hud-weapon-selected text-fg' : 'text-fg-3'}`}>
            <span className="num">{FOOT_WEAPONS[id].slot} </span>
            {FOOT_WEAPONS[id].name.split(' ')[0]}
          </li>
        ))}
      </ul>
      <ul className="mt-1.5 grid grid-cols-4 gap-1.5">
        {SLOT_KEYS.map(({ key, item }) => (
          <li key={item} className={`text-meta ${count(item) > 0 ? 'text-fg-2' : 'text-fg-3 opacity-50'}`}>
            <span className="num text-fg-3">{key} </span>
            {ITEMS[item].name.split(' ')[0]} <span className="num">×{count(item)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-meta text-fg-3">
        Clic fuoco · destro mira · {keyName(bindings.repair)} ricarica · {keyName(bindings.fireAll)} corpo a corpo · {keyName(bindings.smoke)} accucciati · {keyName(bindings.jump)} salto · Maiusc scatto · rotella cambia arma · I zaino
      </p>
    </div>
  )
}

/** Il duello di un abbordaggio: la salute del pilota rivale, sotto la bussola. */
export function RivalBar() {
  const rival = hijack.rival
  if (!rival || rival.stage === 'down' || rival.stage === 'returning' || field.foot.bagOpen) return null
  const share = rival.hp / rival.maxHp
  return (
    <div className="hud-panel absolute left-1/2 top-[300px] w-[320px] -translate-x-1/2">
      <div className="flex items-baseline justify-between">
        <span className="hud-label">Pilota di {rival.enemy.loadout.callsign}</span>
        <span className="num text-meta text-fg-2">{Math.round(share * 100)}%</span>
      </div>
      <span className="meter-track mt-1 block">
        <span className="meter-fill block" data-status="crit" style={{ transform: `scaleX(${share})` }} />
      </span>
      <p className="mt-1 text-meta text-fg-3">{rival.stage === 'jumping' ? 'Salta giù dal portello' : rival.reloadUntil > field.time ? 'Ricarica la pistola' : 'Difende il suo mech'}</p>
    </div>
  )
}

/** Cosa si può fare qui: raccogliere, salire, abbordare. */
export function PilotPrompts() {
  const bindings = useSettingsStore((state) => state.bindings)
  const foot = field.foot
  const loot = nearestLoot()
  const board = boardingHint()
  const climbing = hijack.climb
  return (
    <div className="absolute left-1/2 top-[60%] flex -translate-x-1/2 flex-col items-center gap-1">
      {climbing ? <div className="hud-banner">Arrampicata · {Math.round(((field.time - climbing.at) / Math.max(0.1, climbing.until - climbing.at)) * 100)}%</div> : null}
      {!climbing && board ? (
        <div className={`hud-banner ${board.kind === 'enemy' ? 'hud-banner-crit' : ''}`}>
          {keyName(bindings.bailout)} · {board.label}
        </div>
      ) : null}
      {!climbing && loot ? (
        <div className="hud-banner">
          {keyName(bindings.lock)} · raccogli: {loot.label}
        </div>
      ) : null}
      {foot.hp > 0 && foot.hp / foot.stats.maxHp < 0.35 && foot.action.kind !== 'heal' ? <div className="hud-hint text-crit">Ferito · 5 per il kit medico</div> : null}
    </div>
  )
}

/** Lo zaino, aperto con I: si impugna, si usa, si lascia a terra. */
export function PilotBag() {
  const foot = field.foot
  if (!foot.bagOpen) return null
  const weight = carriedWeight(foot.inventory)
  const close = () => {
    foot.bagOpen = false
    sound.uiClick('close')
  }
  return (
    <div className="hud-panel pointer-events-auto absolute left-1/2 top-[160px] z-10 w-[560px] -translate-x-1/2" style={{ background: 'rgba(20, 20, 22, 0.96)' }}>
      <div className="flex items-baseline justify-between">
        <span className="hud-label">Zaino del pilota</span>
        <span className={`num text-meta ${weight > foot.stats.carry ? 'text-warn' : 'text-fg-3'}`}>
          {formatDecimal(weight)} kg di {foot.stats.carry} senza rallentare
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {foot.inventory.slots.map((slot) => {
          const spec = ITEMS[slot.item]
          const isWeapon = slot.item in FOOT_WEAPONS
          const held = isWeapon && foot.weapon === slot.item
          return (
            <li key={slot.item} className={`rounded-md border p-2 ${held ? 'border-accent' : 'border-line'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-label text-fg">{spec.name}</span>
                <span className="num text-meta text-fg-3">
                  ×{slot.count} · {formatDecimal(spec.weight * slot.count)} kg
                </span>
              </div>
              <p className="mt-0.5 text-meta text-fg-3">{spec.hint}</p>
              <div className="mt-1.5 flex gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={held}
                  onClick={() => {
                    useItem(slot.item)
                    sound.uiClick()
                  }}
                >
                  {isWeapon ? (held ? 'In pugno' : 'Impugna') : slot.item === 'grenade' ? 'Lancia' : 'Usa'}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    dropItem(slot.item)
                    sound.uiClick()
                  }}
                >
                  Lascia
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(Object.keys(foot.inventory.ammo) as AmmoId[]).map((ammo) => (
          <Stat key={ammo} label={AMMO_LABEL[ammo]} value={`${foot.inventory.ammo[ammo]} colpi`} />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <p className="text-meta text-fg-3">I per chiudere · clic sulla scena per riprendere i comandi</p>
        <button type="button" className="btn" onClick={close}>
          Chiudi
        </button>
      </div>
    </div>
  )
}
