import { beforeEach, describe, expect, it, vi } from "vitest";

// ---- Minimal in-memory supabase fake (insert/select/update, common filters) ----
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ rows: [] as Row[], nextId: 100 }));

vi.mock("@/lib/supabase", () => {
  function builder() {
    const f: ((r: Row) => boolean)[] = [];
    let cols: string | null = null;
    let op: "select" | "insert" | "update" = "select";
    let payload: Row = {};
    let single = false;
    let limit = Infinity;
    const run = () => {
      if (op === "insert") {
        const r = { id: db.nextId++, deleted_at: null, ...payload };
        db.rows.push(r);
        return { data: { ...r }, error: null };
      }
      const rows = db.rows.filter((r) => f.every((fn) => fn(r)));
      if (op === "update") {
        for (const r of rows) Object.assign(r, payload);
        return single
          ? { data: rows[0] ? { ...rows[0] } : null, error: null }
          : { data: null, error: null };
      }
      const names =
        cols && cols !== "*" ? cols.split(",").map((s) => s.trim()) : null;
      const proj = rows.slice(0, limit).map((r) => {
        if (!names) return { ...r };
        const o: Row = {};
        for (const n of names) o[n] = r[n];
        return o;
      });
      if (single) {
        return proj[0]
          ? { data: proj[0], error: null }
          : { data: null, error: { message: "no rows" } };
      }
      return { data: proj, error: null };
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: (c?: string) => ((cols = c ?? "*"), b),
      insert: (p: Row) => ((op = "insert"), (payload = p), b),
      update: (p: Row) => ((op = "update"), (payload = p), b),
      eq: (c: string, v: unknown) => (f.push((r) => r[c] === v), b),
      gt: (c: string, v: number) => (f.push((r) => (r[c] as number) > v), b),
      is: (c: string, v: null) => (f.push((r) => (r[c] ?? null) === v), b),
      order: () => b,
      limit: (n: number) => ((limit = n), b),
      single: () => ((single = true), b),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(res, rej),
    };
    return b;
  }
  return { supabase: { from: () => builder() } };
});

import {
  gradeOverlapScoped,
  regradeAllChecks,
  saveAccuracyCheck,
  updateAccuracyCheck,
} from "./accuracyChecks";
import type { StoredPlayerAccuracy } from "@/lib/comparison/player-accuracy";
import type { ComparisonResult } from "@/lib/comparison/xml-compare";

function xml(items: { stat: string; t: number }[]): string {
  const body = items
    .map(
      (it, n) =>
        `<instance><ID>${n + 1}</ID><start>${it.t}</start><end>${it.t}</end>` +
        `<code>Home - #7. Bob</code>` +
        `<label><group>Team</group><text>Home</text></label>` +
        `<label><group>Player</group><text>07 Bob</text></label>` +
        `<label><group>Stat</group><text>${it.stat}</text></label></instance>`
    )
    .join("");
  return `<file><ALL_INSTANCES>${body}</ALL_INSTANCES></file>`;
}

// Master codes two defensive stats. The analyst matches them and also codes a
// stray offensive Shot that is not part of the compared (defensive) card.
const MASTER = xml([
  { stat: "Interception", t: 10 },
  { stat: "Interception", t: 20 },
]);
const ANALYST = xml([
  { stat: "Interception", t: 10 },
  { stat: "Interception", t: 20 },
  { stat: "Shot", t: 15 },
]);
const NAME = "master.xml";

const pa = (g: ReturnType<typeof gradeOverlapScoped>) =>
  g!.playerAccuracy as StoredPlayerAccuracy;

