// Test helper: runs the accuracy-compare page's own pipeline for two JSON feeds
// (loadedFileFromJson -> canonical -> overlap window/edge -> compareInstances ->
// computeAflPlayerAccuracy), so tests exercise the same code path the page
// does. Mirrors app/accuracy-compare/page.tsx defaults (auto range, no card,
// no team filter, tolerance 3). Not used by production code.
import {
  jsonEventsToInstances,
  jsonAdapterOptionsForReport,
  type JsonEvent,
} from "./json-adapter";
import {
  canonicaliseTeams,
  compareInstances,
  type Instance,
} from "./xml-compare";
import { deriveOverlapWindow, pairedEdgeIds } from "./overlap-window";
import { computeAflPlayerAccuracy } from "./afl-player-accuracy";

type Feed = {
  allStatistics?: JsonEvent[];
  allParticipants?: { playerUid?: number | null; playerNumber?: number | null }[];
};

export function loadFeed(text: string): Instance[] {
  const parsed = JSON.parse(text) as Feed;
  return jsonEventsToInstances(
    parsed.allStatistics ?? [],
    jsonAdapterOptionsForReport(parsed)
  );
}

export function runPagePath(masterText: string, analystText: string, tolerance = 3) {
  const master = loadFeed(masterText);
  const analyst = loadFeed(analystText);
  const masterName = "master.json";
  const canonical = canonicaliseTeams(master, analyst, tolerance, masterName);
  const w = deriveOverlapWindow(master, analyst);
  const range = w ? { start: w.start, end: w.end } : { start: -Infinity, end: Infinity };
  const ids = pairedEdgeIds(canonical.master, canonical.analyst, tolerance, masterName);
  const edge = new Set<Instance>();
  for (const arr of [canonical.master, master])
    for (const i of arr) if (ids.master.has(i.id)) edge.add(i);
  for (const arr of [canonical.analyst, analyst])
    for (const i of arr) if (ids.analyst.has(i.id)) edge.add(i);
  const inRange = (i: Instance) =>
    (i.mid >= range.start && i.mid <= range.end) || edge.has(i);
  const m = canonical.master.filter(inRange);
  const a = canonical.analyst.filter(inRange);
  const result = compareInstances(m, a, tolerance, masterName);
  const count = (s: string) => result.rows.filter((r) => r.status === s).length;
  const golden = computeAflPlayerAccuracy(
    compareInstances(m, a, tolerance).rows
  );
  return {
    master,
    analyst,
    result,
    counts: {
      all: result.rows.length,
      exact: count("exact"),
      wrong_stat: count("wrong_stat"),
      wrong_player: count("wrong_player"),
      wrong_team: count("wrong_team"),
      missed: count("missed"),
      extra: count("extra"),
    },
    overallPct: golden.overall.pct,
  };
}
