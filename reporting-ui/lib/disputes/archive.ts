// Single source of truth for the dispute archive rule. Archiving is computed,
// never stored: a dispute is archived once it was raised (created_at) MORE than
// ARCHIVE_AFTER_DAYS Australia/Sydney calendar days ago, whatever its status.
import { sydneyDay } from "./dailyBreakdown";

export const ARCHIVE_AFTER_DAYS = 14;

export interface ArchivableDispute {
  created_at: string;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Whole Sydney calendar days between created_at and now; null if unparseable. */
export function disputeAgeDays(createdAt: string, now: Date = new Date()): number | null {
  const created = sydneyDay(createdAt);
  const today = sydneyDay(now.toISOString());
  if (!created || !today) return null;
  return dayNumber(today) - dayNumber(created);
}

/** True when raised more than ARCHIVE_AFTER_DAYS Sydney calendar days ago (exactly that many is not archived). */
export function isArchived(d: ArchivableDispute, now: Date = new Date()): boolean {
  const age = disputeAgeDays(d.created_at, now);
  return age != null && age > ARCHIVE_AFTER_DAYS;
}

/** The disputes that count towards totals / default lists. */
export function excludeArchived<T extends ArchivableDispute>(
  disputes: readonly T[],
  now: Date = new Date()
): T[] {
  return disputes.filter((d) => !isArchived(d, now));
}

/** Active disputes, or all of them when archived ones are being shown. */
export function visibleDisputes<T extends ArchivableDispute>(
  disputes: readonly T[],
  showArchived: boolean,
  now: Date = new Date()
): T[] {
  return showArchived ? [...disputes] : excludeArchived(disputes, now);
}
