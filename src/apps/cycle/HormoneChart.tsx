import { estimatedOvulationDay } from "./cycleModel";
import { HORMONE_CHART_CAPTION } from "./phaseContent";

/**
 * The hormone rhythm in miniature: estrogen and progesterone curves
 * across the cycle, with a marker on the day being explored.
 *
 * The curves are stylised shapes (sums of soft bumps), not measured
 * data — they teach the rhythm, and the caption says as much by
 * describing the pattern rather than quoting numbers.
 */

const CHART_WIDTH = 320;
const CHART_HEIGHT = 118;
const PADDING_X = 10;
const PADDING_TOP = 16;
const PADDING_BOTTOM = 22;

/** Props for {@link HormoneChart}. */
export interface HormoneChartProps {
  cycleLength: number;
  periodLength: number;
  selectedDay: number;
}

/** A soft bell curve peaking at `centre`, used to shape the hormones. */
function bell(day: number, centre: number, width: number, height: number): number {
  const distance = (day - centre) / width;
  return height * Math.exp(-distance * distance);
}

/** Stylised estrogen level (0–1) on a cycle day. */
function estrogenLevel(day: number, cycleLength: number, periodLength: number): number {
  const ovulation = estimatedOvulationDay(cycleLength, periodLength);
  return (
    0.16 +
    bell(day, ovulation - 1, cycleLength * 0.17, 0.78) +
    bell(day, ovulation + 7, cycleLength * 0.13, 0.34)
  );
}

/** Stylised progesterone level (0–1) on a cycle day. */
function progesteroneLevel(day: number, cycleLength: number, periodLength: number): number {
  const ovulation = estimatedOvulationDay(cycleLength, periodLength);
  return 0.1 + bell(day, ovulation + 7, cycleLength * 0.14, 0.72);
}

/** X coordinate for a cycle day. */
function xForDay(day: number, cycleLength: number): number {
  const usable = CHART_WIDTH - PADDING_X * 2;
  return PADDING_X + ((day - 1) / Math.max(1, cycleLength - 1)) * usable;
}

/** Y coordinate for a hormone level (0–1). */
function yForLevel(level: number): number {
  const usable = CHART_HEIGHT - PADDING_TOP - PADDING_BOTTOM;
  return PADDING_TOP + (1 - Math.min(1, level)) * usable;
}

/** Smooth path for a hormone curve, sampled every quarter day. */
function curvePath(
  levelForDay: (day: number, cycleLength: number, periodLength: number) => number,
  cycleLength: number,
  periodLength: number,
): string {
  const points: string[] = [];
  for (let day = 1; day <= cycleLength; day += 0.25) {
    const x = xForDay(day, cycleLength).toFixed(1);
    const y = yForLevel(levelForDay(day, cycleLength, periodLength)).toFixed(1);
    points.push(`${points.length === 0 ? "M" : "L"} ${x} ${y}`);
  }
  return points.join(" ");
}

/** Estrogen/progesterone curves with a marker on the explored day. */
export function HormoneChart({ cycleLength, periodLength, selectedDay }: HormoneChartProps) {
  const ovulationDay = estimatedOvulationDay(cycleLength, periodLength);
  const markerX = xForDay(selectedDay, cycleLength);
  const axisY = CHART_HEIGHT - PADDING_BOTTOM;

  return (
    <figure className="cycle-chart">
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        role="img"
        aria-label={`Hormone rhythm chart. Day ${selectedDay} of ${cycleLength} is marked; ovulation is estimated around day ${ovulationDay}.`}
      >
        <line x1={PADDING_X} y1={axisY} x2={CHART_WIDTH - PADDING_X} y2={axisY} className="cycle-chart-axis" />
        <path d={curvePath(progesteroneLevel, cycleLength, periodLength)} className="cycle-curve cycle-curve-progesterone" />
        <path d={curvePath(estrogenLevel, cycleLength, periodLength)} className="cycle-curve cycle-curve-estrogen" />
        <line x1={markerX} y1={PADDING_TOP - 4} x2={markerX} y2={axisY} className="cycle-chart-marker" />
        <circle
          cx={markerX}
          cy={yForLevel(estrogenLevel(selectedDay, cycleLength, periodLength))}
          r={4}
          className="cycle-chart-dot cycle-chart-dot-estrogen"
        />
        <circle
          cx={markerX}
          cy={yForLevel(progesteroneLevel(selectedDay, cycleLength, periodLength))}
          r={4}
          className="cycle-chart-dot cycle-chart-dot-progesterone"
        />
        <text x={xForDay(2, cycleLength)} y={12} className="cycle-chart-label cycle-chart-label-estrogen">
          Estrogen
        </text>
        <text
          x={xForDay(Math.min(cycleLength - 2, ovulationDay + 7), cycleLength)}
          y={12}
          textAnchor="middle"
          className="cycle-chart-label cycle-chart-label-progesterone"
        >
          Progesterone
        </text>
        <text x={PADDING_X} y={CHART_HEIGHT - 6} className="cycle-chart-tick">
          Day 1
        </text>
        <text
          x={xForDay(ovulationDay, cycleLength)}
          y={CHART_HEIGHT - 6}
          textAnchor="middle"
          className="cycle-chart-tick"
        >
          Ovulation ≈ day {ovulationDay}
        </text>
        <text x={CHART_WIDTH - PADDING_X} y={CHART_HEIGHT - 6} textAnchor="end" className="cycle-chart-tick">
          Day {cycleLength}
        </text>
      </svg>
      <figcaption>{HORMONE_CHART_CAPTION}</figcaption>
    </figure>
  );
}
