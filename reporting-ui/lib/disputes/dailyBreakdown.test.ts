import { describe, it, expect } from "vitest";
import {
  addDays,
  buildDailyBreakdown,
  daysInRange,
  presetRange,
  sydneyDay,
  sydneyToday,
  type DailyDispute,
} from "./dailyBreakdown";

function d(p: Partial<DailyDispute>): DailyDispute {
  return {
    created_at: "2025-06-10T02:00:00Z",
    raised_by: "ann",
    status: "open",
    resolved_by: null,
    resolved_at: null,
    ...p,
  };
}

describe("sydneyDay", () => {
  it("rolls into the next Sydney day after UTC 14:00 in winter (AEST, +10)", () => {
    expect(sydneyDay("2025-06-10T13:59:59Z")).toBe("2025-06-10");
    expect(sydneyDay("2025-06-10T14:00:00Z")).toBe("2025-06-11");
  });
  it("rolls after UTC 13:00 in summer (AEDT, +11)", () => {
    expect(sydneyDay("2025-01-10T12:59:59Z")).toBe("2025-01-10");
    expect(sydneyDay("2025-01-10T13:00:00Z")).toBe("2025-01-11");
  });
  it("crosses UTC midnight: 00:30 UTC is the same Sydney day (morning)", () => {
    expect(sydneyDay("2025-06-11T00:30:00Z")).toBe("2025-06-11");
    expect(sydneyDay("2025-06-10T23:30:00Z")).toBe("2025-06-11");
  });
  it("handles the DST switches (AEDT -> AEST on 6 Apr 2025, AEST -> AEDT on 5 Oct 2025)", () => {
    // 5 Apr 15:59Z = 6 Apr 02:59 AEDT; 6 Apr 13:59Z = 6 Apr 23:59 AEST
    expect(sydneyDay("2025-04-05T15:59:00Z")).toBe("2025-04-06");
    expect(sydneyDay("2025-04-06T13:59:00Z")).toBe("2025-04-06");
    expect(sydneyDay("2025-04-06T14:00:00Z")).toBe("2025-04-07");
    // 4 Oct 13:59Z = 4 Oct 23:59 AEST; 4 Oct 14:00Z = 5 Oct 00:00 AEST
    expect(sydneyDay("2025-10-04T13:59:00Z")).toBe("2025-10-04");
    expect(sydneyDay("2025-10-04T14:00:00Z")).toBe("2025-10-05");
    // 5 Oct 16:00Z = 6 Oct 03:00 AEDT
    expect(sydneyDay("2025-10-05T12:59:00Z")).toBe("2025-10-05");
    expect(sydneyDay("2025-10-05T13:00:00Z")).toBe("2025-10-06");
  });
  it("returns null for blank or invalid input", () => {
    expect(sydneyDay(null)).toBeNull();
    expect(sydneyDay("nope")).toBeNull();
  });
});

describe("day helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2025-12-31", 1)).toBe("2026-01-01");
    expect(addDays("2025-03-01", -1)).toBe("2025-02-28");
  });
  it("lists an inclusive range, across a DST change without gaps", () => {
    expect(daysInRange("2025-04-04", "2025-04-08")).toEqual([
      "2025-04-04",
      "2025-04-05",
      "2025-04-06",
      "2025-04-07",
      "2025-04-08",
    ]);
    expect(daysInRange("2025-04-09", "2025-04-08")).toEqual([]);
  });
  it("sydneyToday uses the Sydney date", () => {
    expect(sydneyToday(new Date("2025-06-10T20:00:00Z"))).toBe("2025-06-11");
  });
});

describe("presetRange", () => {
  // Wed 11 Jun 2025
  const today = "2025-06-11";
  it("today / yesterday / last 7 days", () => {
    expect(presetRange("today", today)).toEqual({ from: today, to: today });
    expect(presetRange("yesterday", today)).toEqual({ from: "2025-06-10", to: "2025-06-10" });
    expect(presetRange("last7", today)).toEqual({ from: "2025-06-05", to: today });
  });
  it("week runs Wednesday to Tuesday", () => {
    expect(presetRange("week", "2025-06-11")).toEqual({ from: "2025-06-11", to: "2025-06-17" });
    expect(presetRange("week", "2025-06-17")).toEqual({ from: "2025-06-11", to: "2025-06-17" });
    expect(presetRange("week", "2025-06-14")).toEqual({ from: "2025-06-11", to: "2025-06-17" });
  });
  it("month starts on the 1st", () => {
    expect(presetRange("month", "2025-06-11")).toEqual({ from: "2025-06-01", to: "2025-06-11" });
  });
});

