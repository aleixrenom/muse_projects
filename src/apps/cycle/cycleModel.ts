import {
  readStoredJson,
  removeStoredValue,
  writeStoredJson,
} from "../../shared/lib/storage";

/**
 * Cycle's calendar maths and persistence.
 *
 * Everything here is an estimate from three inputs: the first day of the
 * latest period, the typical cycle length, and the typical period length.
 * Ovulation is estimated backwards from the next expected period (about
 * 14 days before it) rather than fixed at "day 14", so longer and shorter
 * cycles shift the fertile window sensibly. Real cycles vary; the UI says
 * so wherever it shows a result.
 */

/** The four seasons the app teaches, in cycle order. */
export type SeasonId = "winter" | "spring" | "summer" | "autumn";

/** What the user configures once; everything else is derived. */
export interface CycleSettings {
  /** First day of the latest period, as an ISO date (YYYY-MM-DD). */
  lastPeriodStart: string;
  /** Typical cycle length in days, first day to first day. */
  cycleLength: number;
  /** Typical period length in days. */
  periodLength: number;
}

/** Sensible defaults so only the date is truly required. */
export const DEFAULT_CYCLE_LENGTH = 28;
export const DEFAULT_PERIOD_LENGTH = 5;

/** Bounds for the steppers: wide enough for real variation, no nonsense. */
export const MIN_CYCLE_LENGTH = 21;
export const MAX_CYCLE_LENGTH = 40;
export const MIN_PERIOD_LENGTH = 2;
export const MAX_PERIOD_LENGTH = 10;

const STORAGE_KEY = "cycle:settings:v1";
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/** Where a given cycle day falls, with the labels the UI displays. */
export interface CycleDayInfo {
  /** 1-based day within the cycle. */
  day: number;
  season: SeasonId;
  /** "Winter", "Spring", … */
  seasonName: string;
  /** Clinical name: "Period", "Follicular", "Fertile window", "Luteal". */
  phaseName: string;
  /** Finer label, e.g. "Early follicular" or "Late luteal". */
  detailName: string;
  /** True on the estimated ovulation day itself. */
  isOvulationDay: boolean;
}

/** A contiguous run of one season, for drawing the wheel. */
export interface SeasonSegment {
  season: SeasonId;
  startDay: number;
  endDay: number;
}

/** Season display names, shared by the wheel, legend and cards. */
export const SEASON_NAMES: Record<SeasonId, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
};

/** Clinical phase names paired with each season. */
export const PHASE_NAMES: Record<SeasonId, string> = {
  winter: "Period",
  spring: "Follicular",
  summer: "Fertile window",
  autumn: "Luteal",
};

/** Clamps a number into an inclusive range. */
function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Formats a Date as a local ISO date (YYYY-MM-DD), avoiding UTC drift. */
export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Today's local ISO date. */
export function todayIsoDate(): string {
  return toIsoDate(new Date());
}

/** Parses an ISO date into a local-midnight Date, or null if invalid. */
export function parseIsoDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (match === null) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  // Reject overflow dates such as 2026-02-31 rolling into March.
  return toIsoDate(date) === isoDate ? date : null;
}

/** Adds whole days to an ISO date, returning a new ISO date. */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const date = parseIsoDate(isoDate);
  if (date === null) return isoDate;
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** Whole days from one ISO date to another (negative if `to` is earlier). */
export function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (from === null || to === null) return 0;
  // Round to absorb daylight-saving shifts of an hour either way.
  return Math.round((to.getTime() - from.getTime()) / MILLISECONDS_PER_DAY);
}

