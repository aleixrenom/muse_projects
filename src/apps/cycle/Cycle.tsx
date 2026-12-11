import { useMemo, useState } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { MinusIcon, PlusIcon } from "../../shared/components/icons";
import { CycleWheel } from "./CycleWheel";
import { HormoneChart } from "./HormoneChart";
import {
  DEFAULT_CYCLE_LENGTH,
  DEFAULT_PERIOD_LENGTH,
  MAX_CYCLE_LENGTH,
  MAX_PERIOD_LENGTH,
  MIN_CYCLE_LENGTH,
  MIN_PERIOD_LENGTH,
  PHASE_NAMES,
  SEASON_NAMES,
  clearCycleSettings,
  describeCycleDay,
  estimateToday,
  formatIsoDate,
  loadCycleSettings,
  saveCycleSettings,
  seasonSegments,
  todayIsoDate,
  type CycleSettings,
  type SeasonId,
} from "./cycleModel";
import { CYCLE_CAVEATS, PHASE_CONTENT } from "./phaseContent";
import "./cycle.css";

/**
 * Cycle: the menstrual cycle as four seasons, taught interactively.
 *
 * Configure once (first day of the latest period, typical cycle and
 * period lengths) and the wheel shows an estimate of where today falls,
 * with plain-English guidance for that season. Tapping the wheel or
 * scrubbing the day slider explores any other day. Settings live only
 * in this device's localStorage — no account, no server.
 */

/** Small season glyphs: snowflake, sprout, sun, leaf. */
function SeasonIcon({ season }: { season: SeasonId }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (season) {
    case "winter":
      return (
        <svg {...common}>
          <path d="M12 3v18M5 7l14 10M19 7L5 17" />
          <path d="m9 5 3 2 3-2M9 19l3-2 3 2" />
        </svg>
      );
    case "spring":
      return (
        <svg {...common}>
          <path d="M12 21v-8" />
          <path d="M12 13c0-3.5-2.8-5.5-7-5.5 0 4.2 2 7 7 5.5Z" />
          <path d="M12 11c0-3.5 2.8-5.5 7-5.5 0 4.2-2 7-7 5.5Z" />
        </svg>
      );
    case "summer":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19" />
        </svg>
      );
    case "autumn":
      return (
        <svg {...common}>
          <path d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-13 15" />
          <path d="M5 19c2.5-5 6-9 10.5-11.5" />
        </svg>
      );
  }
}

/** Props for {@link NumberStepper}. */
interface NumberStepperProps {
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  unit: string;
  onChange: (value: number) => void;
}

/** A − value + stepper, matching Divvy's team-count control. */
function NumberStepper({ label, value, minimum, maximum, unit, onChange }: NumberStepperProps) {
  return (
    <div className="cycle-stepper-row">
      <span className="cycle-stepper-label">{label}</span>
      <div className="cycle-stepper">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={value <= minimum}
          onClick={() => onChange(Math.max(minimum, value - 1))}
        >
          <MinusIcon />
        </button>
        <span className="cycle-stepper-value">
          {value} <small>{unit}</small>
        </span>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={value >= maximum}
          onClick={() => onChange(Math.min(maximum, value + 1))}
        >
          <PlusIcon />
        </button>
      </div>
    </div>
  );
}

/** Props for {@link SettingsForm}. */
interface SettingsFormProps {
  initial: CycleSettings | null;
  submitLabel: string;
  onSave: (settings: CycleSettings) => void;
  onCancel?: () => void;
}

