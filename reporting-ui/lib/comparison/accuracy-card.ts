import type { Instance } from "./xml-compare";
import {
  FOOTBALL_GROUPS,
  statInGroup,
  type AccuracyGroupDef,
} from "./player-accuracy";
import { AFL_GROUPS, aflClassify } from "./afl-player-accuracy";

// Accuracy-card scoping shared by the compare page (live view) and the grader
// that writes stored checks, so a card scopes both identically.

/**
 * The card definition for a stored/selected card key under a sport. Null for a
 * null/empty/unknown key (the check is then graded on all stats, as before).
 */
export function accuracyCardGroup(
  sport: string | null | undefined,
  key: string | null | undefined
): AccuracyGroupDef | null {
  if (!key) return null;
  const groups: Record<string, AccuracyGroupDef> =
    sport === "afl" ? AFL_GROUPS : FOOTBALL_GROUPS;
  return Object.prototype.hasOwnProperty.call(groups, key) ? groups[key] : null;
}

/**
 * Several cards are stored in the single text column as their keys joined by
 * ",", sorted and de-duplicated. A single key is stored exactly as before, so
 * existing rows (one key or NULL) read back unchanged and need no migration.
 */
const CARD_SEP = ",";

/** Split a stored/selected value into its non-empty keys (unknown keys kept). */
export function parseAccuracyCardKeys(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(CARD_SEP)
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

/** Canonical stored value for a set of keys; null when none are selected. */
export function encodeAccuracyCardKeys(keys: readonly string[]): string | null {
  const uniq = Array.from(new Set(keys.filter((k) => k && !k.includes(CARD_SEP))));
  return uniq.length === 0 ? null : uniq.sort().join(CARD_SEP);
}

/**
 * The recognised card definitions in a stored/selected value (one key or
 * several). Unknown keys are skipped; empty = graded on all stats.
 */
export function accuracyCardGroups(
  sport: string | null | undefined,
  raw: string | null | undefined
): AccuracyGroupDef[] {
  const out: AccuracyGroupDef[] = [];
  for (const key of parseAccuracyCardKeys(raw)) {
    const g = accuracyCardGroup(sport, key);
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

/**
 * Keep only instances whose stat belongs to ANY selected card (the union).
 * No recognised card = unchanged.
 */
export function filterToAccuracyCard(
  instances: Instance[],
  sport: string | null | undefined,
  key: string | null | undefined
): Instance[] {
  const groups = accuracyCardGroups(sport, key);
  if (groups.length === 0) return instances;
  const classify = sport === "afl" ? aflClassify : undefined;
  return instances.filter((i) =>
    groups.some((g) => statInGroup(g, i.stat, classify))
  );
}