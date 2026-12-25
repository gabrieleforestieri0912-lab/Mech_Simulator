import { useEffect, useRef, useState } from 'react'
import { field, useFieldStore } from '@/field/fieldState'
import { fleet } from '@/field/fleet'
import type { VehicleKind } from '@/sim/vehicles'
import { keyName, useSettingsStore, type PilotAction } from '@/store/useSettingsStore'
import { KeyHint } from './primitives'

type Seat = 'mech' | 'foot' | 'chute' | VehicleKind
type Row = [keys: string[], label: string]

/** Secondi per cui il riquadro resta aperto da solo quando si cambia posto. */
const SHOWN = 16

const TITLE: Record<Seat, string> = { mech: 'Comandi del mech', foot: 'Comandi a piedi', chute: 'Comandi del paracadute', car: 'Comandi del fuoristrada', tank: 'Comandi del carro', jet: 'Comandi del caccia' }

/** I tasti che servono dove ci si trova adesso, con i nomi scelti nelle opzioni. */
export function seatKeys(seat: Seat, key: Record<PilotAction, string>): Row[] {
  const drive = [key.forward, key.back]
  const side = [key.strafeLeft, key.strafeRight]
  const shared: Row[] = [
    [[key.lock], 'Aggancia l’ostile'],
    [[key.view], 'Prima o terza persona']
  ]
  switch (seat) {
    case 'car':
      return [[drive, 'Accelera; frena e retromarcia'], [side, 'Sterzo'], [[key.jump], 'Freno a mano'], [['Mouse'], 'Punta la mitragliatrice'], [['Clic'], 'Fuoco'], [['Destro'], 'Ingrandisce'], ...shared, [[key.bailout], 'Scendi']]
    case 'tank':
      return [[drive, 'Avanti e indietro'], [side, 'Gira lo scafo'], [[key.jump], 'Freno'], [['Mouse'], 'Punta la torre'], [['Clic'], 'Fuoco'], [['1', '2'], 'Cannone, mitragliatrice'], [['Destro'], 'Ottica del cannoniere'], ...shared, [[key.bailout], 'Scendi']]
    case 'jet':
      return [[drive, 'Motori su e giù'], [['Mouse'], 'Il muso segue lo sguardo'], [side, 'Rollio; sterzo a terra'], [[key.jump], 'Aerofreni e freni'], [['Clic'], 'Fuoco'], [['1', '2'], 'Cannone, missili'], [['Destro'], 'Ingrandisce'], ...shared, [[key.bailout], 'Scendi; in volo ti lanci']]
    case 'foot':
      return [[[...drive, ...side], 'Cammina'], [['ShiftLeft'], 'Scatto'], [[key.jump], 'Salta'], [[key.smoke], 'Accucciati'], [['Clic'], 'Fuoco'], [['Destro'], 'Mira'], [[key.repair], 'Ricarica'], [[key.fireAll], 'Corpo a corpo'], [[key.lock], 'Raccoglie, o aggancia l’ostile'], [['1', '7'], 'Armi e dotazione'], [['I'], 'Zaino'], [[key.bailout], 'Sali su un mezzo o un mech']]
    case 'chute':
      return [[side, 'Vira'], [[key.forward], 'Scende in fretta'], [[key.back, key.jump], 'Frena: poco prima di toccare'], [[key.view], 'Prima o terza persona']]
    default:
      return [[[...drive, ...side], 'Cammina'], [['Mouse'], 'Sguardo, mira e virata'], [[key.jump], 'Salto'], [['Clic'], 'Fuoco con l’arma scelta'], [[key.fireAll], 'Fuoco con tutte'], [['1', '4', 'Rotella'], 'Sceglie l’arma, 0 tutte'], [['Destro'], 'Tenuto: ottica del mirino'], [[key.lock], 'Aggancia l’ostile'], [[key.strike], 'Salva della nave'], [[key.smoke], 'Fumogeni'], [[key.repair], 'Ripara, da fermi'], [[key.autopilot], 'Pilota automatico'], [[key.view], 'Prima o terza persona'], [[key.bailout], 'Lanciati e scendi']]
  }
}

/**
 * I comandi del posto in cui ci si trova, a sinistra sopra il pilota: si aprono da soli a ogni cambio di posto,
 * poi si richiudono; K li apre e li chiude quando si vuole.
 */
export function KeysCard() {
  const bindings = useSettingsStore((state) => state.bindings)
  const phase = useFieldStore((state) => state.phase)
  const [open, setOpen] = useState<boolean | null>(null)
  const seat: Seat = field.eject.active ? 'chute' : field.foot.active ? (fleet.ride?.kind ?? 'foot') : 'mech'
  // Nel mech in basso a sinistra c'è il pannello dell'integrità, più alto di quello del pilota; in una finestra bassa ci si sovrappone un poco.
  const place = seat === 'mech' ? 'bottom-[min(285px,calc(100%-465px))]' : 'bottom-[190px]'
  const since = useRef({ seat, at: field.time })
  if (since.current.seat !== seat || field.time < since.current.at || phase === 'drop') since.current = { seat, at: field.time }
  useEffect(() => setOpen(null), [seat])
  const shown = open ?? field.time - since.current.at < SHOWN
  const now = useRef(shown)
  now.current = shown
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.code !== 'KeyK' || event.repeat || event.target instanceof HTMLInputElement) return
      setOpen(!now.current)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
  if (!shown) {
    return (
      <p className={`hud-hint absolute left-4 z-10 ${place}`}>
        <KeyHint>K</KeyHint> tasti
      </p>
    )
  }
  return (
    <section className={`hud-panel absolute left-4 z-10 w-[300px] ${place}`} aria-label={TITLE[seat]}>
      <p className="flex items-center justify-between text-label text-fg">
        {TITLE[seat]}
        <span className="text-meta text-fg-3">
          <KeyHint>K</KeyHint> chiude
        </span>
      </p>
      <dl className="mt-1.5 grid gap-y-0.5">
        {seatKeys(seat, bindings).map(([keys, label]) => (
          <div key={label} className="flex min-w-0 items-center gap-2">
            <dt className="flex shrink-0 gap-0.5">
              {keys.map((code) => (
                <KeyHint key={code}>{keyName(code)}</KeyHint>
              ))}
            </dt>
            <dd className="truncate text-meta text-fg-2">{label}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
