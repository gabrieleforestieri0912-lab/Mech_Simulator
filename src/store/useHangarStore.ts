// Per primo: registra i pezzi importati, che i mech salvati possono avere addosso.
import './useProgettiStore'
import { senzaProgettiPersi } from '@/data/progetti'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { DEFAULT_LOADOUTS, createDefaultBays, startingBays } from '@/data/defaultBays'
import { ALL_MOUNTS, ALL_PARTS, MOUNT_LABELS, fitsMount, getMountAvailability, getPart, installBan, mountSize, partClass, resolveLoadout, normalizeLoadout, weaponSize } from '@/data/partsCatalog'
import { BAY_LAYOUTS, DEFAULT_BAY, START_BAY, getBayLayout, isBayId } from '@/data/bays'
import { computeBuildStats } from '@/lib/stats'
import { formatTime } from '@/lib/format'
import { PAINT_SCHEMES } from '@/lib/palette'
import { memoriaProtetta, mettiDaParte } from '@/lib/guardiaSalvataggi'
import { CHIAVI, VERSIONI, campiBuoni, eTesto, migra, voci } from '@/lib/statoSalvato'
import type {
  WeaponPart,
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
  /** La scheda del mecha della baia attiva è aperta. */
  dossierOpen: boolean

  setActiveBay: (id: BayId) => void
  setCameraMode: (mode: CameraMode) => void
  setInventoryCategory: (category: PartCategory) => void
  setInventorySearch: (search: string) => void
  setBooted: (booted: boolean) => void
  toggleHelp: () => void
  toggleDossier: () => void
  dismissToast: () => void

  equipPart: (bayId: BayId, partId: string, slot?: EquipSlot) => void
  unequipPart: (bayId: BayId, slot: EquipSlot) => void
  setPaint: (bayId: BayId, paint: PaintScheme) => void
  setCallsign: (bayId: BayId, callsign: string) => void
  resetBay: (bayId: BayId) => void
  /** Monta un mech completo nella baia: un acquisto dal catalogo appena consegnato. */
  installLoadout: (bayId: BayId, loadout: Loadout) => void

  toggleTestMode: (bayId?: BayId) => void
  toggleEngine: (bayId?: BayId) => void
  triggerFire: (bayId?: BayId) => void
  triggerStress: (bayId?: BayId) => void
  damageTarget: (bayId: BayId, damage: number) => void
  resetTarget: (bayId?: BayId) => void

  saveBuild: (bayId?: BayId) => void
  loadBuild: (bayId?: BayId) => void
  pushLog: (level: LogLevel, message: string) => void
  /** Messaggio a schermo e nel registro insieme. */
  notify: (level: LogLevel, message: string) => void
}

function updateBay(bays: BayState[], bayId: BayId, updater: (bay: BayState) => BayState): BayState[] {
  return bays.map((bay) => (bay.id === bayId ? updater(bay) : bay))
}

/** Il primo attacco libero; con un'arma, il primo libero in cui ci sta. */
export function firstFreeMount(loadout: Loadout, weapon?: WeaponPart): MountId | null {
  const available = getMountAvailability(loadout)
  for (const id of WEAPON_MOUNTS) {
    if (available[id] && !loadout.weapons[id] && (!weapon || fitsMount(loadout, id, weapon))) return id
  }
  return null
}

/** Taglie al maschile per gli attacchi, al femminile per le armi. */
const SIZE_LABEL = { light: 'leggero', medium: 'medio', heavy: 'pesante' } as const
const WEAPON_SIZE_LABEL = { light: 'leggera', medium: 'media', heavy: 'pesante' } as const

function isValidSlot(slot: EquipSlot): slot is MountId {
  return (WEAPON_MOUNTS as string[]).includes(slot)
}

/** Segna un'officina nata con un solo mech. Si scrive prima dell'hangar: un primo avvio interrotto non ne regala altri cinque. */
const NATA_NUOVA = 'mechsim.officina-nuova.v1'
if (globalThis.localStorage && localStorage.getItem(CHIAVI.hangar) === null) localStorage.setItem(NATA_NUOVA, '1')
/** L'hangar viene da una versione che dava sei mech: se manca solo l'azienda, restano tutti. */
export const hangarGiaSalvato = globalThis.localStorage != null && localStorage.getItem(NATA_NUOVA) === null

