import { sound } from '@/audio/engine'
import { SPECIALTIES, KITS } from '@/data/crew'
import { field } from '@/field/fieldState'
import { fleet } from '@/field/fleet'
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

/** Le foto dell'inventario, scattate ai modelli veri (`equipaggiamento.py`). */
const PHOTOS = import.meta.glob<string>('@/assets/dotazione/*.webp', { eager: true, import: 'default' })
const photoOf = (item: ItemId) => PHOTOS[Object.keys(PHOTOS).find((path) => path.endsWith(`/${item}.webp`)) ?? '']

const BODY = 'M40 3a10 11 0 0 1 10 11c0 5-2 9-5 11v5l14 5c5 2 7 5 7 10l3 35c0 4-6 5-7 1l-5-27v24l3 21-2 41c0 6-10 6-11 0l-4-36h-6l-4 36c-1 6-11 6-11 0l-2-41 3-21V54l-5 27c-1 4-7 3-7-1l3-35c0-5 2-8 7-10l14-5v-5c-3-2-5-6-5-11A10 11 0 0 1 40 3Z'
const VEST = 'M28 36l6-3h12l6 3 4 10-2 30-6 4H32l-6-4-2-30Z'

/** La figura del pilota: si svuota dall'alto con la salute, il giubbotto si spegne con le piastre. */
function BodyFigure({ health, armor }: { health: number; armor: number }) {
  const tone = health < 0.3 ? 'text-crit' : health < 0.6 ? 'text-warn' : 'text-fg'
  return (
    <svg viewBox="0 0 80 146" className={`h-[132px] w-[72px] ${tone}`} role="img" aria-label={`Salute ${Math.round(health * 100)}%, giubbotto ${Math.round(armor * 100)}%`}>
      <clipPath id="pilot-health">
        <rect x={0} y={146 * (1 - health)} width={80} height={146} />
      </clipPath>
      <path d={BODY} fill="currentColor" opacity={0.12} stroke="currentColor" />
      <path d={BODY} fill="currentColor" opacity={0.55} clipPath="url(#pilot-health)" />
      <path d={VEST} fill="currentColor" fillOpacity={armor * 0.6} stroke="currentColor" strokeWidth={1.4} strokeDasharray={armor > 0 ? undefined : '3 3'} />
    </svg>
  )
}

/** Salute, giubbotto e fiato del pilota: dove stava l'integrità del mech. */
export function PilotPanel() {
  const foot = field.foot
  const { stats } = foot
  const health = Math.max(0, foot.hp / stats.maxHp)
  const armor = stats.maxArmor > 0 ? Math.max(0, foot.armor / stats.maxArmor) : 0
  const hurt = Math.max(0, 1 - (field.time - foot.hitAt) / 0.7)
  return (
    <>
      {/* Ferito: i bordi della vista si arrossano, un lampo a ogni colpo. */}
      {foot.hp > 0 ? <div className="pilot-hurt absolute inset-0 -z-10" style={{ opacity: Math.min(1, hurt * 0.7 + Math.max(0, 0.4 - health) * 1.8) }} aria-hidden /> : null}
      <div className="hud-panel absolute bottom-4 left-4 w-[330px]">
        <div className="grid grid-cols-[72px_1fr] gap-4">
          <BodyFigure health={health} armor={armor} />
          <div className="self-center">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-label text-fg">
                {stats.name} <span className="text-fg-3">«{stats.callsign}»</span>
              </span>
              <span className="num text-meta text-fg-3">liv. {stats.level}</span>
            </div>
            <p className={`num text-[34px] leading-9 ${health < 0.3 ? 'text-crit' : health < 0.6 ? 'text-warn' : 'text-fg'}`}>
              {Math.ceil(Math.max(0, foot.hp))} <span className="text-label text-fg-3">/ {stats.maxHp} salute</span>
            </p>
            <ul className="mt-1.5 space-y-1.5">
              <Bar label="Giubbotto" value={foot.armor} max={stats.maxArmor} status={foot.armor <= 0 ? 'crit' : 'neutral'} />
              <Bar label="Fiato" value={foot.stamina} max={stats.maxStamina} status={field.time < foot.stimUntil ? 'heat' : foot.stamina < 20 ? 'warn' : 'neutral'} />
            </ul>
          </div>
        </div>
        {foot.action.kind === 'heal' ? <p className="mt-2 text-label text-warn">Medicazione · {Math.max(0, Math.ceil(foot.action.until - field.time))} s</p> : null}
        {foot.action.kind === 'plate' ? <p className="mt-2 text-label text-warn">Piastra nel giubbotto…</p> : null}
      </div>
    </>
  )
}

