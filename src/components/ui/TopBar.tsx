import { useFieldStore } from "@/field/fieldState";
import { MAPS, missionOf } from "@/field/missions";
import { useActiveBay, useHangarStore } from "@/store/useHangarStore";
import { keyName, useSettingsStore } from "@/store/useSettingsStore";
import { BaySelector } from "./BaySelector";
import { KeyHint } from "./primitives";
import { UpdateButton } from "./UpdateButton";

/** Barra superiore: nome dell'hangar (o del prodotto, se non ne ha), baie, vista e guida. */
export function TopBar() {
  const cameraMode = useHangarStore((state) => state.cameraMode);
  const setCameraMode = useHangarStore((state) => state.setCameraMode);
  const toggleHelp = useHangarStore((state) => state.toggleHelp);
  const hangarName = useSettingsStore((state) => state.hangarName);
  const toggleDossier = useHangarStore((state) => state.toggleDossier);
  const dossierOpen = useHangarStore((state) => state.dossierOpen);
  const testing = useHangarStore(
    (state) => state.bays[state.activeBay - 1]?.testMode ?? false,
  );

  return (
    <header className="topbar">
      <h1 className="wordmark shrink-0" title="Mech Simulator">
        <MechMark />
        <span className="max-w-[170px] truncate leading-tight">{hangarName || "Mech Simulator"}</span>
      </h1>

      {/* In missione si guida un mech solo: la scelta delle baie torna in hangar. */}
      {testing ? <MissionTitle /> : <BaySelector />}

      <div className="flex shrink-0 items-center gap-1">
        {testing ? <ViewButton /> : <UpdateButton />}
        {!testing && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() =>
              setCameraMode(cameraMode === "overview" ? "bay" : "overview")
            }
            title="Passa dalla vista della baia alla panoramica dell'hangar (tasto O)"
          >
            {cameraMode === "overview" ? "Apri il mech" : "Hangar"}
            <KeyHint>O</KeyHint>
          </button>
        )}
        {!testing && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() =>
              setCameraMode(cameraMode === "station" ? "overview" : "station")
            }
            aria-pressed={cameraMode === "station"}
            title="Guarda l'intera stazione dall'alto: piattaforme, torre, centrale e muro di cinta, non solo l'hangar (tasto S)"
          >
            Stazione
            <KeyHint>S</KeyHint>
          </button>
        )}
        {!testing && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={toggleDossier}
            aria-pressed={dossierOpen}
            title="Profilo, qualità di combattimento e distinta di costruzione del mech selezionato (tasto D)"
          >
            Scheda
            <KeyHint>D</KeyHint>
          </button>
        )}
        <button
          type="button"
          className="btn btn-quiet"
          onClick={toggleHelp}
          title="Comandi e scorciatoie (tasto H)"
        >
          Guida
          <KeyHint>H</KeyHint>
        </button>
      </div>
    </header>
  );
}

/** Prima o terza persona, in missione. Con il mouse catturato si usa il tasto. */
function ViewButton() {
  const view = useFieldStore((state) => state.view);
  const toggleView = useFieldStore((state) => state.toggleView);
  const key = useSettingsStore((state) => keyName(state.bindings.view));
  return (
    <button
      type="button"
      className="btn btn-quiet"
      onClick={(event) => {
        toggleView();
        // Il fuoco torna alla scena, o la barra spaziatrice premerebbe ancora il pulsante.
        event.currentTarget.blur();
      }}
      title={
        view === "cockpit"
          ? `Guarda il mech da fuori, alle sue spalle (tasto ${key})`
          : `Torna al posto di guida (tasto ${key})`
      }
    >
      {view === "cockpit" ? "Terza persona" : "Prima persona"}
      <KeyHint>{key}</KeyHint>
    </button>
  );
}

/** Il segno del programma: la sagoma frontale di un mech bipede, in un colore solo. */
function MechMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 22 22"
      aria-hidden
      className="text-accent"
    >
      <path d="M7 3h8l1.5 3v4l-2 1.5h-7L5.5 10V6z" fill="currentColor" />
      <rect x="9" y="5" width="4" height="1.6" rx="0.6" fill="#0f0f10" />
      <path
        d="M7.5 12h2.2l-1 5 1.5 2H6.6l.6-2zM12.3 12h2.2l.3 5 .6 2h-3.6l1.5-2z"
        fill="currentColor"
      />
      <path
        d="M3.5 6.5h1.6v5H3.5zM16.9 6.5h1.6v5h-1.6z"
        fill="currentColor"
        opacity="0.7"
      />
    </svg>
  );
}

/** Al posto delle baie, in missione: chi si sta guidando e dove. */
function MissionTitle() {
  const bay = useActiveBay();
  const mode = useFieldStore((state) => state.mode);
  const phase = useFieldStore((state) => state.phase);
  const map = useFieldStore((state) => state.map);
  const label =
    phase === "drop"
      ? "Sgancio in corso"
      : phase === "ejecting" || phase === "over"
        ? "Fine missione"
        : missionOf(mode).label;
  return (
    <div className="flex min-w-0 items-baseline gap-3 text-label">
      <span className="font-medium text-fg">{bay.loadout.callsign}</span>
      <span className="text-fg-3">{label} · {MAPS[map].place}, 1,6 × 1,6 km</span>
    </div>
  );
}
