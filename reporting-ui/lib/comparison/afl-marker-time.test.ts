// Regression: in AFL every stat displays at its JSON relativeTime (no lead-in
// offsets). Runs a trimmed copy of the pd-810-32710 Master/Analyst feeds
// through the accuracy-compare page's own pipeline (runPagePath).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { runPagePath } from "./page-compare-path";

const dir = path.join(__dirname, "__fixtures__");
const masterText = fs.readFileSync(path.join(dir, "pd-810-32710-master-trimmed.json"), "utf8");
const analystText = fs.readFileSync(path.join(dir, "pd-810-32710-analyst-trimmed.json"), "utf8");
const run = runPagePath(masterText, analystText);

type Ev = { statTypeName: string; relativeTime: number };
const firstFileTime = (text: string, names: string[]) =>
  Math.min(
    ...(JSON.parse(text).allStatistics as Ev[])
      .filter((e) => names.includes(e.statTypeName))
      .map((e) => e.relativeTime)
  );
const firstShown = (list: { stat: string; mid: number }[], stat: string) =>
  Math.min(...list.filter((i) => i.stat === stat).map((i) => i.mid));

describe("AFL marker display time equals file relativeTime (pd-810-32710 fixture)", () => {
  const cases: [string, string[], string[]][] = [
    // [displayed stat, master file names, analyst file names]
    ["Centre Bounce", ["Centre Bounce"], ["Centre Bounce"]],
    ["Throw In", ["Boundary Throw", "Throw In"], ["Throw In"]],
    ["Around Ground Bounce", ["Around Ground Bounce"], ["Around Ground Bounce"]],
    ["Start Quarter", ["Start Quarter"], ["Start Quarter"]],
  ];
  for (const [stat, mNames, aNames] of cases) {
    it(`${stat}: master and analyst show at relativeTime`, () => {
      expect(firstShown(run.master, stat)).toBe(firstFileTime(masterText, mNames));
      expect(firstShown(run.analyst, stat)).toBe(firstFileTime(analystText, aNames));
    });
  }

  it("first Centre Bounce is 182s (Master) / 183s (Analyst), not +6s", () => {
    expect(firstShown(run.master, "Centre Bounce")).toBe(182);
    expect(firstShown(run.analyst, "Centre Bounce")).toBe(183);
  });
});