const SLOT_KEYS: Array<{ key: number; item: ItemId }> = [
  { key: 4, item: 'grenade' },
  { key: 5, item: 'medkit' },
  { key: 6, item: 'plate' },
  { key: 7, item: 'stim' }
]

/** Una casella della cintura: tasto, foto e quanti ne restano. */
function QuickSlot({ keyLabel, item, active = false, count }: { keyLabel: number; item: ItemId; active?: boolean; count?: number }) {
  return (
    <li title={ITEMS[item].name} className={`quick-slot ${active ? 'quick-slot-active' : ''} ${count === 0 ? 'opacity-40' : ''}`}>
      <span className="num absolute left-1 top-0.5 text-meta text-fg-3">{keyLabel}</span>
      <img src={photoOf(item)} alt={ITEMS[item].name} className="h-full w-full object-contain p-1" />
      {count === undefined ? null : <span className="num absolute bottom-0 right-1 text-meta text-fg">{count}</span>}
    </li>
  )
}

/** L'arma impugnata, le munizioni e i tasti rapidi: dove stavano le armi del mech. */
export function PilotWeapon() {
  const foot = field.foot
  const weapon = FOOT_WEAPONS[foot.weapon]
  const loaded = loadedRounds()
  const reloading = foot.reloadUntil > 0
  const list = weaponsIn(foot.inventory)
  const count = (item: ItemId) => foot.inventory.slots.find((slot) => slot.item === item)?.count ?? 0
  return (
    <div className="hud-panel absolute bottom-4 right-4 w-[340px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-label text-fg">{weapon.name}</span>
        <span className="num text-meta text-fg-3">{weapon.automatic ? 'raffica' : weapon.ammo ? 'colpo singolo' : 'arma bianca'}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <img src={photoOf(foot.weapon)} alt="" className="h-[72px] w-[150px] object-contain" />
        <div className="text-right">
          <p className={`num text-[34px] leading-9 ${weapon.ammo && loaded === 0 ? 'text-crit' : 'text-fg'}`}>
            {weapon.ammo ? (reloading ? '—' : loaded) : '∞'}
            {weapon.ammo ? <span className="text-label text-fg-3"> / {foot.inventory.ammo[weapon.ammo]}</span> : null}
          </p>
          {reloading ? <p className="text-meta text-warn">Cambio caricatore…</p> : weapon.ammo ? <p className="text-meta text-fg-3">{AMMO_LABEL[weapon.ammo]}</p> : null}
        </div>
      </div>
      <ul className="mt-2 grid grid-cols-4 gap-1.5">
        {list.map((id: FootWeaponId) => (
          <QuickSlot key={id} keyLabel={FOOT_WEAPONS[id].slot} item={id} active={id === foot.weapon} />
        ))}
      </ul>
      <ul className="mt-1.5 grid grid-cols-4 gap-1.5">
        {SLOT_KEYS.map(({ key, item }) => (
          <QuickSlot key={item} keyLabel={key} item={item} count={count(item)} />
        ))}
      </ul>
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
  const loot = fleet.ride ? null : nearestLoot()
  const board = boardingHint()
  const climbing = hijack.climb
  return (
    <div className="absolute left-1/2 top-[60%] flex -translate-x-1/2 flex-col items-center gap-1">
      {climbing ? <div className="hud-banner">Arrampicata · {Math.round(((field.time - climbing.at) / Math.max(0.1, climbing.until - climbing.at)) * 100)}%</div> : null}
      {fleet.boarding ? <div className="hud-banner">{fleet.boarding.leaving ? 'Scendi' : 'Sali a bordo'} · {Math.min(100, Math.round(((field.time - fleet.boarding.at) / Math.max(0.1, fleet.boarding.until - fleet.boarding.at)) * 100))}%</div> : null}
      {!climbing && !fleet.boarding && !fleet.ride && board ? (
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

/** Impugnare o usare, e lasciare a terra. */
function BagActions({ item, label, disabled = false }: { item: ItemId; label: string; disabled?: boolean }) {
  const act = (run: (item: ItemId) => void) => () => {
    run(item)
    sound.uiClick()
  }
  return (
    <div className="mt-1.5 flex gap-2">
      <button type="button" className="btn" disabled={disabled} onClick={act(useItem)}>
        {label}
      </button>
      <button type="button" className="btn" onClick={act(dropItem)}>
        Lascia
      </button>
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
    <div className="hud-panel pointer-events-auto absolute left-1/2 top-[108px] z-10 max-h-[calc(100vh-130px)] w-[760px] -translate-x-1/2 overflow-y-auto" style={{ background: 'rgba(20, 20, 22, 0.96)' }}>
      <div className="flex items-baseline justify-between">
        <span className="text-label text-fg">
          Zaino di {foot.stats.name} <span className="text-fg-3">· {SPECIALTIES[foot.stats.specialty].name}, {KITS[foot.stats.kit]}</span>
        </span>
        <span className={`num text-meta ${weight > foot.stats.carry ? 'text-warn' : 'text-fg-3'}`}>
          {formatDecimal(weight)} kg di {foot.stats.carry} senza rallentare
        </span>
      </div>
      <span className="meter-track mt-2 block">
        <span className="meter-fill block" data-status={weight > foot.stats.carry ? 'warn' : 'neutral'} style={{ transform: `scaleX(${Math.min(1, weight / foot.stats.carry)})` }} />
      </span>
      <div className="mt-3 grid grid-cols-[1fr_1fr] gap-4">
        <section>
          <h3 className="hud-label">Armi</h3>
          <ul className="mt-1.5 space-y-2">
            {foot.inventory.slots.filter((slot) => slot.item in FOOT_WEAPONS).map((slot) => {
              const spec = FOOT_WEAPONS[slot.item as FootWeaponId]
              const held = foot.weapon === slot.item
              return (
                <li key={slot.item} className={`bag-card ${held ? 'bag-card-held' : ''}`}>
                  <img src={photoOf(slot.item)} alt="" className="h-[76px] w-full object-contain" />
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-label text-fg">{spec.name}</span>
                    <span className="num text-meta text-fg-3">{spec.ammo ? AMMO_LABEL[spec.ammo] : 'arma bianca'} · {formatDecimal(ITEMS[slot.item].weight)} kg</span>
                  </div>
                  <BagActions item={slot.item} label={held ? 'In pugno' : 'Impugna'} disabled={held} />
                </li>
              )
            })}
          </ul>
        </section>
        <section>
          <h3 className="hud-label">Dotazione</h3>
          <ul className="mt-1.5 space-y-2">
            {foot.inventory.slots.filter((slot) => !(slot.item in FOOT_WEAPONS)).map((slot) => (
              <li key={slot.item} className="bag-card grid grid-cols-[72px_1fr] gap-3">
                <img src={photoOf(slot.item)} alt="" className="h-[64px] w-[72px] self-center object-contain" />
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-label text-fg">{ITEMS[slot.item].name}</span>
                    <span className="num text-label text-fg">×{slot.count}</span>
                  </div>
                  <p className="mt-0.5 text-meta text-fg-3">{ITEMS[slot.item].hint}</p>
                  <BagActions item={slot.item} label={slot.item === 'grenade' ? 'Lancia' : 'Usa'} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(Object.keys(foot.inventory.ammo) as AmmoId[]).map((ammo) => (
          <Stat key={ammo} label={AMMO_LABEL[ammo]} value={`${foot.inventory.ammo[ammo]} colpi`} />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-6 gap-2 border-t border-line pt-3">
        <Stat label="Mira" value={`${Math.round((1 / foot.stats.aim) * 100)}`} />
        <Stat label="Mischia" value={`${Math.round(foot.stats.melee * 100)}`} />
        <Stat label="Passo" value={`${Math.round(foot.stats.speed * 100)}`} />
        <Stat label="Abbattuti" value={`${foot.record.kills}`} />
        <Stat label="Precisione" value={`${foot.record.shots > 0 ? Math.round((foot.record.hits / foot.record.shots) * 100) : 0}%`} />
        <Stat label="Percorsi" value={formatLength(foot.record.distance)} />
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
