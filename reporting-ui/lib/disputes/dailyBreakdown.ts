// Pure aggregation for the Disputes > Daily tab: per person, per Australia/Sydney
// calendar day, how many disputes they raised (created_at) and how many they
// resolved (resolved_at). A dispute raised and resolved by the same person
// counts once in each measure (they are different actions).

export const SYDNEY_TZ = "Australia/Sydney";

export interface DailyDispute {
  /** Accuracy check the dispute belongs to (used by the drill-down grouping). */
  check_id?: number;
  created_at: string;
  raised_by: string | null;
  status: string;
  resolved_by: string | null;
  resolved_at: string | null;
}

export type DailyMeasure = "raised" | "resolved";

export interface DailyRow {
  /** Lower-cased, trimmed username (stable key). */
  key: string;
  /** Display name (first spelling seen). */
  person: string;
  role: string | null;
  /** Count per Sydney day ("yyyy-mm-dd"); days with no activity are absent. */
  byDay: Record<string, number>;
  total: number;
}

export interface DailyTable {
  days: string[];
  rows: DailyRow[];
  /** Per-day column totals and the grand total. */
  totals: { byDay: Record<string, number>; total: number };
}

export interface DailyBreakdown {
  raised: DailyTable;
  resolved: DailyTable;
}

export const UNKNOWN_PERSON = "Unknown";

let fmt: Intl.DateTimeFormat | null = null;

/** Sydney calendar day ("yyyy-mm-dd") of an ISO timestamp; null if unparseable. */
export function sydneyDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  fmt ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: SYDNEY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(t);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  return formatYmd(parseYmd(ymd) + n * 86_400_000);
}

/** Inclusive list of days from..to; empty when from > to. */
export function daysInRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Today's date in Sydney as "yyyy-mm-dd". */
export function sydneyToday(now: Date = new Date()): string {
  return sydneyDay(now.toISOString()) ?? formatYmd(now.getTime());
}

export type RangePresetKey = "today" | "yesterday" | "last7" | "week" | "month";

export const RANGE_PRESETS: { key: RangePresetKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "week", label: "This week (Wed\u2013Tue)" },
  { key: "month", label: "This month" },
];

