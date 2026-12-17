import { getPart } from '@/data/partsCatalog'
import type { MissionReport } from '@/field/fieldState'
import type { Loadout, MountId } from '@/types/mecha'
import { MATERIAL_IDS, billOf, emptyBill, laborHours, type Bill } from './production'

/* ============================================================================
 * Usura, riparazione e riciclo
 * Dopo una missione ogni pezzo del mech ha una salute da 0 a 1. L'officina
 * ripara quello che si può riparare, sostituisce quello che è distrutto e
 * ricicla i rottami; un mech messo troppo male si rottama tutto.
 * ========================================================================== */

/** I pezzi che si usurano: i quattro moduli del telaio e le armi, per attacco. */
export type WearKey = 'chassis' | 'legs' | 'arms' | 'reactor' | 'electronics' | MountId

/** Sotto questa salute un pezzo non si ripara: si ricicla e si sostituisce. */
export const SCRAP_LIMIT = 0.15
/** Sopra questa salute un pezzo è come nuovo e non entra nel preventivo. */
export const INTACT = 0.98
/** Quota dei materiali di un pezzo che serve a ripararlo del tutto. */
const REPAIR_MATERIAL_SHARE = 0.55
/** Quota delle ore di produzione che serve a ripararlo del tutto. */
const REPAIR_LABOR_SHARE = 0.7
/** Ore per montare un pezzo preso dal magazzino. */
const FIT_HOURS = 2
/** Materiali che tornano riciclando un rottame, come quota della distinta. */
const RECYCLE_SHARE = 0.3

const CORE_KEYS = ['chassis', 'legs', 'arms', 'reactor', 'electronics'] as const

export const WEAR_LABEL: Record<(typeof CORE_KEYS)[number], string> = {
  chassis: 'Scafo e serbatoio',
  legs: 'Gambe',
  arms: 'Braccia',
  reactor: 'Reattore',
  electronics: 'Elettronica'
}

/** Id del pezzo montato in quella posizione, se c'è. */
export function partAt(loadout: Loadout, key: WearKey): string | null {
  if (key === 'chassis') return loadout.chassisId
  if (key === 'legs') return loadout.legsId
  if (key === 'arms') return loadout.armsId
  if (key === 'reactor') return loadout.reactorId
  if (key === 'electronics') return loadout.electronicsId ?? null
  return loadout.weapons[key] ?? null
}

/** Tutte le posizioni occupate del mech. */
export function wearKeys(loadout: Loadout): WearKey[] {
  const weapons = (Object.keys(loadout.weapons) as MountId[]).filter((mount) => loadout.weapons[mount])
  return [...CORE_KEYS, ...weapons]
}

/**
 * Salute dei pezzi a fine missione. Il serbatoio sta nello scafo, il nucleo è
 * il reattore; le armi hanno la loro salute.
 */
export function wearFromReport(report: MissionReport, loadout: Loadout): Partial<Record<WearKey, number>> {
  const parts: Partial<Record<WearKey, number>> = {
    chassis: Math.min(report.zones.structure, report.zones.tank),
    reactor: report.zones.core,
    // Schede e sensori stanno fra nucleo e scafo: soffrono il peggiore dei due.
    electronics: Math.min(report.zones.core, report.zones.structure),
    legs: report.zones.legs,
    arms: report.zones.arms
  }
  for (const key of wearKeys(loadout)) {
    if (key in report.weaponHealth) parts[key] = report.weaponHealth[key as MountId] ?? 1
  }
  return parts
}

export function isWorn(parts: Partial<Record<WearKey, number>>): boolean {
  return Object.values(parts).some((health) => (health ?? 1) < INTACT)
}

export interface RepairLine {
  key: WearKey
  partId: string
  name: string
  health: number
  /** Riparare il pezzo, oppure riciclarlo e montarne un altro. */
  action: 'repair' | 'replace'
  /** Il ricambio viene dal magazzino invece che dalla produzione. */
  fromStock: boolean
  materials: Bill
  hours: number
  /** Materiali recuperati riciclando il rottame. */
  recycled: Bill
}

export interface RepairPlan {
  lines: RepairLine[]
  materials: Bill
  recycled: Bill
  hours: number
}

function scaled(bill: Bill, factor: number): Bill {
  const next = emptyBill()
  for (const id of MATERIAL_IDS) next[id] = bill[id] * factor
  return next
}

function sum(a: Bill, b: Bill): Bill {
  const next = emptyBill()
  for (const id of MATERIAL_IDS) next[id] = a[id] + b[id]
  return next
}

/**
 * Preventivo dell'officina: per ogni pezzo usurato riparazione proporzionale al
 * danno, oppure riciclo e ricambio. Con `rebuild` tutti i pezzi sono da rifare
 * e non c'è nulla da riciclare: è il mech ricostruito da zero.
 */
export function planRepair(loadout: Loadout, parts: Partial<Record<WearKey, number>>, stock: Record<string, number>, rebuild = false): RepairPlan {
  const lines: RepairLine[] = []
  const left = { ...stock }
  for (const key of wearKeys(loadout)) {
    const partId = partAt(loadout, key)
    const part = partId ? getPart(partId) : undefined
    if (!partId || !part) continue
    const health = rebuild ? 0 : (parts[key] ?? 1)
    if (health >= INTACT) continue
    const bill = billOf(part)
    if (health > SCRAP_LIMIT) {
      const damage = 1 - health
      lines.push({
        key,
        partId,
        name: part.name,
        health,
        action: 'repair',
        fromStock: false,
        materials: scaled(bill, damage * REPAIR_MATERIAL_SHARE),
        hours: Math.max(1, Math.round(laborHours(part) * damage * REPAIR_LABOR_SHARE)),
        recycled: emptyBill()
      })
      continue
    }
    const fromStock = (left[partId] ?? 0) > 0
    if (fromStock) left[partId] -= 1
    lines.push({
      key,
      partId,
      name: part.name,
      health,
      action: 'replace',
      fromStock,
      materials: fromStock ? emptyBill() : bill,
      hours: fromStock ? FIT_HOURS : laborHours(part),
      recycled: rebuild ? emptyBill() : scaled(bill, RECYCLE_SHARE)
    })
  }
  return {
    lines,
    materials: lines.reduce((total, line) => sum(total, line.materials), emptyBill()),
    recycled: lines.reduce((total, line) => sum(total, line.recycled), emptyBill()),
    hours: lines.reduce((total, line) => total + line.hours, 0)
  }
}

/** Materiali recuperati rottamando l'intero mech: più è sano un pezzo, più rende. */
export function scrapYield(loadout: Loadout, parts: Partial<Record<WearKey, number>>): Bill {
  let total = emptyBill()
  for (const key of wearKeys(loadout)) {
    const partId = partAt(loadout, key)
    const part = partId ? getPart(partId) : undefined
    if (!part) continue
    const health = parts[key] ?? 1
    total = sum(total, scaled(billOf(part), RECYCLE_SHARE * (0.4 + 0.6 * health)))
  }
  return total
}
