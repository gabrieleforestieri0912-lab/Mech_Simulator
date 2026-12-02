import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_LOADOUTS, createDefaultBays } from '@/data/defaultBays'
import { ALL_MOUNTS, MOUNT_LABELS, getMountPositions, getPart, resolveLoadout } from '@/data/partsCatalog'
import { getBayLayout } from '@/data/bays'
import { computeBuildStats } from '@/lib/stats'
import { formatTime } from '@/lib/format'
import type {
  BayId,
  BayState,
  CameraMode,
  EquipSlot,
  Loadout,
  LogEntry,
  LogLevel,
  MountId,
  PartCategory,
  PaintScheme,
  Toast
} from '@/types/mecha'

const STORAGE_KEY = 'aegis.mechbay.builds.v1'
const MAX_LOGS = 48
const WEAPON_MOUNTS: MountId[] = ['leftShoulder', 'rightShoulder', 'leftHand', 'rightHand']

let logSequence = 10
let toastSequence = 1

function log(level: LogLevel, message: string): LogEntry {
  logSequence += 1
  return { id: logSequence, time: formatTime(), level, message }
}

function makeToast(level: LogLevel, message: string): Toast {
  toastSequence += 1
  return { id: toastSequence, level, message }
}

interface HangarStore {
  bays: BayState[]
  activeBay: BayId
  cameraMode: CameraMode
  inventoryCategory: PartCategory
  inventorySearch: string
  logs: LogEntry[]
  toast: Toast | null
  booted: boolean
  helpOpen: boolean

  setActiveBay: (id: BayId) => void
  setCameraMode: (mode: CameraMode) => void
  setInventoryCategory: (category: PartCategory) => void
  setInventorySearch: (search: string) => void
  setBooted: (booted: boolean) => void
  toggleHelp: () => void
  dismissToast: () => void

  equipPart: (bayId: BayId, partId: string, slot?: EquipSlot) => void
  unequipPart: (bayId: BayId, slot: EquipSlot) => void
  setPaint: (bayId: BayId, paint: PaintScheme) => void
  setCallsign: (bayId: BayId, callsign: string) => void
  resetBay: (bayId: BayId) => void

  toggleTestMode: (bayId?: BayId) => void
  toggleEngine: (bayId?: BayId) => void
  triggerFire: (bayId?: BayId) => void
  triggerStress: (bayId?: BayId) => void
  damageTarget: (bayId: BayId, damage: number) => void
  resetTarget: (bayId?: BayId) => void

  saveBuild: (bayId?: BayId) => void
  loadBuild: (bayId?: BayId) => void
  pushLog: (level: LogLevel, message: string) => void
}

function updateBay(bays: BayState[], bayId: BayId, updater: (bay: BayState) => BayState): BayState[] {
  return bays.map((bay) => (bay.id === bayId ? updater(bay) : bay))
}

function firstFreeMount(loadout: Loadout): MountId | null {
  const positions = getMountPositions(loadout)
  for (const id of WEAPON_MOUNTS) {
    if (positions[id].available && !loadout.weapons[id]) return id
  }
  return null
}

function isValidSlot(slot: EquipSlot): slot is MountId {
  return (WEAPON_MOUNTS as string[]).includes(slot)
}

const initialBays = createDefaultBays()

