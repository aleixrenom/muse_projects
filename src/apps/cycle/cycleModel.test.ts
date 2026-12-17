import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDaysToIsoDate,
  daysBetweenIsoDates,
  describeCycleDay,
  estimateToday,
  estimatedOvulationDay,
  fertileWindowEndDay,
  fertileWindowStartDay,
  parseIsoDate,
  seasonForDay,
  seasonSegments,
} from "./cycleModel";

describe("ISO date handling", () => {
  it("rejects overflow dates that would roll into the next month", () => {
    expect(parseIsoDate("2026-02-31")).toBeNull();
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("09.12.2026")).toBeNull();
    expect(parseIsoDate("2026-12-09")).not.toBeNull();
  });

  it("adds days across month, year and leap boundaries", () => {
    expect(addDaysToIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToIsoDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToIsoDate("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts whole days between dates, signed", () => {
    expect(daysBetweenIsoDates("2026-12-01", "2026-12-17")).toBe(16);
    expect(daysBetweenIsoDates("2026-12-17", "2026-12-01")).toBe(-16);
    expect(daysBetweenIsoDates("2026-12-17", "2026-12-17")).toBe(0);
  });
});

describe("ovulation and fertile window estimates", () => {
  it("estimates ovulation about 14 days before the next period", () => {
    expect(estimatedOvulationDay(28, 5)).toBe(14);
    expect(estimatedOvulationDay(35, 5)).toBe(21);
  });

  it("keeps a visible spring in very short cycles", () => {
    // 21 - 14 = 7 would put the fertile window inside the period;
    // the clamp pushes ovulation later instead.
    expect(estimatedOvulationDay(21, 5)).toBe(13);
    expect(fertileWindowStartDay(21, 5)).toBeGreaterThan(5);
  });

  it("spans the fertile window from five days before to one after ovulation", () => {
    expect(fertileWindowStartDay(28, 5)).toBe(9);
    expect(fertileWindowEndDay(28, 5)).toBe(15);
  });
});

describe("seasons", () => {
  it("maps cycle days to seasons at the boundaries (28-day, 5-day period)", () => {
    expect(seasonForDay(1, 28, 5)).toBe("winter");
    expect(seasonForDay(5, 28, 5)).toBe("winter");
    expect(seasonForDay(6, 28, 5)).toBe("spring");
    expect(seasonForDay(8, 28, 5)).toBe("spring");
    expect(seasonForDay(9, 28, 5)).toBe("summer");
    expect(seasonForDay(15, 28, 5)).toBe("summer");
    expect(seasonForDay(16, 28, 5)).toBe("autumn");
    expect(seasonForDay(28, 28, 5)).toBe("autumn");
  });

  it("builds contiguous segments covering the whole cycle", () => {
    expect(seasonSegments(28, 5)).toEqual([
      { season: "winter", startDay: 1, endDay: 5 },
      { season: "spring", startDay: 6, endDay: 8 },
      { season: "summer", startDay: 9, endDay: 15 },
      { season: "autumn", startDay: 16, endDay: 28 },
    ]);
  });

  it("describes a day with season, phase and the ovulation flag", () => {
    const ovulation = describeCycleDay(14, 28, 5);
    expect(ovulation.season).toBe("summer");
    expect(ovulation.phaseName).toBe("Fertile window");
    expect(ovulation.isOvulationDay).toBe(true);
    expect(describeCycleDay(1, 28, 5).detailName).toBe("Day one — bleeding starts");
    // Out-of-range days clamp into the cycle instead of breaking.
    expect(describeCycleDay(99, 28, 5).day).toBe(28);
    expect(describeCycleDay(0, 28, 5).day).toBe(1);
  });
});

describe("estimating today", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("places today inside the recorded cycle", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17));
    expect(
      estimateToday({ lastPeriodStart: "2026-12-01", cycleLength: 28, periodLength: 5 }),
    ).toEqual({
      day: 17,
      cyclesElapsed: 0,
      nextPeriodStart: "2026-12-29",
      isStale: false,
    });
  });

  it("assumes whole unrecorded cycles passed and flags the estimate stale", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17));
    const estimate = estimateToday({
      lastPeriodStart: "2026-10-01",
      cycleLength: 28,
      periodLength: 5,
    });
    expect(estimate.cyclesElapsed).toBe(2);
    expect(estimate.day).toBe(22);
    expect(estimate.nextPeriodStart).toBe("2026-12-24");
    expect(estimate.isStale).toBe(true);
  });

  it("treats a future recorded date as day one", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17));
    const estimate = estimateToday({
      lastPeriodStart: "2026-12-25",
      cycleLength: 28,
      periodLength: 5,
    });
    expect(estimate.day).toBe(1);
    expect(estimate.cyclesElapsed).toBe(0);
  });
});
