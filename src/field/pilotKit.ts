import { getPilot, type PilotProfile } from '@/data/crew'

/* ============================================================================
 * Il corredo del pilota a piedi
 * Cosa porta addosso chi lascia il mech: armi da fanteria, munizioni, granate,
 * kit medici e piastre per il giubbotto. Qui ci sono solo i dati e i conti
 * (statistiche dal livello e dalla specialità, peso, cosa si può raccogliere);
 * l'uso in combattimento sta in `infantry.ts`.
 * Distanze in unità della scena (1 = 3,3 m), danni nelle unità dei mech: un
 * colpo di carabina fa 9, quanto basta a un soldato e quasi niente a un mech.
 * ========================================================================== */

export type FootWeaponId = 'carbine' | 'shotgun' | 'pistol' | 'knife'
export type AmmoId = 'rifle' | 'pistol' | 'shells'
export type ItemId = FootWeaponId | 'grenade' | 'medkit' | 'plate' | 'stim'

export interface FootWeapon {
  id: FootWeaponId
  name: string
  /** Slot sui tasti numerici quando la si impugna. */
  slot: 1 | 2 | 3
  ammo: AmmoId | null
  /** Danno per proiettile o per fendente, unità dei mech. */
  damage: number
  /** Colpi al secondo. */
  rate: number
  magazine: number
  reload: number
  /** Velocità del proiettile, unità al secondo. */
  speed: number
  /** Dispersione, radianti, da fermi e senza mirare. */
  spread: number
  pellets: number
  /** Raffica tenendo premuto; altrimenti un colpo per clic. */
  automatic: boolean
  /** Portata del fendente, unità (solo armi bianche). */
  reach: number
  color: string
  /** Peso, kg. */
  weight: number
}

export const FOOT_WEAPONS: Record<FootWeaponId, FootWeapon> = {
  carbine: { id: 'carbine', name: "Carabina d'assalto", slot: 1, ammo: 'rifle', damage: 9, rate: 10, magazine: 30, reload: 2.4, speed: 240, spread: 0.006, pellets: 1, automatic: true, reach: 0, color: '#fde68a', weight: 3.4 },
  shotgun: { id: 'shotgun', name: 'Fucile a pompa', slot: 1, ammo: 'shells', damage: 7, rate: 1.4, magazine: 7, reload: 3.6, speed: 180, spread: 0.045, pellets: 8, automatic: false, reach: 0, color: '#fdba74', weight: 3.6 },
  pistol: { id: 'pistol', name: "Pistola d'ordinanza", slot: 2, ammo: 'pistol', damage: 11, rate: 4, magazine: 15, reload: 1.6, speed: 200, spread: 0.011, pellets: 1, automatic: false, reach: 0, color: '#fef3c7', weight: 0.9 },
  knife: { id: 'knife', name: 'Coltello da combattimento', slot: 3, ammo: null, damage: 34, rate: 1.8, magazine: 0, reload: 0, speed: 0, spread: 0, pellets: 0, automatic: false, reach: 0.55, color: '#e5e7eb', weight: 0.3 }
}

/** Secondi per cambiare il caricatore: il tempo dell'arma, accorciato dalla manualità di chi la tiene. */
export function reloadSeconds(weapon: FootWeapon, stats: Pick<FootStats, 'handling'>): number {
  return weapon.reload / stats.handling
}

export const AMMO_LABEL: Record<AmmoId, string> = { rifle: '5,56 mm', pistol: '9 mm', shells: 'cartucce cal. 12' }
/** Peso di un colpo, kg: si porta quello che si regge. */
const AMMO_WEIGHT: Record<AmmoId, number> = { rifle: 0.012, pistol: 0.008, shells: 0.045 }

export interface ItemSpec {
  id: ItemId
  name: string
  hint: string
  weight: number
  /** Quanti se ne portano al massimo. */
  stack: number
}