/** Range for a preset, relative to `today` (a Sydney "yyyy-mm-dd"). */
export function presetRange(key: RangePresetKey, today: string): { from: string; to: string } {
  switch (key) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "week": {
      // Wednesday -> Tuesday, matching the Deputy / Weekly Report weeks.
      const dow = new Date(parseYmd(today)).getUTCDay(); // Sun=0
      const since = (dow - 3 + 7) % 7;
      const from = addDays(today, -since);
      return { from, to: addDays(from, 6) };
    }
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

function personKey(name: string | null | undefined): { key: string; person: string } {
  const person = name?.trim() ?? "";
  if (!person) return { key: "", person: UNKNOWN_PERSON };
  return { key: person.toLowerCase(), person };
}

interface MeasureEvent<T> {
  dispute: T;
  name: string | null;
  at: string | null;
}

/**
 * The single definition of what each measure counts: Raised = every dispute,
 * by raised_by at created_at; Resolved = disputes with status != open and a
 * resolved_at, by resolved_by at resolved_at. Both the table counts and the
 * drill-down read from here so they cannot drift.
 */
function measureEvents<T extends DailyDispute>(
  disputes: readonly T[],
  measure: DailyMeasure
): MeasureEvent<T>[] {
  if (measure === "raised") {
    return disputes.map((d) => ({ dispute: d, name: d.raised_by, at: d.created_at }));
  }
  return disputes
    .filter((d) => d.status !== "open" && d.resolved_at)
    .map((d) => ({ dispute: d, name: d.resolved_by, at: d.resolved_at }));
}

function buildTable(
  events: readonly MeasureEvent<unknown>[],
  days: string[],
  roles: ReadonlyMap<string, string>
): DailyTable {
  const inRange = new Set(days);
  const rows = new Map<string, DailyRow>();
  const totals = { byDay: {} as Record<string, number>, total: 0 };
  for (const e of events) {
    const day = sydneyDay(e.at);
    if (!day || !inRange.has(day)) continue;
    const { key, person } = personKey(e.name);
    let row = rows.get(key);
    if (!row) {
      row = { key, person, role: roles.get(key) ?? null, byDay: {}, total: 0 };
      rows.set(key, row);
    }
    row.byDay[day] = (row.byDay[day] ?? 0) + 1;
    row.total += 1;
    totals.byDay[day] = (totals.byDay[day] ?? 0) + 1;
    totals.total += 1;
  }
  const sorted = [...rows.values()].sort(
    (a, b) => b.total - a.total || a.person.localeCompare(b.person)
  );
  return { days, rows: sorted, totals };
}

/**
 * Build both tables for the inclusive Sydney-day range from..to.
 * `roles` maps lower-cased username -> role. Resolved counts every dispute with
 * a resolver and resolved_at whose status is not "open" (confirmed or denied).
 */
export function buildDailyBreakdown(
  disputes: readonly DailyDispute[],
  range: { from: string; to: string },
  roles: ReadonlyMap<string, string> = new Map()
): DailyBreakdown {
  const days = daysInRange(range.from, range.to);
  return {
    raised: buildTable(measureEvents(disputes, "raised"), days, roles),
    resolved: buildTable(measureEvents(disputes, "resolved"), days, roles),
  };
}

/**
 * Which cell(s) to drill into. `person` is a DailyRow.key ("" = Unknown),
 * `day` a Sydney "yyyy-mm-dd". Omit one for the person total (all days) or the
 * day total (everyone). `people` restricts to those row keys (the Daily tab's
 * person search, which the totals row follows).
 */
export interface DrillScope {
  person?: string | null;
  day?: string | null;
  people?: ReadonlySet<string> | null;
}

/**
 * The disputes behind a cell: exactly the ones buildDailyBreakdown counts for
 * the same measure, range and scope. Pass the same (already check-type
 * filtered) disputes the table was built from.
 */
export function selectDisputes<T extends DailyDispute>(
  disputes: readonly T[],
  range: { from: string; to: string },
  measure: DailyMeasure,
  scope: DrillScope = {}
): T[] {
  const inRange = new Set(daysInRange(range.from, range.to));
  const out: T[] = [];
  for (const e of measureEvents(disputes, measure)) {
    const day = sydneyDay(e.at);
    if (!day || !inRange.has(day)) continue;
    if (scope.day != null && day !== scope.day) continue;
    const { key } = personKey(e.name);
    if (scope.person != null && key !== scope.person) continue;
    if (scope.people && !scope.people.has(key)) continue;
    out.push(e.dispute);
  }
  return out;
}

/** Group disputes by accuracy check, biggest group first. */
export function groupByCheck<T extends DailyDispute>(
  disputes: readonly T[]
): { checkId: number; disputes: T[] }[] {
  const map = new Map<number, T[]>();
  for (const d of disputes) {
    const id = d.check_id ?? -1;
    const arr = map.get(id);
    if (arr) arr.push(d);
    else map.set(id, [d]);
  }
  return [...map.entries()]
    .map(([checkId, ds]) => ({ checkId, disputes: ds }))
    .sort((a, b) => b.disputes.length - a.disputes.length || a.checkId - b.checkId);
}

let clockFmt: Intl.DateTimeFormat | null = null;
/** "10/06/2025, 12:00 pm" in Sydney time; an em dash when missing or unparseable. */
export function fmtSydneyDateTime(iso: string | null | undefined): string {
  if (!iso) return "\u2014";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "\u2014";
  clockFmt ??= new Intl.DateTimeFormat("en-AU", {
    timeZone: SYDNEY_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return clockFmt.format(t);
}