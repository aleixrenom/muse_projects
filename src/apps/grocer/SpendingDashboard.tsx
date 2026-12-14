import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlidersIcon } from "../../shared/components/icons";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import { readStoredJson, writeStoredJson } from "../../shared/lib/storage";
import { DisplayOptionsDrawer } from "./DisplayOptionsDrawer";
import { formatCents } from "./receiptDraft";
import {
  aggregateSpending,
  categoryBreakdown,
  comparisonChangeLabel,
  DASHBOARD_TOGGLES_STORAGE_KEY,
  fetchSpendingLines,
  locationBreakdown,
  monthComparison,
  monthLabel,
  monthShortLabel,
  parseDashboardToggles,
  payerBreakdown,
  recentMonthKeys,
  spendingWindowStart,
  type DashboardToggles,
  type MonthKey,
  type SpendingLine,
} from "./spendingData";

/**
 * Grocer spending dashboard (phase 2): the inspected month's category
 * breakdown is the main view; the 6-month comparison below it is
 * secondary and doubles as the month picker. Display options
 * (non-food on by default; payer and location splits off) live in a
 * drawer behind a quiet borderless button under the header,
 * persisted in localStorage.
 */

const CHART_MONTHS = 6;

interface SpendingDashboardProps {
  categories: CategoryRow[];
  /** Bump to refetch, e.g. after saving a receipt. */
  refreshKey: number;
  /** Whether any receipts exist at all; null while still loading. */
  hasReceipts: boolean | null;
}

