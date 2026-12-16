import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ListIcon, PersonIcon, SlidersIcon } from "../../shared/components/icons";
import { QuietActionButton } from "../../shared/components/QuietActionButton";
import type { CategoryRow } from "../../shared/db/grocerTypes";
import { readStoredJson, writeStoredJson } from "../../shared/lib/storage";
import { TopProductsModal } from "./CategoryExamplesModal";
import { DisplayOptionsDrawer } from "./DisplayOptionsDrawer";
import { PayerNamesEditor } from "./PayerNamesEditor";
import {
  fetchPayerNames,
  payerNameMap,
  type PayerNamesState,
} from "./payerNames";
import { FALLBACK_CATEGORIES } from "./grocerData";
import { formatCents } from "./receiptDraft";
import {
  aggregateSpending,
  categoryBreakdown,
  topProducts,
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
 * (non-food on, Takeout off, payer and location splits off) live in a
 * drawer behind a quiet borderless button under the header,
 * persisted in localStorage; opposite it, a matching button opens
 * the top-products modal for the inspected month.
 */

const CHART_MONTHS = 6;

interface SpendingDashboardProps {
  categories: CategoryRow[];
  /** Signed-in user, for saving who-paid name mappings. */
  userId: string;
  /** Bump to refetch, e.g. after saving a receipt. */
  refreshKey: number;
}

export function SpendingDashboard({
  categories,
  userId,
  refreshKey,
}: SpendingDashboardProps) {
  // Until the categories table answers (or if it cannot), the seeded
  // list keeps the breakdown at its full, stable row count.
  const effectiveCategories =
    categories.length > 0 ? categories : FALLBACK_CATEGORIES;
  const [lines, setLines] = useState<SpendingLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toggles, setToggles] = useState<DashboardToggles>(() =>
    parseDashboardToggles(readStoredJson(DASHBOARD_TOGGLES_STORAGE_KEY)),
  );
  const { includeNonFood, includeTakeout, showPayerSplit, showLocationSplit } =
    toggles;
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
  const [payerNames, setPayerNames] = useState<PayerNamesState>({
    mappings: [],
    available: true,
  });
  const loadPayerNames = useCallback(async () => {
    try {
      setPayerNames(await fetchPayerNames());
    } catch {
      // Names are a label nicety: on failure keep card numbers.
      setPayerNames({ mappings: [], available: false });
    }
  }, []);
  useEffect(() => {
    void loadPayerNames();
  }, [loadPayerNames, refreshKey]);
  const [payerNamesOpen, setPayerNamesOpen] = useState(false);
  const payerNamesButtonRef = useRef<HTMLButtonElement>(null);
  const closePayerNames = useCallback(() => {
    setPayerNamesOpen(false);
    payerNamesButtonRef.current?.focus();
  }, []);
  const [topProductsOpen, setTopProductsOpen] = useState(false);
  const topProductsButtonRef = useRef<HTMLButtonElement>(null);
  const closeTopProducts = useCallback(() => {
    setTopProductsOpen(false);
    topProductsButtonRef.current?.focus();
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
        : aggregateSpending(
            lines,
            effectiveCategories,
            includeNonFood,
            includeTakeout,
            payerNameMap(payerNames.mappings),
          ),
    [lines, effectiveCategories, includeNonFood, includeTakeout, payerNames],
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
          Your spending graphs will appear here once you save a receipt
          from the last six months.
        </p>
      </section>
    );
  }

  const inspected = spendingByMonth.get(inspectedMonth);
  const inspectedTotal = inspected?.totalCents ?? 0;
  const comparison = monthComparison(
    lines,
    effectiveCategories,
    includeNonFood,
    inspectedMonth,
    new Date(),
    includeTakeout,
  );
  const breakdown = categoryBreakdown(
    inspected,
    effectiveCategories,
    includeNonFood,
    includeTakeout,
  );
  const groups = topProducts(
    lines,
    effectiveCategories,
    includeNonFood,
    inspectedMonth,
    5,
    includeTakeout,
  );
  const payers = payerBreakdown(inspected);
  const locations = locationBreakdown(inspected);
  const monthTotals = months.map(
    (month) => spendingByMonth.get(month)?.totalCents ?? 0,
  );
  const maxMonthTotal = Math.max(...monthTotals, 1);

  return (
    <>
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
        <QuietActionButton
          ref={topProductsButtonRef}
          icon={<ListIcon />}
          iconPosition="leading"
          aria-haspopup="dialog"
          aria-expanded={topProductsOpen}
          onClick={() => setTopProductsOpen(true)}
        >
          Top products
        </QuietActionButton>
        <QuietActionButton
          ref={optionsButtonRef}
          icon={<SlidersIcon />}
          aria-haspopup="dialog"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen(true)}
        >
          Display options
        </QuietActionButton>
      </div>
      <DisplayOptionsDrawer
        open={optionsOpen}
        toggles={toggles}
        onChange={updateToggles}
        onClose={closeOptions}
      />
      <PayerNamesEditor
        open={payerNamesOpen}
        userId={userId}
        mappings={payerNames.mappings}
        available={payerNames.available}
        onChanged={() => void loadPayerNames()}
        onClose={closePayerNames}
      />
      <TopProductsModal
        open={topProductsOpen}
        monthLabel={monthLabel(inspectedMonth)}
        groups={groups}
        onClose={closeTopProducts}
      />
      {/* Wide screens: categories in the main column, the month
          chart stretched full-height in the side column. Optional
          splits are separate cards below, so their height can never
          move the month buttons. On mobile the wrappers dissolve
          (display: contents) and CSS order keeps categories first,
          month chart last. */}
      <div className="grocer-dashboard-body">
        <div className="grocer-dashboard-main">
          <h3 className="grocer-dashboard-main-heading">By category</h3>
          {inspectedTotal <= 0 && (
            <p className="sr-only">
              No {includeNonFood ? "" : "food "}spending recorded in{" "}
              {monthLabel(inspectedMonth)}.
            </p>
          )}
          {/* All categories, always: empty rows keep the box one
              height whichever month is inspected. */}
          <BreakdownBars
            ariaLabel={`Category breakdown for ${monthLabel(inspectedMonth)}`}
            rows={breakdown.map((row) => ({
              label: row.category.display_name,
              cents: row.cents,
              percent: row.percent,
              excluded: row.excluded,
              muted: !row.excluded && row.cents <= 0,
              srNote: row.excluded
                ? `, ${formatCents(row.cents)} not counted`
                : undefined,
            }))}
          />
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
                  <span
                    className="grocer-month-bar-track"
                    aria-hidden="true"
                    style={
                      {
                        "--month-bar-height": `${(total / maxMonthTotal) * 100}%`,
                      } as CSSProperties
                    }
                  >
                    <span className="grocer-month-bar-value">
                      {total > 0 ? formatWholeEuros(total) : ""}
                    </span>
                    <span className="grocer-month-bar" />
                  </span>
                  <span className="grocer-month-bar-label" aria-hidden="true">
                    {monthShortLabel(month)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        </div>
      </div>
    </section>

    {(showPayerSplit || showLocationSplit) && (
      <div className="grocer-split-cards">
        {showPayerSplit && (
          <section className="grocer-card grocer-split-card" aria-label="Who paid">
            <div className="grocer-split-card-head">
              <h2>Who paid</h2>
              <QuietActionButton
                ref={payerNamesButtonRef}
                className="grocer-payer-names-button"
                icon={<PersonIcon />}
                aria-haspopup="dialog"
                aria-expanded={payerNamesOpen}
                onClick={() => setPayerNamesOpen(true)}
              >
                Names
              </QuietActionButton>
            </div>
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
          </section>
        )}

        {showLocationSplit && (
          <section className="grocer-card grocer-split-card" aria-label="By location">
            <h2>By location</h2>
            {locations.length === 0 ? (
              <p className="grocer-note">No store spending this month.</p>
            ) : (
              <BreakdownBars
                ariaLabel={`Spend by location for ${monthLabel(inspectedMonth)}`}
                rows={locations}
              />
            )}
          </section>
        )}
      </div>
    )}
    </>
  );
}