beforeEach(() => {
  db.rows = [];
  db.nextId = 100;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("gradeOverlapScoped with an accuracy card", () => {
  it("without a card (null/undefined/unknown) grades all stats as before", () => {
    const base = gradeOverlapScoped(MASTER, ANALYST, 3, NAME, "football");
    expect(base!.result.summary.extra).toBe(1);
    expect(pa(base).both.offensive.pct).toBe(0); // stray Shot -> 0%
    for (const card of [null, undefined, "not-a-card"]) {
      const g = gradeOverlapScoped(MASTER, ANALYST, 3, NAME, "football", card);
      expect(g!.result.summary).toEqual(base!.result.summary);
      expect(g!.playerAccuracy).toEqual(base!.playerAccuracy);
    }
  });

  it("with a card, stray out-of-card stats do not affect the grade", () => {
    const g = gradeOverlapScoped(MASTER, ANALYST, 3, NAME, "football", "defensive");
    expect(g!.result.summary.extra).toBe(0);
    expect(g!.result.summary.analystTotal).toBe(2);
    expect(g!.result.summary.accuracy).toBe(1);
    expect(pa(g).both.defensive.pct).toBe(1);
    expect(pa(g).both.offensive.pct).toBeNull(); // no data, not 0%
  });

  it("a card with no stats in either file is ungradeable (no data), not 0%", () => {
    expect(
      gradeOverlapScoped(MASTER, ANALYST, 3, NAME, "football", "goalkeeper")
    ).toBeNull();
  });
});

describe("persisting the card with a check", () => {
  const result = {} as ComparisonResult; // ignored by the grader

  it("saveAccuracyCheck stores the card and grades only that card", async () => {
    const saved = await saveAccuracyCheck({
      analystName: "A",
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      accuracyCard: "defensive",
      result,
    });
    expect(saved.accuracy_card).toBe("defensive");
    expect(saved.extra).toBe(0);
    expect(saved.accuracy).toBe(1);
  });

  it("saveAccuracyCheck without a card stores null and grades all stats", async () => {
    const saved = await saveAccuracyCheck({
      analystName: "A",
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      result,
    });
    expect(saved.accuracy_card).toBeNull();
    expect(saved.extra).toBe(1);
  });

  it("updateAccuracyCheck writes the card and regrades with it", async () => {
    const saved = await saveAccuracyCheck({
      analystName: "A",
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      result,
    });
    expect(saved.extra).toBe(1);
    const updated = await updateAccuracyCheck({
      id: saved.id,
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      accuracyCard: "defensive",
      result,
    });
    expect(updated.accuracy_card).toBe("defensive");
    expect(updated.extra).toBe(0);
  });
});

describe("regradeAllChecks honours each check's stored card", () => {
  const base = {
    deleted_at: null,
    tolerance: 3,
    sport: "football",
    file_name_master: NAME,
    xml_master: MASTER,
    xml_analyst: ANALYST,
    extra: 99,
    accuracy: 0.5,
  };

  it("regrades a carded check on its card only and leaves a card-less check on all stats", async () => {
    db.rows = [
      { id: 1, ...base, accuracy_card: "defensive" },
      { id: 2, ...base, accuracy_card: null },
      { id: 3, ...base }, // legacy row: column absent
    ];
    const res = await regradeAllChecks();
    expect(res.updated).toBe(3);
    const byId = (id: number) => db.rows.find((r) => r.id === id)!;
    expect(byId(1).extra).toBe(0);
    expect(byId(1).accuracy_card).toBe("defensive"); // never rewritten
    expect(byId(2).extra).toBe(1);
    expect(byId(3).extra).toBe(1);
  });

  it("skips (leaves unchanged) a carded check whose card has no stats", async () => {
    db.rows = [{ id: 1, ...base, accuracy_card: "goalkeeper" }];
    const res = await regradeAllChecks();
    expect(res.skipped).toBe(1);
    expect(res.updated).toBe(0);
    expect(db.rows[0].extra).toBe(99);
  });
});

describe("multiple cards persist and regrade as a union", () => {
  const result = {} as ComparisonResult;
  const input = {
    analystName: "A",
    xmlMaster: MASTER,
    xmlAnalyst: ANALYST,
    fileNameMaster: NAME,
    tolerance: 3,
    sport: "football",
    result,
  };
  it("grades on the union: stray Shot counts only when offensive is selected", () => {
    const one = gradeOverlapScoped(MASTER, ANALYST, 3, NAME, "football", "defensive");
    expect(one!.result.summary.extra).toBe(0);
    const two = gradeOverlapScoped(
      MASTER, ANALYST, 3, NAME, "football", "defensive,offensive"
    );
    expect(two!.result.summary.extra).toBe(1);
    expect(pa(two).both.defensive.pct).toBe(1);
    // a second card with no coded stats does not change the grade
    const three = gradeOverlapScoped(
      MASTER, ANALYST, 3, NAME, "football", "defensive,goalkeeper"
    );
    expect(three!.result.summary).toEqual(one!.result.summary);
  });
  it("save stores the full set; update keeps and changes it", async () => {
    const saved = await saveAccuracyCheck({
      ...input,
      accuracyCard: "defensive,offensive",
    });
    expect(saved.accuracy_card).toBe("defensive,offensive");
    expect(saved.extra).toBe(1);
    const updated = await updateAccuracyCheck({
      id: saved.id,
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      accuracyCard: "defensive",
      result,
    });
    expect(updated.accuracy_card).toBe("defensive");
    expect(updated.extra).toBe(0);
  });
  it("regradeAllChecks regrades with the stored set and leaves single/null rows as before", async () => {
    const base = {
      deleted_at: null, tolerance: 3, sport: "football",
      file_name_master: NAME, xml_master: MASTER, xml_analyst: ANALYST,
      extra: 99, accuracy: 0.5,
    };
    db.rows = [
      { id: 1, ...base, accuracy_card: "defensive,offensive" },
      { id: 2, ...base, accuracy_card: "defensive" },
      { id: 3, ...base, accuracy_card: null },
    ];
    const res = await regradeAllChecks();
    expect(res.updated).toBe(3);
    const byId = (id: number) => db.rows.find((r) => r.id === id)!;
    expect(byId(1).extra).toBe(1);
    expect(byId(1).accuracy_card).toBe("defensive,offensive");
    expect(byId(2).extra).toBe(0);
    expect(byId(3).extra).toBe(1);
  });
});
describe("multi-card edge cases", () => {
  it("update keeps an unrecognised key in the stored set", async () => {
    const saved = await saveAccuracyCheck({
      analystName: "A",
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      accuracyCard: "defensive,zzz_unknown",
      result: {} as ComparisonResult,
    });
    expect(saved.accuracy_card).toBe("defensive,zzz_unknown");
    expect(saved.extra).toBe(0);
    const updated = await updateAccuracyCheck({
      id: saved.id,
      xmlMaster: MASTER,
      xmlAnalyst: ANALYST,
      fileNameMaster: NAME,
      tolerance: 3,
      sport: "football",
      accuracyCard: "defensive,offensive,zzz_unknown",
      result: {} as ComparisonResult,
    });
    expect(updated.accuracy_card).toBe("defensive,offensive,zzz_unknown");
    expect(updated.extra).toBe(1);
  });
});