describe("buildDailyBreakdown", () => {
  const range = { from: "2025-06-10", to: "2025-06-12" };
  const roles = new Map([
    ["ann", "analyst"],
    ["sue", "admin"],
  ]);

  it("counts raised per person per Sydney day with totals", () => {
    const r = buildDailyBreakdown(
      [
        d({ created_at: "2025-06-10T02:00:00Z" }),
        d({ created_at: "2025-06-10T03:00:00Z" }),
        // 14:30Z on the 10th is the 11th in Sydney
        d({ created_at: "2025-06-10T14:30:00Z" }),
        d({ created_at: "2025-06-11T02:00:00Z", raised_by: "Bob" }),
      ],
      range,
      roles
    );
    expect(r.raised.days).toEqual(["2025-06-10", "2025-06-11", "2025-06-12"]);
    const ann = r.raised.rows.find((x) => x.key === "ann")!;
    expect(ann.byDay).toEqual({ "2025-06-10": 2, "2025-06-11": 1 });
    expect(ann.total).toBe(3);
    expect(ann.role).toBe("analyst");
    expect(r.raised.rows.find((x) => x.key === "bob")!.role).toBeNull();
    expect(r.raised.totals).toEqual({
      byDay: { "2025-06-10": 2, "2025-06-11": 2 },
      total: 4,
    });
    expect(r.raised.rows[0].person).toBe("ann"); // sorted by total desc
  });

  it("counts resolved by analysts and supervisors, ignoring open disputes", () => {
    const r = buildDailyBreakdown(
      [
        d({ status: "confirmed", resolved_by: "sue", resolved_at: "2025-06-11T01:00:00Z" }),
        d({ status: "denied", resolved_by: "SUE", resolved_at: "2025-06-12T01:00:00Z" }),
        d({ status: "denied", resolved_by: "ann", resolved_at: "2025-06-12T05:00:00Z" }),
        d({ status: "open", resolved_by: null, resolved_at: null }),
      ],
      range,
      roles
    );
    const sue = r.resolved.rows.find((x) => x.key === "sue")!;
    expect(sue.byDay).toEqual({ "2025-06-11": 1, "2025-06-12": 1 });
    expect(sue.role).toBe("admin");
    expect(r.resolved.rows.map((x) => x.key).sort()).toEqual(["ann", "sue"]);
    expect(r.resolved.totals.total).toBe(3);
  });

  it("counts a dispute raised and resolved by the same person in both measures", () => {
    const r = buildDailyBreakdown(
      [d({ status: "confirmed", resolved_by: "ann", resolved_at: "2025-06-10T05:00:00Z" })],
      range
    );
    expect(r.raised.rows[0].total).toBe(1);
    expect(r.resolved.rows[0].total).toBe(1);
  });

  it("buckets resolution by resolved_at, not created_at", () => {
    const r = buildDailyBreakdown(
      [
        d({
          created_at: "2025-06-01T02:00:00Z",
          status: "confirmed",
          resolved_by: "sue",
          resolved_at: "2025-06-11T02:00:00Z",
        }),
      ],
      range
    );
    expect(r.raised.rows).toEqual([]);
    expect(r.resolved.rows[0].byDay).toEqual({ "2025-06-11": 1 });
  });

  it("filters by the inclusive date range using Sydney days", () => {
    const r = buildDailyBreakdown(
      [
        d({ created_at: "2025-06-09T13:59:00Z" }), // 9 Jun 23:59 Sydney: out
        d({ created_at: "2025-06-09T14:00:00Z" }), // 10 Jun 00:00 Sydney: in
        d({ created_at: "2025-06-12T13:59:00Z" }), // 12 Jun 23:59 Sydney: in
        d({ created_at: "2025-06-12T14:00:00Z" }), // 13 Jun 00:00 Sydney: out
      ],
      range
    );
    expect(r.raised.totals.total).toBe(2);
    expect(r.raised.rows[0].byDay).toEqual({ "2025-06-10": 1, "2025-06-12": 1 });
  });

  it("groups blank names under Unknown and merges name case", () => {
    const r = buildDailyBreakdown(
      [d({ raised_by: null }), d({ raised_by: "  " }), d({ raised_by: "Ann" }), d({ raised_by: "ann" })],
      range
    );
    expect(r.raised.rows.find((x) => x.person === "Unknown")!.total).toBe(2);
    expect(r.raised.rows.find((x) => x.key === "ann")!.total).toBe(2);
  });
});
