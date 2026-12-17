// AFL accuracy equivalences (phase B). Each pair is checked on the timeline
// (compareInstances status through the JSON adapter) and in grading
// (gradeOverlapScoped, with and without the accuracy card scope).
import { describe, it, expect, vi } from "vitest";
import { jsonEventsToInstances, jsonAdapterOptionsForReport, type JsonEvent } from "./json-adapter";
import { compareInstances } from "./xml-compare";
import type { AflPlayerAccuracy, StoredAflPlayerAccuracy } from "./afl-player-accuracy";

vi.mock("@/lib/supabase", () => ({ supabase: { from: () => ({}) } }));
import { gradeOverlapScoped } from "@/lib/api/accuracyChecks";

const SAME = { playerName: "Ryley Hutchins", playerNumber: 18, playerUid: 215381 };
const OTHER = { playerName: "Other Player", playerNumber: 9, playerUid: 999 };

const ev = (uid: number, name: string, code: string, player = SAME): JsonEvent => ({
  uid,
  quarter: 1,
  relativeTime: 100,
  statTypeName: name,
  statTypeCode: code,
  teamName: "Waratah",
  teamUid: 10221,
  ...player,
});
const report = (allStatistics: JsonEvent[]) => ({
  q1Start: 0,
  q2Start: 1927,
  q3Start: 4263,
  q4Start: 6226,
  allParticipants: [],
  allStatistics,
});
const instances = (events: JsonEvent[]) => {
  const r = report(events);
  return jsonEventsToInstances(r.allStatistics, jsonAdapterOptionsForReport(r));
};
const timeline = (m: JsonEvent, a: JsonEvent) =>
  compareInstances(instances([m]), instances([a]), 3).rows.map((r) => r.status);

type Group = keyof Omit<AflPlayerAccuracy, "overall">;
type Case = {
  rule: string;
  master: [string, string];
  analyst: [string, string];
  group: Group;
  part: string;
};
const cases: Case[] = [
  { rule: "Hit Out vs HitOut", master: ["Hit Out", "hitout"], analyst: ["HitOut", "HitOut"], group: "other", part: "Hit Out" },
  { rule: "Hit Out vs Hit Out to Advantage", master: ["Hit Out", "hitout"], analyst: ["Hit Out to Advantage", "HitOutToAdvantage"], group: "other", part: "Hit Out" },
  { rule: "Hit Out to Advantage vs HitOut", master: ["Hit Out to Advantage", "hitouttoadvantage"], analyst: ["HitOut", "HitOut"], group: "other", part: "Hit Out" },
  { rule: "Loose vs Hard Ball Get", master: ["Loose Ball Get", "looseballget"], analyst: ["Hard Ball Get", "HardBallGet"], group: "possession", part: "Loose/Hard Ball Get" },
  { rule: "Hard vs Loose Ball Get", master: ["Hard Ball Get", "hardballget"], analyst: ["Loose Ball Get", "LooseBallGet"], group: "possession", part: "Loose/Hard Ball Get" },
  { rule: "Uncontested vs Contested Mark", master: ["Uncontested Mark", "markuncontested"], analyst: ["Contested Mark", "MarkContested"], group: "disposals", part: "Contested/Uncontested Mark" },
  { rule: "Contested vs Uncontested Mark", master: ["Contested Mark", "markcontested"], analyst: ["Uncontested Mark", "MarkUncontested"], group: "disposals", part: "Contested/Uncontested Mark" },
  { rule: "Mark i50 Deep vs Shallow", master: ["Mark i50 - Deep", "marki50deep"], analyst: ["Mark i50 - Shallow", "MarkI50Shallow"], group: "disposals", part: "Mark i50 Deep/Shallow" },
  { rule: "Mark i50 Shallow vs Deep", master: ["Mark i50 - Shallow", "marki50shallow"], analyst: ["Mark i50 - Deep", "MarkI50Deep"], group: "disposals", part: "Mark i50 Deep/Shallow" },
];
// Stats the same player/different player rule does NOT apply to: always correct
// for the same player (and still Wrong player for a different one, like any stat).
const sameStat: Case[] = [
  { rule: "Tackle Ineff vs Tackle Ineff.", master: ["Tackle Ineff", "TackleIneffective"], analyst: ["Tackle Ineff.", "TackleIneffective"], group: "defence", part: "Ineffective Tackle" },
  { rule: "Out on the full vs Out on Full", master: ["Out on the full", "outonthefull"], analyst: ["Out on Full", "OutOnFull"], group: "other", part: "Out on the Full" },
  { rule: "Out of Bounds vs Out on the full", master: ["Out of Bounds", "outofbounds"], analyst: ["Out on the full", "OutOnTheFull"], group: "other", part: "Out on the Full" },
  { rule: "Out on the full vs Out of Bounds", master: ["Out on the full", "outonthefull"], analyst: ["Out of Bounds", "OutOfBounds"], group: "other", part: "Out on the Full" },
];

const grade = (m: JsonEvent, a: JsonEvent, card?: string) =>
  gradeOverlapScoped(JSON.stringify(report([m])), JSON.stringify(report([a])), 3, "master.json", "afl", card);
const pa = (g: ReturnType<typeof gradeOverlapScoped>) => (g!.playerAccuracy as StoredAflPlayerAccuracy).both;
const part = (acc: AflPlayerAccuracy, group: Group, label: string) =>
  acc[group].parts.find((p) => p.label === label)!;

describe.each([...cases, ...sameStat])("AFL equivalence: $rule", (c) => {
  const m = (p = SAME) => ev(1, c.master[0], c.master[1], p);
  const a = (p = SAME) => ev(2, c.analyst[0], c.analyst[1], p);

  it("same player: Exact on the timeline and correct in grading", () => {
    expect(timeline(m(), a())).toEqual(["exact"]);
    for (const card of [undefined, c.group]) {
      const g = grade(m(), a(), card);
      expect(g!.result.summary.exact).toBe(1);
      expect(g!.result.summary.wrongStat).toBe(0);
      expect(pa(g).overall.pct).toBe(1);
      expect(part(pa(g), c.group, c.part)).toMatchObject({ master: 1, exact: 1 });
    }
  });

  it("different player: Wrong player (never Wrong stat) on the timeline and in grading", () => {
    expect(timeline(m(), a(OTHER))).toEqual(["wrong_player"]);
    for (const card of [undefined, c.group]) {
      const g = grade(m(), a(OTHER), card);
      expect(g!.result.summary.wrongPlayer).toBe(1);
      expect(g!.result.summary.wrongStat).toBe(0);
      expect(g!.result.summary.exact).toBe(0);
      expect(pa(g).overall.pct).toBe(0);
      expect(part(pa(g), c.group, c.part)).toMatchObject({ master: 1, exact: 0 });
    }
  });
});
