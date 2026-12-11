import type { KeyboardEvent } from "react";
import {
  SEASON_NAMES,
  estimatedOvulationDay,
  seasonSegments,
} from "./cycleModel";

/**
 * The cycle wheel: one arc per season, day one at the top, running
 * clockwise. Tapping an arc jumps the explored day to that season;
 * the marker shows the day being explored and a small tick marks today.
 */

const VIEW_SIZE = 320;
const CENTRE = VIEW_SIZE / 2;
const RING_RADIUS = 118;
const RING_WIDTH = 36;
/** Degrees of empty space between neighbouring season arcs. */
const SEGMENT_GAP_DEGREES = 2.5;

/** Props for {@link CycleWheel}. */
export interface CycleWheelProps {
  cycleLength: number;
  periodLength: number;
  /** Day currently being explored (1-based). */
  selectedDay: number;
  /** Estimated cycle day today, or null before setup. */
  todayDay: number | null;
  /** Called with a day in the tapped season. */
  onSelectDay: (day: number) => void;
  /** Centre content: day number, season name, and so on. */
  children: React.ReactNode;
}

/** Angle in degrees for the middle of a cycle day; day one starts at top. */
function angleForDay(day: number, cycleLength: number): number {
  return ((day - 0.5) / cycleLength) * 360 - 90;
}

/** Point on the ring at an angle, in SVG coordinates. */
function pointOnRing(angleDegrees: number, radius: number): { x: number; y: number } {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: CENTRE + radius * Math.cos(radians),
    y: CENTRE + radius * Math.sin(radians),
  };
}

/** SVG arc path along the ring between two angles. */
function arcPath(startAngle: number, endAngle: number): string {
  const start = pointOnRing(startAngle, RING_RADIUS);
  const end = pointOnRing(endAngle, RING_RADIUS);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${RING_RADIUS} ${RING_RADIUS} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** The interactive season wheel with a centre readout. */
export function CycleWheel({
  cycleLength,
  periodLength,
  selectedDay,
  todayDay,
  onSelectDay,
  children,
}: CycleWheelProps) {
  const segments = seasonSegments(cycleLength, periodLength);
  const marker = pointOnRing(angleForDay(selectedDay, cycleLength), RING_RADIUS);
  const ovulationDay = estimatedOvulationDay(cycleLength, periodLength);
  const ovulationPoint = pointOnRing(angleForDay(ovulationDay, cycleLength), RING_RADIUS);
  const todayPoint =
    todayDay === null
      ? null
      : pointOnRing(angleForDay(todayDay, cycleLength), RING_RADIUS + RING_WIDTH / 2 + 9);

  /** Keyboard support for the tappable arcs. */
  function handleArcKeyDown(event: KeyboardEvent, startDay: number) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectDay(startDay);
    }
  }

  return (
    <div className="cycle-wheel-wrap">
      <svg
        className="cycle-wheel"
        viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
        role="group"
        aria-label="Cycle wheel. Choose a season to explore it."
      >
        {/* Faint full ring behind the seasons, so gaps read as intentional. */}
        <circle
          cx={CENTRE}
          cy={CENTRE}
          r={RING_RADIUS}
          className="cycle-wheel-track"
          strokeWidth={RING_WIDTH}
        />
        {segments.map((segment) => {
          const startAngle =
            ((segment.startDay - 1) / cycleLength) * 360 - 90 + SEGMENT_GAP_DEGREES / 2;
          const endAngle =
            (segment.endDay / cycleLength) * 360 - 90 - SEGMENT_GAP_DEGREES / 2;
          const isSelected =
            selectedDay >= segment.startDay && selectedDay <= segment.endDay;
          return (
            <path
              key={segment.season}
              d={arcPath(startAngle, endAngle)}
              className={`cycle-arc cycle-arc-${segment.season}${isSelected ? " is-selected" : ""}`}
              strokeWidth={RING_WIDTH}
              role="button"
              tabIndex={0}
              aria-label={`Explore ${SEASON_NAMES[segment.season]}, days ${segment.startDay} to ${segment.endDay}`}
              onClick={() => onSelectDay(segment.startDay)}
              onKeyDown={(event) =>
                handleArcKeyDown(event, segment.startDay)
              }
            />
          );
        })}
        {/* Estimated ovulation: a small hollow dot on the ring. */}
        <circle
          cx={ovulationPoint.x}
          cy={ovulationPoint.y}
          r={5}
          className="cycle-ovulation-dot"
        />
        {/* Today: a tick just outside the ring. */}
        {todayPoint !== null && (
          <circle cx={todayPoint.x} cy={todayPoint.y} r={4.5} className="cycle-today-dot" />
        )}
        {/* The explored day: the big marker that travels the ring. */}
        <circle cx={marker.x} cy={marker.y} r={11} className="cycle-day-marker" />
        <circle cx={marker.x} cy={marker.y} r={4} className="cycle-day-marker-core" />
      </svg>
      <div className="cycle-wheel-centre" aria-live="polite">
        {children}
      </div>
    </div>
  );
}
