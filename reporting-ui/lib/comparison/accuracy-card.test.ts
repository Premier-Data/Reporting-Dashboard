import { describe, it, expect } from "vitest";
import {
  accuracyCardGroup,
  filterToAccuracyCard,
} from "./accuracy-card";
import { statInGroup, FOOTBALL_GROUPS } from "./player-accuracy";
import {
  AFL_GROUPS,
  aflClassify,
  computeAflPlayerAccuracy,
} from "./afl-player-accuracy";
import { compareInstances, type Instance } from "./xml-compare";

let seq = 0;
function inst(stat: string, mid: number): Instance {
  seq += 1;
  return {
    id: `c${seq}`,
    start: mid,
    end: mid,
    mid,
    team: "Home",
    playerNumber: 10,
    playerRaw: "10",
    stat,
    category: "",
    code: "",
  };
}

describe("statInGroup (AFL path)", () => {
  it("uses the AFL classifier to match a stat to its card", () => {
    expect(statInGroup(AFL_GROUPS.scoring, "Goal", aflClassify)).toBe(true);
    expect(statInGroup(AFL_GROUPS.scoring, "Effective Tackle", aflClassify)).toBe(
      false
    );
    expect(statInGroup(AFL_GROUPS.defence, "Pressure Act", aflClassify)).toBe(
      true
    );
  });

  it("filterToAccuracyCard scopes AFL instances with the AFL classifier", () => {
    const list = [inst("Goal", 1), inst("Pressure Act", 2), inst("Turnover", 3)];
    expect(filterToAccuracyCard(list, "afl", "scoring").map((i) => i.stat)).toEqual(
      ["Goal"]
    );
  });

  it("an AFL card with no stats in either file has no data (null, not 0%)", () => {
    const master = filterToAccuracyCard([inst("Goal", 1)], "afl", "defence");
    const analyst = filterToAccuracyCard([inst("Goal", 1)], "afl", "defence");
    expect(master).toEqual([]);
    const pa = computeAflPlayerAccuracy(
      compareInstances(master, analyst, 3).rows
    );
    expect(pa.defence.pct).toBeNull();
  });
});

describe("accuracyCardGroup / filterToAccuracyCard", () => {
  it("resolves a key per sport and ignores null/unknown keys", () => {
    expect(accuracyCardGroup("football", "defensive")).toBe(
      FOOTBALL_GROUPS.defensive
    );
    expect(accuracyCardGroup("afl", "scoring")).toBe(AFL_GROUPS.scoring);
    expect(accuracyCardGroup("football", null)).toBeNull();
    expect(accuracyCardGroup("football", "nope")).toBeNull();
    expect(accuracyCardGroup("football", "toString")).toBeNull();
    // a football key is not an AFL key
    expect(accuracyCardGroup("afl", "defensive")).toBeNull();
  });

  it("returns the list unchanged without a card", () => {
    const list = [inst("Shot", 1), inst("Interception", 2)];
    expect(filterToAccuracyCard(list, "football", null)).toBe(list);
  });

  it("a football card absent from both files yields no data rather than 0%", () => {
    const m = filterToAccuracyCard([inst("Shot", 1)], "football", "goalkeeper");
    const a = filterToAccuracyCard([inst("Shot", 1)], "football", "goalkeeper");
    expect(m).toEqual([]);
    expect(a).toEqual([]);
  });
});