export const ITEMS: Record<ItemId, ItemSpec> = {
  carbine: { id: 'carbine', name: FOOT_WEAPONS.carbine.name, hint: 'Automatica, 30 colpi da 5,56 mm. Precisa fino a 200 m.', weight: FOOT_WEAPONS.carbine.weight, stack: 1 },
  shotgun: { id: 'shotgun', name: FOOT_WEAPONS.shotgun.name, hint: 'Otto pallettoni a colpo: devastante sotto i 20 m, inutile oltre.', weight: FOOT_WEAPONS.shotgun.weight, stack: 1 },
  pistol: { id: 'pistol', name: FOOT_WEAPONS.pistol.name, hint: 'Semiautomatica, 15 colpi da 9 mm. Si estrae in un attimo.', weight: FOOT_WEAPONS.pistol.weight, stack: 1 },
  knife: { id: 'knife', name: FOOT_WEAPONS.knife.name, hint: 'Per il corpo a corpo: silenzioso, non si scarica mai.', weight: FOOT_WEAPONS.knife.weight, stack: 1 },
  grenade: { id: 'grenade', name: 'Granata a frammentazione', hint: 'Si lancia lungo lo sguardo e scoppia dove tocca. Raggio 6 m: non lanciarla ai tuoi piedi.', weight: 0.4, stack: 4 },
  medkit: { id: 'medkit', name: 'Kit medico', hint: 'Bende emostatiche e antidolorifico: +45 di salute in quattro secondi, da fermi.', weight: 0.6, stack: 3 },
  plate: { id: 'plate', name: 'Piastra balistica', hint: 'Si infila nel giubbotto: riporta la protezione al massimo.', weight: 2.5, stack: 2 },
  stim: { id: 'stim', name: 'Stimolante', hint: 'Fiato pieno e passo più rapido per venti secondi.', weight: 0.1, stack: 2 }
}

export interface FootStats {
  pilotId: string
  name: string
  callsign: string
  level: number
  specialty: PilotProfile['specialty']
  kit: NonNullable<PilotProfile['kit']>
  /** Salute massima, punti. */
  maxHp: number
  /** Protezione massima del giubbotto, punti, e quota di danno che assorbe. */
  maxArmor: number
  armorShare: number
  /** Fiato per la corsa, punti; consumo e recupero al secondo. */
  maxStamina: number
  /** Moltiplicatori: dispersione (minore è meglio), danno corpo a corpo, velocità di corsa, ricarica. */
  aim: number
  melee: number
  speed: number
  handling: number
  /** Carico che si porta senza rallentare, kg. */
  carry: number
}

/** Le statistiche a piedi di un pilota, dal livello, dalla specialità e da cosa indossa. */
export function footStats(pilotId: string, level: number): FootStats {
  const profile = getPilot(pilotId)
  const kit = profile?.kit ?? 'tuta'
  const specialty = profile?.specialty ?? 'assalto'
  const grade = Math.max(0, level - 1)
  const stats: FootStats = {
    pilotId,
    name: profile?.name ?? 'Pilota',
    callsign: profile?.callsign ?? '—',
    level,
    specialty,
    kit,
    maxHp: 100 + grade * 6,
    maxArmor: 40,
    armorShare: 0.55,
    maxStamina: 100 + grade * 5,
    aim: Math.max(0.55, 1 - grade * 0.05),
    melee: 1 + grade * 0.05,
    speed: 1,
    handling: 1 + grade * 0.04,
    carry: 22
  }
  if (specialty === 'assalto') stats.melee += 0.25
  if (specialty === 'difesa') {
    stats.maxArmor += 20
    stats.maxHp += 15
  }
  if (specialty === 'ricognizione') {
    stats.aim *= 0.8
    stats.speed += 0.08
  }
  if (specialty === 'tecnico') stats.handling += 0.25
  if (kit === 'corazza') {
    // Fanteria pesante: protezione vera, a prezzo del passo.
    stats.maxArmor += 80
    stats.armorShare = 0.7
    stats.speed -= 0.1
    stats.carry += 14
  }
  if (kit === 'androide') {
    // Nessun fiato da perdere e un telaio che regge più di un corpo.
    stats.maxHp += 60
    stats.maxStamina += 80
    stats.aim *= 0.85
    stats.melee += 0.3
  }
  return stats
}

export interface InventorySlot {
  item: ItemId
  count: number
}