const initialBays = hangarGiaSalvato ? createDefaultBays() : startingBays()

export const useHangarStore = create<HangarStore>()(
  persist(
    (set, get) => ({
      bays: initialBays,
      activeBay: START_BAY,
      cameraMode: 'overview',
      inventoryCategory: 'weapon',
      inventorySearch: '',
      booted: false,
      helpOpen: false,
      dossierOpen: false,
      toast: null,
      logs: [
        { id: 8, time: formatTime(), level: 'info', message: `${BAY_LAYOUTS.length} baie pronte, ${ALL_PARTS.length} moduli a catalogo` }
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
              ...(interrupted ? [log('warning', 'Collaudo interrotto per il cambio di baia')] : []),
              log('info', `${bay.name} selezionata`),
              ...state.logs
            ].slice(0, MAX_LOGS)
          }
        })
      },

      setCameraMode: (mode) => {
        set({ cameraMode: mode })
        if (mode !== 'bay') {
          set({ logs: [log('info', mode === 'station' ? 'Vista dell\'intera stazione' : 'Vista panoramica'), ...get().logs].slice(0, MAX_LOGS) })
        }
      },

      setInventoryCategory: (category) => set({ inventoryCategory: category }),
      setInventorySearch: (search) => set({ inventorySearch: search }),
      setBooted: (booted) => set({ booted }),
      toggleHelp: () => {
        if (document.pointerLockElement) document.exitPointerLock()
        set({ helpOpen: !get().helpOpen })
      },
      // Durante un collaudo la scheda non si apre: la scena deve continuare a girare.
      toggleDossier: () => {
        const state = get()
        if (!state.dossierOpen && state.bays[state.activeBay - 1]?.testMode) {
          set({ toast: makeToast('warning', 'Termina il collaudo per aprire la scheda') })
          return
        }
        set({ dossierOpen: !state.dossierOpen })
      },
      dismissToast: () => set({ toast: null }),

      equipPart: (bayId, partId, slot) => {
        const part = getPart(partId)
        const bay = get().bays.find((entry) => entry.id === bayId)
        if (!part || !bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Termina il collaudo per modificare il mech') })
          return
        }
        if (partClass(part) !== getBayLayout(bayId).mechClass) {
          const titan = partClass(part) === 'titan'
          set({ toast: makeToast('warning', titan ? `${part.name} è un modulo Titan e si monta solo nella baia Titan` : `${part.name} è un modulo standard, la baia Titan accetta solo moduli Titan`) })
          return
        }

        const ban = installBan(bay.loadout, part)
        if (ban) {
          set({ toast: makeToast('warning', ban) })
          return
        }

        let targetSlot: EquipSlot | null = null
        if (part.category === 'weapon') {
          if (slot && isValidSlot(slot)) {
            if (!getMountAvailability(bay.loadout)[slot]) {
              set({ toast: makeToast('critical', `${MOUNT_LABELS[slot].label}: hardpoint non disponibile`) })
              return
            }
            if (!fitsMount(bay.loadout, slot, part)) {
              set({ toast: makeToast('warning', `${part.name} è un'arma ${WEAPON_SIZE_LABEL[weaponSize(part)]}: ${MOUNT_LABELS[slot].label.toLowerCase()} è un attacco ${SIZE_LABEL[mountSize(bay.loadout, slot)]}`) })
              return
            }
            targetSlot = slot
          } else {
            targetSlot = firstFreeMount(bay.loadout, part)
          }
          if (!targetSlot) {
            set({ toast: makeToast('warning', firstFreeMount(bay.loadout) ? `${part.name} non ci sta negli attacchi liberi: serve un attacco ${SIZE_LABEL[weaponSize(part)]}` : 'Nessun hardpoint libero, smonta prima un\'arma') })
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
            if (part.category === 'electronics') loadout.electronicsId = part.id
            if (part.category === 'weapon' && targetSlot && isValidSlot(targetSlot)) {
              loadout.weapons[targetSlot] = part.id
            }
            return {
              ...current,
              loadout,
              lastEquip: { slot: targetSlot ?? part.category, partId: part.id, tick: (current.lastEquip?.tick ?? 0) + 1 }
            }
          }),
          logs: [log('success', `${part.name} installato${targetSlot && isValidSlot(targetSlot) ? ` su ${MOUNT_LABELS[targetSlot].label.toLowerCase()}` : ''}`), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('success', `${part.name} installato`)
        }))
      },

      unequipPart: (bayId, slot) => {
        const bay = get().bays.find((entry) => entry.id === bayId)
        if (!bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Non si può smontare durante il collaudo') })
          return
        }
        if (!isValidSlot(slot) && slot !== 'arms') {
          set({ toast: makeToast('warning', 'Telaio, gambe e reattore non si rimuovono: installa un altro modulo al loro posto') })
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
          const label = isValidSlot(slot) ? MOUNT_LABELS[slot].label.toLowerCase() : 'braccia'
          return {
            bays,
            logs: [log('warning', `Modulo smontato: ${label}`), ...state.logs].slice(0, MAX_LOGS),
            toast: makeToast('info', 'Modulo smontato')
          }
        })
      },

      setPaint: (bayId, paint) => {
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            loadout: { ...bay.loadout, paint }
          })),
          logs: [log('info', `Livrea: ${PAINT_SCHEMES[paint].name.toLowerCase()}`), ...state.logs].slice(0, MAX_LOGS)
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

      installLoadout: (bayId, loadout) => {
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            loadout: { ...loadout, weapons: { ...loadout.weapons } },
            testMode: false,
            engineOn: false,
            targetHp: 1000,
            targetHitTick: 0,
            lastEquip: null
          }))
        }))
      },

      resetBay: (bayId) => {
        const defaults = DEFAULT_LOADOUTS[bayId]
        set((state) => ({
          bays: updateBay(state.bays, bayId, (bay) => ({
            ...bay,
            // La livrea è un lavoro d'officina a pagamento: il ripristino non la cambia.
            loadout: { ...defaults, weapons: { ...defaults.weapons }, paint: bay.loadout.paint },
            testMode: false,
            engineOn: false,
            targetHp: 1000,
            targetHitTick: 0,
            lastEquip: null
          })),
          logs: [log('warning', `${getBayLayout(bayId).name} riportata alla configurazione di fabbrica`), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('info', 'Configurazione di fabbrica ripristinata')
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
          dossierOpen: false,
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
                ? `${layout.name}: collaudo avviato`
                : `${layout.name}: collaudo terminato`
            ),
            ...state.logs
          ].slice(0, MAX_LOGS),
          toast: makeToast(
            enabling ? (stats.warnings.some((warning) => warning.severity === 'critical') ? 'critical' : 'warning') : 'info',
            enabling
              ? stats.warnings.some((warning) => warning.severity === 'critical')
                ? 'Collaudo avviato, la build ha avvisi critici'
                : 'Collaudo avviato'
              : 'Collaudo terminato'
          )
        }))
      },

      toggleEngine: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'I motori si avviano solo in collaudo') })
          return
        }
        const next = !bay.engineOn
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, engineOn: next })),
          logs: [log(next ? 'success' : 'info', next ? 'Motori in marcia sul posto' : 'Motori al minimo'), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      triggerFire: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'Le armi sparano solo in collaudo') })
          return
        }
        const weaponCount = Object.values(bay.loadout.weapons).filter(Boolean).length
        if (weaponCount === 0) {
          set({ toast: makeToast('warning', 'Nessuna arma installata') })
          return
        }
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, fireTick: current.fireTick + 1 })),
          logs: [log('critical', `Fuoco, armi in linea: ${weaponCount}`), ...state.logs].slice(0, MAX_LOGS)
        }))
      },

      triggerStress: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay?.testMode) {
          set({ toast: makeToast('warning', 'Lo stress test si avvia solo in collaudo') })
          return
        }
        set((state) => ({
          bays: updateBay(state.bays, id, (current) => ({ ...current, stressTick: current.stressTick + 1 })),
          logs: [log('critical', 'Stress test: urti applicati al telaio'), ...state.logs].slice(0, MAX_LOGS),
          toast: makeToast('warning', 'Stress test avviato')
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
              ? [log('success', 'Bersaglio distrutto'), ...state.logs].slice(0, MAX_LOGS)
              : state.logs
        }))
      },

      resetTarget: (bayId) => {
        const id = bayId ?? get().activeBay
        set((state) => ({
          bays: updateBay(state.bays, id, (bay) => ({ ...bay, targetHp: 1000, targetHitTick: 0 })),
          logs: [log('info', 'Bersaglio sostituito'), ...state.logs].slice(0, MAX_LOGS)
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
            logs: [log('success', `Build ${bay.loadout.callsign} salvata`), ...get().logs].slice(0, MAX_LOGS),
            toast: makeToast('success', `Build ${bay.loadout.callsign} salvata`)
          })
        } catch {
          set({ toast: makeToast('critical', 'Salvataggio non disponibile') })
        }
      },

      loadBuild: (bayId) => {
        const id = bayId ?? get().activeBay
        const bay = get().bays.find((entry) => entry.id === id)
        if (!bay) return
        if (bay.testMode) {
          set({ toast: makeToast('warning', 'Termina il collaudo prima di caricare una build') })
          return
        }
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY)
          if (!raw) {
            set({ toast: makeToast('warning', 'Nessuna build salvata') })
            return
          }
          const stored = JSON.parse(raw) as Record<string, { loadout: Loadout; savedAt: string }>
          const entry = stored[String(id)]
          if (!entry) {
            set({ toast: makeToast('warning', `Nessuna build salvata per questa baia`) })
            return
          }
          entry.loadout = normalizeLoadout({ ...entry.loadout, weapons: { ...entry.loadout.weapons } })
          const resolved = resolveLoadout(entry.loadout)
          if (!resolved.chassis || !resolved.legs || !resolved.reactor) {
            set({ toast: makeToast('critical', 'La build salvata non è leggibile') })
            return
          }
          set((state) => ({
            bays: updateBay(state.bays, id, (current) => ({
              ...current,
              loadout: senzaProgettiPersi(normalizeLoadout({
                ...current.loadout,
                ...entry.loadout,
                weapons: { ...entry.loadout.weapons },
                paint: current.loadout.paint
              }), current.loadout),
              lastEquip: null
            })),
            logs: [log('success', `Build ${entry.loadout.callsign} caricata`), ...state.logs].slice(0, MAX_LOGS),
            toast: makeToast('success', 'Build caricata')
          }))
        } catch {
          set({ toast: makeToast('critical', 'Errore di lettura della build salvata') })
        }
      },

      pushLog: (level, message) => {
        set((state) => ({ logs: [log(level, message), ...state.logs].slice(0, MAX_LOGS) }))
      },

      notify: (level, message) => {
        set((state) => ({ toast: makeToast(level, message), logs: [log(level, message), ...state.logs].slice(0, MAX_LOGS) }))
      }
    }),
    {
      name: CHIAVI.hangar,
      storage: createJSONStorage(() => memoriaProtetta),
      version: VERSIONI.hangar,
      migrate: migra<HangarStore>,
      onRehydrateStorage: () => (_stato, errore) => {
        if (errore) mettiDaParte(CHIAVI.hangar)
      },
      partialize: (state) => ({ bays: state.bays, activeBay: state.activeBay }),
      merge: (persisted, current) => {
        const saved = campiBuoni('hangar', persisted) as Partial<HangarStore>
        if (!saved.bays?.length) return current
        const activeBay = isBayId(saved.activeBay) ? saved.activeBay : current.activeBay
        const bays = current.bays.map((bay) => {
          const savedBay = saved.bays?.find((entry) => entry.id === bay.id)
          if (!savedBay) return bay
          return {
            ...bay,
            ...savedBay,
            loadout: senzaProgettiPersi(normalizeLoadout({
              ...bay.loadout,
              ...voci(savedBay.loadout, (voce): voce is unknown => voce !== null && voce !== undefined),
              weapons: voci(savedBay.loadout.weapons, (id): id is string | null => id === null || eTesto(id))
            }), bay.loadout),
            testMode: false,
            engineOn: false,
            fireTick: 0,
            stressTick: 0,
            targetHp: 1000,
            targetHitTick: 0,
            lastEquip: null
          }
        })
        return { ...current, ...saved, bays, activeBay, toast: null, booted: false, helpOpen: false, dossierOpen: false }
      }
    }
  )
)

/** Piccoli selettori condivisi per evitare subscription inutili nei componenti. */
export function useActiveBay(): BayState {
  return useHangarStore((state) => state.bays[state.activeBay - 1] ?? state.bays[DEFAULT_BAY - 1])
}

export function getWeaponMounts(loadout: Loadout): MountId[] {
  const available = getMountAvailability(loadout)
  return ALL_MOUNTS.filter((id) => available[id] && Boolean(loadout.weapons[id]))
}