export const useHangarStore = create<HangarStore>()(
  persist(
    (set, get) => ({
      bays: initialBays,
      activeBay: 3,
      cameraMode: 'bay',
      inventoryCategory: 'weapon',
      inventorySearch: '',
      booted: false,
      helpOpen: false,
      toast: null,
      logs: [
        { id: 7, time: formatTime(), level: 'success', message: 'AEGIS FOUNDRY — kernel hangar online.' },
        { id: 8, time: formatTime(), level: 'info', message: '5 baie sincronizzate. Telemetria attiva.' },
        { id: 9, time: formatTime(), level: 'info', message: 'Arsenale caricato: 25 moduli certificati.' }
      ],

      setActiveBay: (id) => {
        const bay = getBayLayout(id)
        set((state) => {
          // Un solo collaudo alla volta: cambiando baia quello in corso si chiude.
          const interrupted = state.bays.some((entry) => entry.id !== id && entry.testMode)
          return {
            activeBay: id,
            cameraMode: 'bay',
            bays: state.bays.map((entry) => {
              if (entry.id === id || !entry.testMode) return entry
              return { ...entry, testMode: false, engineOn: false }
            }),
            logs: [
              ...(interrupted ? [log('warning', 'Collaudo interrotto: cambio postazione.')] : []),
              log('info', `Focus su ${bay.name} / ${bay.sector}.`),
              ...state.logs
            ].slice(0, MAX_LOGS)
          }
        })
      },

      setCameraMode: (mode) => {
        set({ cameraMode: mode })
        if (mode === 'overview') {
          set({ logs: [log('info', 'Vista panoramica hangar.'), ...get().logs].slice(0, MAX_LOGS) })
        }
      },

      setInventoryCategory: (category) => set({ inventoryCategory: category }),
      setInventorySearch: (search) => set({ inventorySearch: search }),
      setBooted: (booted) => set({ booted }),
      toggleHelp: () => set({ helpOpen: !get().helpOpen }),
      dismissToast: () => set({ toast: null }),

      equipPart: (bayId, partId, slot) => {
        const part = getPart(partId)
        const bay = get().bays.find((entry) => entry.id === bayId)
        if (!part || !bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Blocchi di sicurezza attivi: torna in modalità costruzione per modificare il mecha.') })
          return
        }

        let targetSlot: EquipSlot | null = null
        if (part.category === 'weapon') {
          const positions = getMountPositions(bay.loadout)
          if (slot && isValidSlot(slot)) {
            if (!positions[slot].available) {
              set({ toast: makeToast('critical', `${MOUNT_LABELS[slot].label}: hardpoint non disponibile.`) })
              return
            }
            targetSlot = slot
          } else {
            targetSlot = firstFreeMount(bay.loadout)
          }
          if (!targetSlot) {
            set({ toast: makeToast('warning', 'Nessun hardpoint libero. Smonta un\'arma per installarne un\'altra.') })
            return
          }
        } else {
          targetSlot = part.category
        }

        set((state) => ({
          bays: updateBay(state.bays, bayId, (current) => {
            const loadout = { ...current.loadout, weapons: { ...current.loadout.weapons } }
            if (part.category === 'chassis') loadout.chassisId = part.id
            if (part.category === 'legs') loadout.legsId = part.id
            if (part.category === 'arms') loadout.armsId = part.id
            if (part.category === 'reactor') loadout.reactorId = part.id
            if (part.category === 'weapon' && targetSlot && isValidSlot(targetSlot)) {
              loadout.weapons[targetSlot] = part.id
            }
            return {
              ...current,
              loadout,
              lastEquip: { slot: targetSlot ?? part.category, partId: part.id, tick: (current.lastEquip?.tick ?? 0) + 1 }
            }
          }),
          logs: [log('success', `${part.name} installato su ${String(targetSlot).toUpperCase()}.`), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('success', `${part.name} agganciato. Telemetria aggiornata.`)
        }))
      },

      unequipPart: (bayId, slot) => {
        const bay = get().bays.find((entry) => entry.id === bayId)
        if (!bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Impossibile smontare durante il test fisico.') })
          return
        }
        if (!isValidSlot(slot) && slot !== 'arms') {
          set({ toast: makeToast('warning', 'Gli slot primari non possono essere rimossi: installa un componente alternativo.') })
          return
        }

        set((state) => {
          const bays = updateBay(state.bays, bayId, (current) => {
            const weapons = { ...current.loadout.weapons }
            let armsId = current.loadout.armsId
            if (isValidSlot(slot)) {
              delete weapons[slot]
            } else if (slot === 'arms') {
              armsId = ''
              delete weapons.leftHand
              delete weapons.rightHand
            }
            return {
              ...current,
              loadout: { ...current.loadout, armsId, weapons },
              lastEquip: { slot, partId: '', tick: (current.lastEquip?.tick ?? 0) + 1 }
            }
          })
          const label = isValidSlot(slot) ? MOUNT_LABELS[slot].label : 'BRACCIA'
          return {
            bays,
            logs: [log('warning', `Componente rimosso da ${label}.`), ...state.logs].slice(0, MAX_LOGS),
            toast: makeToast('info', 'Componente smontato.')
          }
        })
      },

      setPaint: (bayId, paint) => {
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            loadout: { ...bay.loadout, paint }
          })),
          logs: [log('info', `Livrea aggiornata: ${paint.toUpperCase()}.`), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      setCallsign: (bayId, callsign) => {
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            loadout: { ...bay.loadout, callsign: callsign.slice(0, 20).toUpperCase() }
          }))
        }))
      },

      resetBay: (bayId) => {
        const defaults = DEFAULT_LOADOUTS[bayId]
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            loadout: { ...defaults, weapons: { ...defaults.weapons } },
            testMode: false,
            engineOn: false,
            targetHp: 1000,
            targetHitTick: 0,
            lastEquip: null
          })),
          logs: [log('warning', `Baia ${bayId}: configurazione di fabbrica ripristinata.`), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('info', 'Build di fabbrica ripristinata.')
        }))
      },

      toggleTestMode: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay) return
        const enabling = !bay.testMode
        const stats = computeBuildStats(bay.loadout)
        const layout = getBayLayout(id)

        set((state) => ({
          activeBay: id,
          cameraMode: 'bay',
          bays: state.bays.map((entry) => {
            if (entry.id === id) {
              return {
                ...entry,
                testMode: enabling,
                engineOn: false,
                targetHp: enabling ? 1000 : entry.targetHp,
                targetHitTick: 0,
                lastEquip: null
              }
            }
            return { ...entry, testMode: false, engineOn: false }
          }),
          logs: [
            log(
              enabling ? 'warning' : 'info',
              enabling
                ? `${layout.name}: barriere olografiche attive. Fisica Rapier innescata.`
                : `${layout.name}: test terminato. Mecha riportato in assetto statico.`
            ),
            ...state.logs
          ].slice(0, MAX_LOGS),
          toast: makeToast(
            enabling ? (stats.warnings.some((warning) => warning.severity === 'critical') ? 'critical' : 'warning') : 'info',
            enabling
              ? stats.warnings.some((warning) => warning.severity === 'critical')
                ? 'TEST AVVIATO — instabilità prevista. Verifica i parametri di build.'
                : 'TEST AVVIATO — vincoli fisici e balistici attivi.'
              : 'Modalità costruzione ripristinata.'
          )
        }))
      },

      toggleEngine: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'Attiva la modalità test per alimentare i motori.') })
          return
        }
        const next = !bay.engineOn
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, engineOn: next })),
          logs: [log(next ? 'success' : 'info', next ? 'Motori: gait procedurale attivo.' : 'Motori: regime minimo.'), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      triggerFire: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'Armamenti abilitati solo in modalità test.') })
          return
        }
        const weaponCount = Object.values(bay.loadout.weapons).filter(Boolean).length
        if (weaponCount === 0) {
          set({ toast: makeToast('warning', 'Nessun armamento installato.') })
          return
        }
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, fireTick: current.fireTick + 1 })),
          logs: [log('critical', `Ciclo di fuoco: ${weaponCount} armi. Rinculo applicato al telaio.`), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      triggerStress: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'Stress test disponibile solo in modalità test.') })
          return
        }
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, stressTick: current.stressTick + 1 })),
          logs: [log('critical', 'STRESS TEST — impatti cinematici simulati sul telaio.'), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('warning', 'Stress test in corso: impatti applicati.')
        }))
      },

      damageTarget: (bayId, damage) => {
        const bay = get().bays.find((entry) => entry.id === bayId)
        if (!bay) return
        const hp = Math.max(0, bay.targetHp - damage)
        set((state) => ({
          bays: updateBay(state.bays, bayId, (current) => ({
            ...current,
            targetHp: hp,
            targetHitTick: current.targetHitTick + 1
          })),
          logs:
            hp <= 0 && bay.targetHp > 0
              ? [log('success', 'BERSAGLIO NEUTRALIZZATO — corazza penetrata.'), ...state.logs].slice(0, MAX_LOGS)
              : state.logs
        }))
      },

      resetTarget: (bayId) => {
        const id = bayId ?? get().activeBay
        set((state) => ({
          bays: updateBay(state.bays, id, (bay) => ({ ...bay, targetHp: 1000, targetHitTick: 0 })),
          logs: [log('info', 'Bersaglio corazzato sostituito.'), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      saveBuild: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay) return
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY)
          const stored = raw ? (JSON.parse(raw) as Record<string, { loadout: Loadout; savedAt: string }>) : {}
          stored[String(id)] = { loadout: bay.loadout, savedAt: new Date().toISOString() }
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
          set({
            logs: [log('success', `Build ${bay.loadout.callsign} salvata in locale.`), ...get().logs].slice(0, MAX_LOGS),
            toast: makeToast('success', `Build ${bay.loadout.callsign} salvata.`)
          })
        } catch {
          set({ toast: makeToast('critical', 'Salvataggio locale non disponibile.') })
        }
      },

      loadBuild: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Termina il test prima di caricare una build.') })
          return
        }
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY)
          if (!raw) {
            set({ toast: makeToast('warning', 'Nessuna build salvata in locale.') })
            return
          }
          const stored = JSON.parse(raw) as Record<string, { loadout: Loadout; savedAt: string }>
          const entry = stored[String(id)]
          if (!entry) {
            set({ toast: makeToast('warning', `Nessuna build salvata per la baia ${id}.`) })
            return
          }
          const resolved = resolveLoadout(entry.loadout)
          if (!resolved.chassis || !resolved.legs || !resolved.reactor) {
            set({ toast: makeToast('critical', 'Build corrotta o incompatibile.') })
            return
          }
          set((state) => ({
            bays: updateBay(state.bays, id, (current) => ({
              ...current,
              loadout: {
                ...current.loadout,
                ...entry.loadout,
                weapons: { ...entry.loadout.weapons }
              },
              lastEquip: null
            })),
            logs: [log('success', `Build ${entry.loadout.callsign} caricata da localStorage.`), ...state.logs].slice(0, MAX_LOGS),
            toast: makeToast('success', 'Build ripristinata.')
          }))
        } catch {
          set({ toast: makeToast('critical', 'Errore di lettura della build locale.') })
        }
      },

      pushLog: (level, message) => {
        set((state) => ({ logs: [log(level, message), ...state.logs].slice(0, MAX_LOGS) }))
      }
    }),
    {
      name: 'aegis-hangar-state-v1',
      version: 1,
      partialize: (state) => ({ bays: state.bays, activeBay: state.activeBay }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<HangarStore> | undefined
        if (!saved?.bays?.length) return current
        const activeBay = ([1, 2, 3, 4, 5] as BayId[]).includes(saved.activeBay as BayId)
          ? (saved.activeBay as BayId)
          : current.activeBay
        const bays = current.bays.map((bay) => {
          const savedBay = saved.bays?.find((entry) => entry.id === bay.id)
          if (!savedBay) return bay
          return {
            ...bay,
            ...savedBay,
            loadout: {
              ...bay.loadout,
              ...savedBay.loadout,
              weapons: { ...savedBay.loadout.weapons }
            },
            testMode: false,
            engineOn: false,
            fireTick: 0,
            stressTick: 0,
            targetHp: 1000,
            targetHitTick: 0,
            lastEquip: null
          }
        })
        return { ...current, ...saved, bays, activeBay, toast: null, booted: false, helpOpen: false }
      }
    }
  )
)

/** Piccoli selettori condivisi per evitare subscription inutili nei componenti. */
export function useActiveBay(): BayState {
  return useHangarStore((state) => state.bays[state.activeBay - 1] ?? state.bays[2])
}

export function getWeaponMounts(loadout: Loadout): MountId[] {
  const positions = getMountPositions(loadout)
  return ALL_MOUNTS.filter((id) => positions[id].available && Boolean(loadout.weapons[id]))
}
