// Aussie Rules JSON feeds: name-only stat matching, Start Quarter, bounce timing.
// Fixtures mirror pd-810-32710 (master codes are lower-case, e.g. "centrebounce";
// analyst codes are Pascal-case, e.g. "CentreBounce"; statTypeName is shared).
import { describe, it, expect } from "vitest";
import {
  jsonEventsToInstances,
  jsonAdapterOptionsForReport,
  isAflReport,
  type JsonEvent,
} from "./json-adapter";
import { compareInstances, codeTime } from "./xml-compare";
import { filterToAccuracyCard } from "./accuracy-card";
import { computeAflPlayerAccuracy } from "./afl-player-accuracy";

const ev = (
  uid: number,
  relativeTime: number,
  statTypeName: string,
  statTypeCode: string,
  extra: Partial<JsonEvent> = {}
): JsonEvent => ({
  uid,
  quarter: 1,
  relativeTime,
  statTypeName,
  statTypeCode,
  teamName: "Waratah",
  teamUid: 10221,
  playerName: "Ryley Hutchins",
  playerNumber: 18,
  playerUid: 215381,
  ...extra,
});

const aflReport = (allStatistics: JsonEvent[]) => ({
  q1Start: 0,
  q2Start: 1927,
  q3Start: 4263,
  q4Start: 6226,
  allParticipants: [],
  allStatistics,
});

const toInstances = (r: ReturnType<typeof aflReport>) =>
  jsonEventsToInstances(r.allStatistics, jsonAdapterOptionsForReport(r));

describe("AFL JSON adapter", () => {
  it("detects an AFL report by its quarter start markers, not football", () => {
    expect(isAflReport(aflReport([]))).toBe(true);
    expect(isAflReport({ allStatistics: [] })).toBe(false);
  });

  it("matches on statTypeName only: differing statTypeCode does not change the stat", () => {
    const master = toInstances(
      aflReport([ev(1, 100, "Effective Kick", "kick"), ev(2, 200, "Effective Kick", "kickeffective")])
    );
    const analyst = toInstances(aflReport([ev(3, 100, "Effective Kick", "KickEffective")]));
    expect(new Set([...master, ...analyst].map((i) => i.stat))).toEqual(new Set(["Effective Kick"]));
  });

  it("ignores statTypeCode when the name is the same but the code would map elsewhere", () => {
    // Code "Clearance"/"Goal" are football-map codes; name-only keeps the name.
    const [i] = toInstances(aflReport([ev(1, 50, "Shot", "Goal")]));
    expect(i.stat).toBe("Shot");
  });

  it("pairs master and analyst events whose codes differ but names agree", () => {
    const master = toInstances(aflReport([ev(1, 100, "Centre Bounce", "centrebounce", { playerName: "", playerNumber: null, playerUid: 0 })]));
    const analyst = toInstances(aflReport([ev(2, 100, "Centre Bounce", "CentreBounce", { playerName: "", playerNumber: null, playerUid: 0 })]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(1);
  });

  it("keeps football (no quarter markers) code-driven", () => {
    const r = { allParticipants: [], allStatistics: [ev(1, 10, "Pass", "ShortPassEffective")] };
    const [i] = jsonEventsToInstances(r.allStatistics, jsonAdapterOptionsForReport(r));
    expect(i.stat).toBe("Short Passes Successful");
  });

  it("includes Start Quarter as 'Start Quarter' for master (code 'startquarter') and analyst ('StartQuarter')", () => {
    const m = toInstances(aflReport([ev(1, 175, "Start Quarter", "startquarter", { playerUid: 0, teamName: "" })]));
    const a = toInstances(aflReport([ev(2, 180, "Start Quarter", "StartQuarter", { playerUid: 0, teamName: "" })]));
    expect(m.map((i) => i.stat)).toEqual(["Start Quarter"]);
    expect(a.map((i) => i.stat)).toEqual(["Start Quarter"]);
  });

  it("still excludes Start Half / End Half markers by name", () => {
    const r = aflReport([ev(1, 0, "Start Half", "StartHalf"), ev(2, 9, "End Half", "EndHalf")]);
    expect(toInstances(r)).toHaveLength(0);
  });

  it("shows Centre Bounce at the file time (183s), not +6s", () => {
    const [i] = toInstances(aflReport([ev(1, 183, "Centre Bounce", "CentreBounce")]));
    expect(i.mid).toBe(183);
  });

  it("shows Around Ground Bounce at the file time (1423s), not +9s", () => {
    const [i] = toInstances(aflReport([ev(1, 1423, "Around Ground Bounce", "AroundGroundBounce")]));
    expect(i.mid).toBe(1423);
  });

  it("leaves Throw In at the file time", () => {
    const [i] = toInstances(aflReport([ev(1, 425, "Throw In", "ThrowIn")]));
    expect(i.mid).toBe(425);
  });

  it("still applies the bounce lead-in when the feed carries its own window (XML round-trip)", () => {
    const [i] = jsonEventsToInstances(
      [ev(1, 100, "Centre Bounce", "CentreBounce", { endRelativeTime: 110 })],
      { statSource: "name" }
    );
    expect(i.mid).toBe(codeTime("Centre Bounce", 100, 110));
    expect(i.mid).toBe(106);
  });

  it("football native feed keeps the bounce lead-in (rule is AFL name-mode only)", () => {
    const [i] = jsonEventsToInstances([ev(1, 100, "Ball Up", "BallUp")], {});
    expect(i.mid).toBe(codeTime(i.stat.trim(), 100, 100));
  });

  it("accuracy card grades name-only AFL instances from differing-code master/analyst", () => {
    const master = toInstances(aflReport([ev(1, 100, "Goal", "goal"), ev(2, 200, "Pressure Act", "pressureact")]));
    const analyst = toInstances(aflReport([ev(3, 101, "Goal", "Goal"), ev(4, 200, "Pressure Act", "PressureAct")]));
    const m = filterToAccuracyCard(master, "afl", "scoring");
    const a = filterToAccuracyCard(analyst, "afl", "scoring");
    expect(m.map((i) => i.stat)).toEqual(["Goal"]);
    const pa = computeAflPlayerAccuracy(compareInstances(m, a, 3).rows);
    expect(pa.scoring.pct).toBe(1);
  });
});