"use client";
import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import SortableTh from "@/components/UI/SortableTh";
import { useTableSort, type SortColumn } from "@/lib/tableSort";
import { listUsers, ROLE_LABELS, type Role } from "@/lib/api/auth";
import type { Dispute } from "@/lib/api/disputes";
import DisputesDailyDrill, { type DrillCheckInfo } from "@/components/DisputesDailyDrill";
import {
  RANGE_PRESETS,
  buildDailyBreakdown,
  daysInRange,
  presetRange,
  selectDisputes,
  sydneyToday,
  type DrillScope,
  type DailyMeasure,
  type DailyRow,
} from "@/lib/disputes/dailyBreakdown";
import {
  CHECK_TYPE_ORDER,
  checkTypeLabel,
  type CheckTypeFilter,
} from "@/lib/disputes/checkTypeFilter";

type Key = "person" | "role" | "total";

const COLUMNS: Record<Key, SortColumn<DailyRow>> = {
  person: { value: (r) => r.person },
  role: { value: (r) => r.role },
  total: { value: (r) => r.total, defaultDir: "desc" },
};

// Guard against a range so wide the table is unusable.
const MAX_DAYS = 92;

function roleLabel(r: string | null): string {
  return r && r in ROLE_LABELS ? ROLE_LABELS[r as Role] : "\u2014";
}

/** "yyyy-mm-dd" -> "Wed 11/06" (header) */
function shortDay(ymd: string): { dow: string; dm: string } {
  const [y, m, d] = ymd.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-AU", {
    weekday: "short",
    timeZone: "UTC",
  });
  return { dow, dm: `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}` };
}