/** Friendly date for display, e.g. "Fri 11 Dec". */
export function formatIsoDate(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (date === null) return isoDate;
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/**
 * Estimated ovulation day: roughly 14 days before the next period.
 * Clamped so very short cycles still leave a readable wheel.
 */
export function estimatedOvulationDay(
  cycleLength: number,
  periodLength: number = DEFAULT_PERIOD_LENGTH,
): number {
  // The lower bound keeps a visible Spring: the fertile window should
  // not start until the period has ended, even in short cycles.
  return clamp(cycleLength - 14, periodLength + 8, cycleLength - 7);
}

/** First day of the estimated fertile window (about five days before ovulation). */
export function fertileWindowStartDay(
  cycleLength: number,
  periodLength: number = DEFAULT_PERIOD_LENGTH,
): number {
  return Math.max(2, estimatedOvulationDay(cycleLength, periodLength) - 5);
}

/** Last day of the estimated fertile window (the day after ovulation). */
export function fertileWindowEndDay(
  cycleLength: number,
  periodLength: number = DEFAULT_PERIOD_LENGTH,
): number {
  return estimatedOvulationDay(cycleLength, periodLength) + 1;
}

/** Which season a cycle day belongs to. Winter wins any overlap. */
export function seasonForDay(
  day: number,
  cycleLength: number,
  periodLength: number,
): SeasonId {
  if (day <= periodLength) return "winter";
  if (day < fertileWindowStartDay(cycleLength, periodLength)) return "spring";
  if (day <= fertileWindowEndDay(cycleLength, periodLength)) return "summer";
  return "autumn";
}

/** Early/late flavour for the longer seasons, mirroring the infographic. */
function detailNameForDay(
  day: number,
  season: SeasonId,
  cycleLength: number,
  periodLength: number,
): string {
  switch (season) {
    case "winter":
      return day === 1 ? "Day one — bleeding starts" : "Period";
    case "spring": {
      const springStart = periodLength + 1;
      const springEnd = fertileWindowStartDay(cycleLength, periodLength) - 1;
      const midpoint = (springStart + springEnd) / 2;
      return day <= midpoint ? "Early follicular" : "Late follicular";
    }
    case "summer":
      return day === estimatedOvulationDay(cycleLength, periodLength)
        ? "Ovulation (estimated)"
        : "Fertile window";
    case "autumn": {
      const autumnStart = fertileWindowEndDay(cycleLength, periodLength) + 1;
      const midpoint = (autumnStart + cycleLength) / 2;
      return day <= midpoint ? "Early luteal" : "Late luteal — pre-period";
    }
  }
}

/** Full description of one cycle day under the given settings shape. */
export function describeCycleDay(
  day: number,
  cycleLength: number,
  periodLength: number,
): CycleDayInfo {
  const safeDay = clamp(Math.round(day), 1, cycleLength);
  const season = seasonForDay(safeDay, cycleLength, periodLength);
  return {
    day: safeDay,
    season,
    seasonName: SEASON_NAMES[season],
    phaseName: PHASE_NAMES[season],
    detailName: detailNameForDay(safeDay, season, cycleLength, periodLength),
    isOvulationDay: safeDay === estimatedOvulationDay(cycleLength, periodLength),
  };
}

/** The season runs that make up the wheel, in order, skipping empty ones. */
export function seasonSegments(
  cycleLength: number,
  periodLength: number,
): SeasonSegment[] {
  const segments: SeasonSegment[] = [];
  let currentSeason = seasonForDay(1, cycleLength, periodLength);
  let segmentStart = 1;
  for (let day = 2; day <= cycleLength; day += 1) {
    const season = seasonForDay(day, cycleLength, periodLength);
    if (season !== currentSeason) {
      segments.push({ season: currentSeason, startDay: segmentStart, endDay: day - 1 });
      currentSeason = season;
      segmentStart = day;
    }
  }
  segments.push({ season: currentSeason, startDay: segmentStart, endDay: cycleLength });
  return segments;
}

/** Today's position derived from the saved settings. */
export interface TodayEstimate {
  /** Estimated cycle day today, 1-based. */
  day: number;
  /** Whole cycles assumed to have passed since the recorded period. */
  cyclesElapsed: number;
  /** ISO date the next period is estimated to start. */
  nextPeriodStart: string;
  /** True when the recorded date is more than a cycle old. */
  isStale: boolean;
}

/**
 * Estimates where today falls. If the recorded period was more than one
 * cycle ago, whole cycles are assumed to have passed unrecorded — the
 * estimate still works, but the UI flags it as worth updating.
 */
export function estimateToday(settings: CycleSettings): TodayEstimate {
  const daysSinceStart = Math.max(
    0,
    daysBetweenIsoDates(settings.lastPeriodStart, todayIsoDate()),
  );
  const cyclesElapsed = Math.floor(daysSinceStart / settings.cycleLength);
  const day = (daysSinceStart % settings.cycleLength) + 1;
  const currentCycleStart = addDaysToIsoDate(
    settings.lastPeriodStart,
    cyclesElapsed * settings.cycleLength,
  );
  return {
    day,
    cyclesElapsed,
    nextPeriodStart: addDaysToIsoDate(currentCycleStart, settings.cycleLength),
    isStale: cyclesElapsed >= 1,
  };
}

/** Validates unknown stored data into settings, or returns null. */
function sanitiseSettings(value: unknown): CycleSettings | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<CycleSettings>;
  if (
    typeof candidate.lastPeriodStart !== "string" ||
    parseIsoDate(candidate.lastPeriodStart) === null ||
    typeof candidate.cycleLength !== "number" ||
    typeof candidate.periodLength !== "number"
  ) {
    return null;
  }
  return {
    lastPeriodStart: candidate.lastPeriodStart,
    cycleLength: clamp(
      Math.round(candidate.cycleLength),
      MIN_CYCLE_LENGTH,
      MAX_CYCLE_LENGTH,
    ),
    periodLength: clamp(
      Math.round(candidate.periodLength),
      MIN_PERIOD_LENGTH,
      MAX_PERIOD_LENGTH,
    ),
  };
}

/** Loads saved settings from this device only, or null if none/invalid. */
export function loadCycleSettings(): CycleSettings | null {
  return sanitiseSettings(readStoredJson<unknown>(STORAGE_KEY));
}

/** Saves settings on this device only; nothing leaves the browser. */
export function saveCycleSettings(settings: CycleSettings): void {
  writeStoredJson(STORAGE_KEY, settings);
}

/** Forgets the saved settings entirely. */
export function clearCycleSettings(): void {
  removeStoredValue(STORAGE_KEY);
}