interface BreakdownRow {
  label: string;
  cents: number;
  percent: number;
  /** Left out by a toggle: empty bar, "excluded" instead of a value. */
  excluded?: boolean;
  /** Empty row: rendered muted so real spend stands out. */
  muted?: boolean;
  /** Extra screen-reader text after the value. */
  srNote?: string;
}

/** Horizontal € + % bars, biggest first (categories, locations). */
function BreakdownBars({
  ariaLabel,
  rows,
}: {
  ariaLabel: string;
  rows: BreakdownRow[];
}) {
  // Excluded amounts do not count, so they must not scale the bars.
  const maxCents = Math.max(
    ...rows.filter((row) => !row.excluded).map((row) => row.cents),
    1,
  );
  return (
    <ul className="grocer-breakdown" aria-label={ariaLabel}>
      {rows.map((row) => {
        const barPercent =
          row.excluded || row.cents <= 0
            ? 0
            : (row.cents / maxCents) * 100;
        return (
          <li
            key={row.label}
            className={
              row.excluded || row.muted
                ? "grocer-breakdown-row grocer-breakdown-row-muted"
                : "grocer-breakdown-row"
            }
          >
            <span className="grocer-breakdown-name">{row.label}</span>
            <span
              className={
                row.excluded
                  ? "grocer-breakdown-value grocer-breakdown-value-excluded"
                  : "grocer-breakdown-value"
              }
            >
              {row.excluded ? (
                <>
                  excluded
                  {row.srNote !== undefined && (
                    <span className="sr-only">{row.srNote}</span>
                  )}
                </>
              ) : (
                <>
                  {formatCents(row.cents)}
                  <span className="grocer-breakdown-percent">
                    {formatPercent(row.percent)}
                  </span>
                </>
              )}
            </span>
            <span className="grocer-breakdown-track" aria-hidden="true">
              <span
                className="grocer-breakdown-bar"
                style={{
                  width: `${barPercent}%`,
                  // No minimum nub on an empty bar.
                  minWidth: barPercent === 0 ? 0 : undefined,
                }}
              />
            </span>
          </li>
        );
      })}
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