export function SpendingDashboard({
  categories,
  refreshKey,
  hasReceipts,
}: SpendingDashboardProps) {
  const [lines, setLines] = useState<SpendingLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toggles, setToggles] = useState<DashboardToggles>(() =>
    parseDashboardToggles(readStoredJson(DASHBOARD_TOGGLES_STORAGE_KEY)),
  );
  const { includeNonFood, showPayerSplit, showLocationSplit } = toggles;
  const updateToggles = (next: DashboardToggles) => {
    setToggles(next);
    writeStoredJson(DASHBOARD_TOGGLES_STORAGE_KEY, next);
  };
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const closeOptions = useCallback(() => {
    setOptionsOpen(false);
    // Return focus to the button that opened the drawer.
    optionsButtonRef.current?.focus();
  }, []);
  const months = useMemo(() => recentMonthKeys(new Date(), CHART_MONTHS), []);
  const [inspectedMonth, setInspectedMonth] = useState<MonthKey>(
    months[months.length - 1],
  );

  const load = useCallback(async () => {
    try {
      setLines(
        await fetchSpendingLines(spendingWindowStart(new Date(), CHART_MONTHS)),
      );
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Could not load spending.",
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const spendingByMonth = useMemo(
    () =>
      lines === null
        ? null
        : aggregateSpending(lines, categories, includeNonFood),
    [lines, categories, includeNonFood],
  );

  if (loadError !== null) {
    return (
      <section className="grocer-card grocer-dashboard" aria-label="Spending">
        <h2>Spending</h2>
        <p className="grocer-error" role="alert">
          Could not load spending: {loadError}
        </p>
        <button
          className="grocer-button grocer-button-secondary"
          type="button"
          onClick={() => void load()}
        >
          Try again
        </button>
      </section>
    );
  }

  if (lines === null || spendingByMonth === null) {
    return (
      <section className="grocer-card grocer-dashboard" aria-label="Spending" aria-busy="true">
        <h2>Spending</h2>
        <p className="grocer-note">Loading your spending…</p>
      </section>
    );
  }

  if (lines.length === 0) {
    return (
      <section className="grocer-card grocer-dashboard" aria-label="Spending">
        <h2>Spending</h2>
        <p className="grocer-note">
          {hasReceipts
            ? "No receipts in the last six months, so there is nothing to graph yet."
            : "Your spending graphs will appear here once you save your first receipt."}
        </p>
      </section>
    );
  }

  const inspected = spendingByMonth.get(inspectedMonth);
  const inspectedTotal = inspected?.totalCents ?? 0;
  const comparison = monthComparison(
    lines,
    categories,
    includeNonFood,
    inspectedMonth,
    new Date(),
  );
  const breakdown = categoryBreakdown(inspected, categories);
  const payers = payerBreakdown(inspected);
  const locations = locationBreakdown(inspected);
  const monthTotals = months.map(
    (month) => spendingByMonth.get(month)?.totalCents ?? 0,
  );
  const maxMonthTotal = Math.max(...monthTotals, 1);

  return (
    <section className="grocer-card grocer-dashboard" aria-label="Spending">
      <div className="grocer-dashboard-header">
        <div>
          <h2>Spending</h2>
          <p className="grocer-dashboard-month">
            {monthLabel(inspectedMonth)}
            {inspectedMonth === months[months.length - 1] && " (this month)"}
          </p>
        </div>
        <div className="grocer-dashboard-total">
          <span className="grocer-dashboard-total-value">
            {formatCents(inspectedTotal)}
          </span>
          <span className="grocer-dashboard-change">
            {comparisonChangeLabel(comparison)}
          </span>
        </div>
      </div>
      <div className="grocer-options-row">
        <button
          ref={optionsButtonRef}
          type="button"
          className="grocer-options-button"
          aria-haspopup="dialog"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen(true)}
        >
          Display options
          <SlidersIcon />
        </button>
      </div>
      <DisplayOptionsDrawer
        open={optionsOpen}
        toggles={toggles}
        onChange={updateToggles}
        onClose={closeOptions}
      />
      {/* Wide screens: categories in the main column, month chart and
          optional splits stacked in the side column. On mobile the
          wrappers dissolve (display: contents) and CSS order keeps
          the original single-column sequence. */}
      <div className="grocer-dashboard-body">
        <div className="grocer-dashboard-main">
          <h3 className="grocer-dashboard-main-heading">By category</h3>
          {!includeNonFood && (
            <p className="grocer-dashboard-scope">
              Food only — Household, Pet and Other are not counted.
            </p>
          )}
          {breakdown.length === 0 ? (
            <p className="grocer-note grocer-dashboard-empty">
              No {includeNonFood ? "" : "food "}spending recorded in{" "}
              {monthLabel(inspectedMonth)}.
            </p>
          ) : (
            <BreakdownBars
              ariaLabel={`Category breakdown for ${monthLabel(inspectedMonth)}`}
              rows={breakdown.map((row) => ({
                label: row.category.display_name,
                cents: row.cents,
                percent: row.percent,
              }))}
            />
          )}
        </div>

        <div className="grocer-dashboard-side">
        <div className="grocer-month-chart">
          <h3>Last {CHART_MONTHS} months</h3>
          <div
            className="grocer-month-bars"
            role="group"
            aria-label="Choose a month to inspect"
          >
            {months.map((month, index) => {
              const total = monthTotals[index];
              const selected = month === inspectedMonth;
              return (
                <button
                  key={month}
                  type="button"
                  className={
                    selected
                      ? "grocer-month-bar-button grocer-month-bar-selected"
                      : "grocer-month-bar-button"
                  }
                  aria-pressed={selected}
                  aria-label={`Inspect ${monthLabel(month)}, total ${formatCents(total)}`}
                  onClick={() => setInspectedMonth(month)}
                >
                  <span className="grocer-month-bar-value" aria-hidden="true">
                    {total > 0 ? formatWholeEuros(total) : ""}
                  </span>
                  <span className="grocer-month-bar-track" aria-hidden="true">
                    <span
                      className="grocer-month-bar"
                      style={{ height: `${(total / maxMonthTotal) * 100}%` }}
                    />
                  </span>
                  <span className="grocer-month-bar-label" aria-hidden="true">
                    {monthShortLabel(month)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {showPayerSplit && (
          <div className="grocer-split-section">
            <h3>Who paid</h3>
            {payers.length === 0 ? (
              <p className="grocer-note">Nothing to split this month.</p>
            ) : (
              <ul className="grocer-split-list">
                {payers.map((payer) => (
                  <li key={payer.label} className="grocer-split-row">
                    <span>{payer.label}</span>
                    <span className="grocer-breakdown-value">
                      {formatCents(payer.cents)}
                      <span className="grocer-breakdown-percent">
                        {formatPercent(payer.percent)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {showLocationSplit && (
          <div className="grocer-split-section">
            <h3>By location</h3>
            {locations.length === 0 ? (
              <p className="grocer-note">No store spending this month.</p>
            ) : (
              <BreakdownBars
                ariaLabel={`Spend by location for ${monthLabel(inspectedMonth)}`}
                rows={locations}
              />
            )}
          </div>
        )}

        </div>
      </div>
    </section>
  );
}

/** Horizontal € + % bars, biggest first (categories, locations). */
function BreakdownBars({
  ariaLabel,
  rows,
}: {
  ariaLabel: string;
  rows: Array<{ label: string; cents: number; percent: number }>;
}) {
  const maxCents = Math.max(...rows.map((row) => row.cents), 1);
  return (
    <ul className="grocer-breakdown" aria-label={ariaLabel}>
      {rows.map((row) => (
        <li key={row.label} className="grocer-breakdown-row">
          <span className="grocer-breakdown-name">{row.label}</span>
          <span className="grocer-breakdown-value">
            {formatCents(row.cents)}
            <span className="grocer-breakdown-percent">
              {formatPercent(row.percent)}
            </span>
          </span>
          <span className="grocer-breakdown-track" aria-hidden="true">
            <span
              className="grocer-breakdown-bar"
              style={{ width: `${(row.cents / maxCents) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Percent with no decimals, but never a misleading 0% for real spend. */
function formatPercent(percent: number): string {
  if (percent > 0 && percent < 0.5) return "<1%";
  return `${percent.toFixed(0)}%`;
}

/** Compact axis value: "123 €" (whole euros, chart labels only). */
function formatWholeEuros(cents: number): string {
  return `${Math.round(cents / 100)} €`;
}
