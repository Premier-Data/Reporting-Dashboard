import type { Instance } from "@/lib/comparison/xml-compare";
import { serializeInstances } from "@/lib/comparison/xml-compare";
import { buildInstancesJsonDownload } from "@/lib/comparison/json-adapter";

/** Replace characters Windows forbids in file names and trim trailing dots/spaces. */
export function sanitiseFileNamePart(s: string): string {
  return s
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim();
}

/** yyyy-mm-dd from an ISO-ish date string; falls back to "unknown-date". */
export function dateStamp(date: string | null | undefined): string {
  if (!date) return "unknown-date";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(date);
  if (m) return m[1];
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? "unknown-date" : d.toISOString().slice(0, 10);
}

/** "<master label> - <analyst> - <yyyy-mm-dd>.<ext>", Windows-safe. */
export function buildAnalystCheckFileName(
  masterLabel: string,
  analyst: string,
  date: string | null | undefined,
  format: "xml" | "json"
): string {
  const label =
    sanitiseFileNamePart((masterLabel || "").replace(/\.(xml|json)$/i, "")) ||
    "master";
  const who = sanitiseFileNamePart(analyst || "") || "analyst";
  return `${label} - ${who} - ${dateStamp(date)}.${format}`;
}

/** Serialise parsed analyst instances; same shapes as the master download. */
export function serializeAnalystExport(
  instances: Instance[],
  format: "xml" | "json"
): string {
  return format === "json"
    ? buildInstancesJsonDownload("analyst", instances).json
    : serializeInstances(instances);
}