/** The one-time setup (and later editing) form. */
function SettingsForm({ initial, submitLabel, onSave, onCancel }: SettingsFormProps) {
  const [lastPeriodStart, setLastPeriodStart] = useState(initial?.lastPeriodStart ?? "");
  const [cycleLength, setCycleLength] = useState(initial?.cycleLength ?? DEFAULT_CYCLE_LENGTH);
  const [periodLength, setPeriodLength] = useState(
    initial?.periodLength ?? DEFAULT_PERIOD_LENGTH,
  );
  const canSave = lastPeriodStart !== "" && lastPeriodStart <= todayIsoDate();

  return (
    <form
      className="cycle-card cycle-settings"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSave({ lastPeriodStart, cycleLength, periodLength });
      }}
    >
      <label className="cycle-date-row">
        <span>First day of her latest period</span>
        <input
          type="date"
          value={lastPeriodStart}
          max={todayIsoDate()}
          required
          onChange={(event) => setLastPeriodStart(event.target.value)}
        />
      </label>
      <NumberStepper
        label="Typical cycle length"
        value={cycleLength}
        minimum={MIN_CYCLE_LENGTH}
        maximum={MAX_CYCLE_LENGTH}
        unit="days"
        onChange={setCycleLength}
      />
      <NumberStepper
        label="Typical period length"
        value={periodLength}
        minimum={MIN_PERIOD_LENGTH}
        maximum={MAX_PERIOD_LENGTH}
        unit="days"
        onChange={setPeriodLength}
      />
      <p className="cycle-privacy">
        Stored only on this device. No account, no server, nothing leaves the
        browser — and Reset below forgets it completely.
      </p>
      <div className="cycle-form-actions">
        {onCancel !== undefined && (
          <button type="button" className="cycle-button cycle-button-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="cycle-button cycle-button-primary" disabled={!canSave}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** The Cycle mini-app. */
export function Cycle() {
  const [settings, setSettings] = useState<CycleSettings | null>(() => loadCycleSettings());
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const today = useMemo(
    () => (settings === null ? null : estimateToday(settings)),
    [settings],
  );
  const cycleLength = settings?.cycleLength ?? DEFAULT_CYCLE_LENGTH;
  const periodLength = settings?.periodLength ?? DEFAULT_PERIOD_LENGTH;

  // The explored day starts on today (or day one before setup) and follows
  // today again whenever settings change underneath it.
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const exploredDay = Math.min(selectedDay ?? today?.day ?? 1, cycleLength);
  const info = describeCycleDay(exploredDay, cycleLength, periodLength);
  const content = PHASE_CONTENT[info.season];
  const segments = seasonSegments(cycleLength, periodLength);
  const isExploringToday = today !== null && exploredDay === today.day;

  /** Persists new settings and snaps exploration back to today. */
  function handleSave(next: CycleSettings) {
    saveCycleSettings(next);
    setSettings(next);
    setSelectedDay(null);
    setIsEditing(false);
    setConfirmingReset(false);
  }

  /** One tap when a new period starts: day one becomes today. */
  function handlePeriodStartedToday() {
    if (settings === null) return;
    handleSave({ ...settings, lastPeriodStart: todayIsoDate() });
  }

  /** Forgets everything and returns to the setup form. */
  function handleReset() {
    clearCycleSettings();
    setSettings(null);
    setSelectedDay(null);
    setIsEditing(false);
    setConfirmingReset(false);
  }

  return (
    <div className="cycle-page">
      <div className="cycle-blob cycle-blob-a" aria-hidden="true" />
      <div className="cycle-blob cycle-blob-b" aria-hidden="true" />
      <div className="cycle-blob cycle-blob-c" aria-hidden="true" />
      <AppHeader appName="Cycle" />

      <main className="cycle-main">
        <p className="cycle-intro">
          {settings === null
            ? "The cycle, in plain English — four seasons, one wheel. Tell it when her latest period started and it estimates where she is today, and what that season tends to feel like."
            : "Biology, not blame. Tap a season or scrub through the days to explore the whole map."}
        </p>

        <CycleWheel
          cycleLength={cycleLength}
          periodLength={periodLength}
          selectedDay={exploredDay}
          todayDay={today?.day ?? null}
          onSelectDay={setSelectedDay}
        >
          <span className={`cycle-centre-icon cycle-season-${info.season}`}>
            <SeasonIcon season={info.season} />
          </span>
          <span className="cycle-centre-day">Day {info.day}</span>
          <span className="cycle-centre-season">
            {info.seasonName} · {info.phaseName}
          </span>
          <span className="cycle-centre-detail">
            {isExploringToday ? "Today (estimated)" : info.detailName}
          </span>
        </CycleWheel>

        <div className="cycle-legend" role="group" aria-label="Seasons">
          {segments.map((segment) => (
            <button
              key={segment.season}
              type="button"
              className={`cycle-legend-pill cycle-season-${segment.season}${
                info.season === segment.season ? " is-active" : ""
              }`}
              onClick={() => setSelectedDay(segment.startDay)}
            >
              <SeasonIcon season={segment.season} />
              {SEASON_NAMES[segment.season]}
              <small>{PHASE_NAMES[segment.season]}</small>
            </button>
          ))}
        </div>

        <div className="cycle-scrub">
          <label htmlFor="cycle-day-slider">
            Explore day <strong>{exploredDay}</strong> of {cycleLength}
          </label>
          <input
            id="cycle-day-slider"
            type="range"
            min={1}
            max={cycleLength}
            step={1}
            value={exploredDay}
            onChange={(event) => setSelectedDay(Number(event.target.value))}
          />
          {today !== null && !isExploringToday && (
            <button
              type="button"
              className="cycle-button cycle-button-quiet cycle-back-today"
              onClick={() => setSelectedDay(today.day)}
            >
              Back to today (day {today.day})
            </button>
          )}
        </div>

        <section className={`cycle-card cycle-phase-card cycle-season-${info.season}`}>
          <h2>
            {info.seasonName} — {content.headline}
          </h2>
          <p className="cycle-phase-detail">{info.detailName}</p>
          <p>{content.hormones}</p>
          <h3>She may feel</h3>
          <ul>
            {content.mayFeel.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <h3>Best approach</h3>
          <ul>
            {content.bestApproach.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="cycle-watch-out">
            <strong>Watch out:</strong> {content.watchOut}
          </p>
        </section>

        <section className="cycle-card">
          <h2>The hormone rhythm</h2>
          <HormoneChart cycleLength={cycleLength} periodLength={periodLength} selectedDay={exploredDay} />
        </section>

        {settings === null ? (
          <SettingsForm initial={null} submitLabel="Show me the map" onSave={handleSave} />
        ) : isEditing ? (
          <SettingsForm
            initial={settings}
            submitLabel="Save"
            onSave={handleSave}
            onCancel={() => setIsEditing(false)}
          />
        ) : (
          <section className="cycle-card cycle-summary">
            <p>
              Latest period started <strong>{formatIsoDate(settings.lastPeriodStart)}</strong>
              {today !== null && (
                <>
                  {" "}· next one estimated around{" "}
                  <strong>{formatIsoDate(today.nextPeriodStart)}</strong>
                </>
              )}
              .
            </p>
            {today?.isStale && (
              <p className="cycle-stale">
                That date is more than a full cycle ago, so this estimate assumes
                cycles have continued unrecorded. If a period has started since,
                update it for a sharper map.
              </p>
            )}
            <div className="cycle-form-actions">
              <button
                type="button"
                className="cycle-button cycle-button-quiet"
                onClick={() => setIsEditing(true)}
              >
                Edit details
              </button>
              <button
                type="button"
                className="cycle-button cycle-button-primary"
                onClick={handlePeriodStartedToday}
              >
                Period started today
              </button>
            </div>
            {confirmingReset ? (
              <div className="cycle-reset-confirm">
                <p>Forget the saved dates on this device?</p>
                <div className="cycle-form-actions">
                  <button
                    type="button"
                    className="cycle-button cycle-button-quiet"
                    onClick={() => setConfirmingReset(false)}
                  >
                    Keep them
                  </button>
                  <button
                    type="button"
                    className="cycle-button cycle-button-danger"
                    onClick={handleReset}
                  >
                    Forget everything
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="cycle-reset-link"
                onClick={() => setConfirmingReset(true)}
              >
                Reset — forget saved dates
              </button>
            )}
          </section>
        )}

        <section className="cycle-caveats">
          <h2>Honest limits</h2>
          <ul>
            {CYCLE_CAVEATS.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="cycle-credit">
            Inspired by the “She’s Not Crazy” partner infographic; wording here
            is our own.
          </p>
        </section>
      </main>
    </div>
  );
}