export default function DisputesDaily({
  disputes,
  checkType,
  onCheckTypeChange,
  typeCounts,
  checkInfo,
  onReview,
  onViewMaster,
}: {
  /** Already restricted to the page-wide check type. */
  disputes: readonly Dispute[];
  checkType: CheckTypeFilter;
  onCheckTypeChange: (g: CheckTypeFilter) => void;
  typeCounts: Record<CheckTypeFilter, number>;
  checkInfo: (checkId: number) => DrillCheckInfo;
  onReview: (d: Dispute) => void;
  onViewMaster?: (masterFile: string) => void;
}) {
  const [range, setRange] = useState(() => presetRange("last7", sydneyToday()));
  const [measure, setMeasure] = useState<DailyMeasure>("raised");
  const [search, setSearch] = useState("");
  const [roles, setRoles] = useState<Map<string, string>>(new Map());
  const [drill, setDrill] = useState<{ measure: DailyMeasure; scope: DrillScope; title: string; subtitle: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    listUsers()
      .then((users) => {
        if (cancelled) return;
        setRoles(new Map(users.map((u) => [u.username.trim().toLowerCase(), u.role])));
      })
      .catch((e) => console.error("Failed loading user roles:", e));
    return () => {
      cancelled = true;
    };
  }, []);

  const validRange = range.from !== "" && range.to !== "" && range.from <= range.to;
  const dayCount = validRange ? daysInRange(range.from, range.to).length : 0;
  const tooWide = dayCount > MAX_DAYS;
  const effective = validRange && !tooWide ? range : { from: range.to || range.from, to: range.to || range.from };

  const breakdown = useMemo(
    () => buildDailyBreakdown(disputes, validRange && !tooWide ? range : { from: "1", to: "0" }, roles),
    [disputes, range, roles, validRange, tooWide]
  );
  const table = breakdown[measure];

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => (q ? table.rows.filter((r) => r.person.toLowerCase().includes(q)) : table.rows),
    [table.rows, q]
  );
  const { rows, sort } = useTableSort<DailyRow, Key>(filtered, {
    columns: COLUMNS,
    initialKey: "total",
    initialDir: "desc",
    tiebreak: (a, b) => a.person.localeCompare(b.person),
  });

  // Totals row follows the search so it matches the visible rows.
  const totals = useMemo(() => {
    if (!q) return table.totals;
    const byDay: Record<string, number> = {};
    let total = 0;
    for (const r of filtered) {
      total += r.total;
      for (const [d, n] of Object.entries(r.byDay)) byDay[d] = (byDay[d] ?? 0) + n;
    }
    return { byDay, total };
  }, [table.totals, filtered, q]);

  const activeRange = validRange && !tooWide ? range : { from: "1", to: "0" };
  const drillDisputes = useMemo(
    () => (drill ? selectDisputes(disputes, activeRange, drill.measure, drill.scope) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drill, disputes, range, validRange, tooWide]
  );
  // The totals row follows the person search, so its drill-down does too.
  const searchKeys = useMemo(() => (q ? new Set(filtered.map((r) => r.key)) : null), [q, filtered]);
  function openDrill(scope: DrillScope, who: string, when: string) {
    const label = measure === "raised" ? "Raised" : "Resolved";
    setDrill({ measure, scope, title: `${label} \u00b7 ${who}`, subtitle: when });
  }
  const fullDay = (d: string) => {
    const s = shortDay(d);
    return `${s.dow} ${s.dm}`;
  };
  const rangeLabel = `${effective.from} to ${effective.to}`;
  const cellBtn =
    "w-full rounded px-1 text-right tabular-nums hover:bg-sky-50 hover:text-sky-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

  const measureLabel = measure === "raised" ? "Raised" : "Resolved";

  async function exportXlsx() {
    try {
      const { downloadDisputeDailyExcel } = await import("@/lib/exports/disputeDailyExcel");
      await downloadDisputeDailyExcel(
        { days: table.days, rows, totals },
        measureLabel,
        `${effective.from} to ${effective.to}`,
        roleLabel
      );
    } catch (e) {
      console.error("Daily export failed:", e);
      alert("Export failed. Please try again.");
    }
  }

  const inputCls =
    "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 outline-none focus:border-slate-500";
  const TH = "px-3 py-2.5 text-right text-xs font-semibold text-slate-500";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          From
          <input
            type="date"
            value={range.from}
            onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
            className={inputCls}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          To
          <input
            type="date"
            value={range.to}
            onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
            className={inputCls}
          />
        </label>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date presets">
          {RANGE_PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setRange(presetRange(p.key, sydneyToday()))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5" role="group" aria-label="Measure">
          {(["raised", "resolved"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMeasure(m)}
              aria-pressed={measure === m}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                measure === m
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {m === "raised" ? "Raised" : "Resolved"}
              <span className="ml-1.5 opacity-70">{breakdown[m].totals.total}</span>
            </button>
          ))}
        </div>
        <select
          value={checkType}
          onChange={(e) => onCheckTypeChange(e.target.value as CheckTypeFilter)}
          className={inputCls}
          aria-label="Filter by check type"
        >
          <option value="all">All check types ({typeCounts.all})</option>
          {CHECK_TYPE_ORDER.filter(
            (g) => g !== "other" || typeCounts.other > 0 || checkType === "other"
          ).map((g) => (
            <option key={g} value={g}>
              {checkTypeLabel(g)} ({typeCounts[g]})
            </option>
          ))}
        </select>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={"Search person\u2026"}
          className="ml-auto w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <button
          onClick={exportXlsx}
          disabled={rows.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Download size={13} /> Export
        </button>
      </div>

      {!validRange ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          Pick a From and To date (From must not be after To).
        </div>
      ) : tooWide ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          The range is {dayCount} days. Pick {MAX_DAYS} days or fewer.
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          No disputes {measure} in this range.
        </div>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-max min-w-full border-collapse text-sm">
            <thead>
              <tr>
                <SortableTh
                  sort={sort}
                  sortKey="person"
                  className="sticky left-0 top-0 z-30 min-w-[11rem] border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-500"
                >
                  Person
                </SortableTh>
                <SortableTh
                  sort={sort}
                  sortKey="role"
                  className="sticky top-0 z-20 min-w-[7rem] border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-500"
                >
                  Role
                </SortableTh>
                {table.days.map((d) => {
                  const s = shortDay(d);
                  return (
                    <th
                      key={d}
                      scope="col"
                      className={`${TH} sticky top-0 z-20 min-w-[4rem] border-b border-slate-200 bg-slate-50`}
                    >
                      <div>{s.dow}</div>
                      <div className="font-normal">{s.dm}</div>
                    </th>
                  );
                })}
                <SortableTh
                  sort={sort}
                  sortKey="total"
                  className={`${TH} sticky top-0 z-20 min-w-[5rem] border-b border-l border-slate-200 bg-slate-50`}
                >
                  Total
                </SortableTh>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="sticky left-0 z-10 border-r border-slate-100 bg-white px-3 py-2 font-medium whitespace-nowrap text-slate-800">
                    {r.person}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-600">{roleLabel(r.role)}</td>
                  {table.days.map((d) => {
                    const n = r.byDay[d] ?? 0;
                    return (
                      <td
                        key={d}
                        className={`px-3 py-2 text-right tabular-nums ${n ? "text-slate-800" : "text-slate-300"}`}
                      >
                        {n ? (
                          <button
                            type="button"
                            className={cellBtn}
                            title={`View the ${n} dispute${n === 1 ? "" : "s"}`}
                            aria-label={`${r.person}, ${fullDay(d)}: ${n} ${measureLabel.toLowerCase()}. View disputes`}
                            onClick={() => openDrill({ person: r.key, day: d }, r.person, fullDay(d))}
                          >
                            {n}
                          </button>
                        ) : (
                          "\u2013"
                        )}
                      </td>
                    );
                  })}
                  <td className="border-l border-slate-100 px-3 py-2 text-right font-semibold tabular-nums">
                    {r.total ? (
                      <button
                        type="button"
                        className={cellBtn}
                        title={`View the ${r.total} dispute${r.total === 1 ? "" : "s"}`}
                        aria-label={`${r.person}, total: ${r.total} ${measureLabel.toLowerCase()}. View disputes`}
                        onClick={() => openDrill({ person: r.key }, r.person, rangeLabel)}
                      >
                        {r.total}
                      </button>
                    ) : (
                      0
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="sticky bottom-0 left-0 z-20 border-t-2 border-r border-slate-300 bg-slate-50 px-3 py-2.5">
                  Total
                </td>
                <td className="sticky bottom-0 z-10 border-t-2 border-slate-300 bg-slate-50" />
                {table.days.map((d) => (
                  <td
                    key={d}
                    className="sticky bottom-0 z-10 border-t-2 border-slate-300 bg-slate-50 px-3 py-2.5 text-right tabular-nums"
                  >
                    {totals.byDay[d] ? (
                      <button
                        type="button"
                        className={cellBtn}
                        title={`View the ${totals.byDay[d]} dispute${totals.byDay[d] === 1 ? "" : "s"}`}
                        aria-label={`${fullDay(d)}, everyone: ${totals.byDay[d]} ${measureLabel.toLowerCase()}. View disputes`}
                        onClick={() => openDrill({ day: d, people: searchKeys }, "Everyone", fullDay(d))}
                      >
                        {totals.byDay[d]}
                      </button>
                    ) : (
                      0
                    )}
                  </td>
                ))}
                <td className="sticky bottom-0 z-10 border-l border-t-2 border-slate-300 bg-slate-50 px-3 py-2.5 text-right tabular-nums">
                  {totals.total ? (
                    <button
                      type="button"
                      className={cellBtn}
                      title={`View the ${totals.total} dispute${totals.total === 1 ? "" : "s"}`}
                      aria-label={`Everyone, total: ${totals.total} ${measureLabel.toLowerCase()}. View disputes`}
                      onClick={() => openDrill({ people: searchKeys }, "Everyone", rangeLabel)}
                    >
                      {totals.total}
                    </button>
                  ) : (
                    0
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {drill && (
        <DisputesDailyDrill
          title={drill.title}
          subtitle={drill.subtitle}
          disputes={drillDisputes}
          checkInfo={checkInfo}
          onReview={onReview}
          onViewMaster={
            onViewMaster
              ? (f) => {
                  setDrill(null);
                  onViewMaster(f);
                }
              : undefined
          }
          onClose={() => setDrill(null)}
        />
      )}
      <p className="mt-3 text-xs text-slate-500">
        Days are Australia/Sydney calendar days. Raised = disputes created by the person that day; Resolved = disputes
        confirmed or denied by the person that day (analysts and supervisors). A dispute raised and resolved by the same
        person counts in both. Role is from the user accounts list; &ldquo;&mdash;&rdquo; means no matching account.
      </p>
    </div>
  );
}
