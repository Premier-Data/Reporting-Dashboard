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

/** Keep only instances whose stat belongs to the card. No card = unchanged. */
export function filterToAccuracyCard(
  instances: Instance[],
  sport: string | null | undefined,
  key: string | null | undefined
): Instance[] {
  const group = accuracyCardGroup(sport, key);
  if (!group) return instances;
  const classify = sport === "afl" ? aflClassify : undefined;
  return instances.filter((i) => statInGroup(group, i.stat, classify));
}
