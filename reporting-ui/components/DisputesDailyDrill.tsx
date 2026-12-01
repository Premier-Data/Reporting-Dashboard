"use client";

import { useEffect, useMemo } from "react";
import { Clock, Flag, Video, X } from "lucide-react";
import { disputeCategoryLabel, type Dispute } from "@/lib/api/disputes";
import { statusLabel } from "@/components/DisputesPanel";
import { fmtSydneyDateTime, groupByCheck } from "@/lib/disputes/dailyBreakdown";

export interface DrillCheckInfo {
  label: string;
  masterFile: string;
  analyst: string;
}

function fmtTime(t: number | null): string {
  if (t == null) return "\u2014";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function statusBadge(status: Dispute["status"]): string {
  return status === "confirmed"
    ? "bg-emerald-100 text-emerald-700"
    : status === "denied"
      ? "bg-sky-100 text-sky-700"
      : "bg-amber-100 text-amber-700";
}

/**
 * Docked panel listing the disputes behind a Daily-tab number, grouped by
 * accuracy check. Rows show the same fields as the Disputes tab, with times in
 * Sydney time.
 */
export default function DisputesDailyDrill({
  title,
  subtitle,
  disputes,
  checkInfo,
  onReview,
  onViewMaster,
  onClose,
}: {
  title: string;
  subtitle: string;
  /** Exactly the disputes counted in the clicked cell. */
  disputes: readonly Dispute[];
  checkInfo: (checkId: number) => DrillCheckInfo;
  onReview: (d: Dispute) => void;
  /** Open the By master tab for a master file name (admins only). */
  onViewMaster?: (masterFile: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const groups = useMemo(
    () =>
      groupByCheck(disputes).map((g) => ({
        ...g,
        info: checkInfo(g.checkId),
        disputes: [...g.disputes].sort((a, b) => (a.code_time ?? 0) - (b.code_time ?? 0)),
      })),
    [disputes, checkInfo]
  );

  return (
    <div
      role="dialog"
      aria-label={title}
      className="fixed right-4 top-20 z-40 flex max-h-[calc(100vh-6rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ring-1 ring-black/5"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">
            {subtitle} &middot; {disputes.length} dispute{disputes.length === 1 ? "" : "s"} in {groups.length} check
            {groups.length === 1 ? "" : "s"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          aria-label="Close"
          title="Close (Esc)"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X size={16} />
        </button>
      </div>
      <div className="space-y-4 overflow-y-auto p-3">
        {groups.map((g) => (
          <section key={g.checkId}>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <h3 className="text-sm font-semibold text-slate-800">
                {g.info.label}
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                  {g.disputes.length}
                </span>
              </h3>
              {onViewMaster && g.info.masterFile && (
                <button
                  type="button"
                  onClick={() => onViewMaster(g.info.masterFile)}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  View all disputes for this master
                </button>
              )}
            </div>
            <p className="mb-1.5 truncate text-xs text-slate-400" title={g.info.masterFile || undefined}>
              {g.info.masterFile ? `Master: ${g.info.masterFile}` : "Master: \u2014"}
              {g.info.analyst ? ` \u00b7 Analyst: ${g.info.analyst}` : ""}
            </p>
            <div className="space-y-2">
              {g.disputes.map((d) => (
                <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Flag size={14} className="text-amber-600" />
                      <span className="font-semibold text-slate-800">{d.stat || "\u2014"}</span>
                      <span className="text-slate-500">
                        {d.side === "master" ? "Master" : "Analyst"}
                        {d.team ? ` \u00b7 ${d.team}` : ""}
                        {d.player ? ` \u00b7 ${d.player}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Clock size={11} /> {fmtTime(d.code_time)}
                      </span>
                      <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        {disputeCategoryLabel(d.category)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onReview(d)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700"
                        title="Review this instance in the video"
                      >
                        <Video size={12} /> Review
                      </button>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadge(d.status)}`}
                      >
                        {statusLabel(d.status)}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500">
                    <span>
                      Raised by {d.raised_by || "\u2014"} &middot; {fmtSydneyDateTime(d.created_at)}
                    </span>
                    {d.status !== "open" && (
                      <span>
                        Resolved by {d.resolved_by || "\u2014"} &middot; {fmtSydneyDateTime(d.resolved_at)}
                      </span>
                    )}
                    {d.reason && <span>Reason: {d.reason}</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}