export interface Inventory {
  slots: InventorySlot[]
  ammo: Record<AmmoId, number>
  /** Colpi nel caricatore di ogni arma che lo ha. */
  loaded: Partial<Record<FootWeaponId, number>>
}

/** Ciò che ogni pilota ha nel sedile eiettabile: carabina, pistola, coltello e il minimo per tornare. */
export function startingInventory(): Inventory {
  return {
    slots: [
      { item: 'carbine', count: 1 },
      { item: 'pistol', count: 1 },
      { item: 'knife', count: 1 },
      { item: 'grenade', count: 3 },
      { item: 'medkit', count: 2 },
      { item: 'plate', count: 1 },
      { item: 'stim', count: 1 }
    ],
    ammo: { rifle: 150, pistol: 45, shells: 0 },
    loaded: { carbine: 30, pistol: 15, shotgun: 0 }
  }
}

export function countOf(inventory: Inventory, item: ItemId): number {
  return inventory.slots.find((slot) => slot.item === item)?.count ?? 0
}

export function hasItem(inventory: Inventory, item: ItemId): boolean {
  return countOf(inventory, item) > 0
}

/** Aggiunge `count` pezzi fin dove arriva la pila; restituisce quanti ne sono entrati. */
export function addItem(inventory: Inventory, item: ItemId, count = 1): number {
  const slot = inventory.slots.find((entry) => entry.item === item)
  const room = ITEMS[item].stack - (slot?.count ?? 0)
  const taken = Math.max(0, Math.min(room, count))
  if (taken === 0) return 0
  if (slot) slot.count += taken
  else inventory.slots.push({ item, count: taken })
  return taken
}

export function removeItem(inventory: Inventory, item: ItemId, count = 1): boolean {
  const slot = inventory.slots.find((entry) => entry.item === item)
  if (!slot || slot.count < count) return false
  slot.count -= count
  if (slot.count === 0) inventory.slots = inventory.slots.filter((entry) => entry !== slot)
  return true
}

/** Peso portato, kg: armi, oggetti e munizioni, compresi i colpi nei caricatori. */
export function carriedWeight(inventory: Inventory): number {
  let total = 0
  for (const slot of inventory.slots) total += ITEMS[slot.item].weight * slot.count
  for (const ammo of Object.keys(inventory.ammo) as AmmoId[]) total += inventory.ammo[ammo] * AMMO_WEIGHT[ammo]
  return total
}

/** Le armi da impugnare, in ordine di tasto. */
export function weaponsIn(inventory: Inventory): FootWeaponId[] {
  return (Object.keys(FOOT_WEAPONS) as FootWeaponId[]).filter((id) => hasItem(inventory, id)).sort((a, b) => FOOT_WEAPONS[a].slot - FOOT_WEAPONS[b].slot)
}

/** Un bottino a terra: quello che lascia un nemico caduto, o una cassa. */
export interface Loot {
  id: number
  x: number
  z: number
  items: InventorySlot[]
  ammo: Partial<Record<AmmoId, number>>
  label: string
  taken: boolean
}

let lootSequence = 0

export function makeLoot(x: number, z: number, label: string, items: InventorySlot[], ammo: Partial<Record<AmmoId, number>>): Loot {
  lootSequence += 1
  return { id: lootSequence, x, z, items, ammo, label, taken: false }
}

/** Raccoglie quello che entra nello zaino; restituisce cosa si è preso, in parole. */
export function takeLoot(inventory: Inventory, loot: Loot): string[] {
  const got: string[] = []
  for (const entry of loot.items) {
    const taken = addItem(inventory, entry.item, entry.count)
    if (taken > 0) got.push(taken > 1 ? `${taken} × ${ITEMS[entry.item].name}` : ITEMS[entry.item].name)
    entry.count -= taken
  }
  loot.items = loot.items.filter((entry) => entry.count > 0)
  for (const ammo of Object.keys(loot.ammo) as AmmoId[]) {
    const count = loot.ammo[ammo] ?? 0
    if (count <= 0) continue
    inventory.ammo[ammo] += count
    got.push(`${count} colpi ${AMMO_LABEL[ammo]}`)
    loot.ammo[ammo] = 0
  }
  loot.taken = loot.items.length === 0
  return got
}
