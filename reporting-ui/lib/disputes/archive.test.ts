import { describe, it, expect } from "vitest";
import { ARCHIVE_AFTER_DAYS, disputeAgeDays, excludeArchived, isArchived, visibleDisputes } from "./archive";

// Sydney is UTC+11 (AEDT) from the first Sunday of October to the first Sunday
// of April, and UTC+10 (AEST) otherwise.
const NOW_SUMMER = new Date("2026-01-31T03:00:00Z"); // 31 Jan 14:00 Sydney

describe("isArchived", () => {
  it("uses a 14 day window", () => expect(ARCHIVE_AFTER_DAYS).toBe(14));

  it("is not archived at exactly 14 Sydney days, archived at 15", () => {
    expect(disputeAgeDays("2026-01-17T03:00:00Z", NOW_SUMMER)).toBe(14);
    expect(isArchived({ created_at: "2026-01-17T03:00:00Z" }, NOW_SUMMER)).toBe(false);
    expect(isArchived({ created_at: "2026-01-16T03:00:00Z" }, NOW_SUMMER)).toBe(true);
  });

  it("measures Sydney calendar days, not elapsed hours", () => {
    // 12:59 UTC on 16 Jan = 23:59 on 16 Jan Sydney: 15 days
    expect(isArchived({ created_at: "2026-01-16T12:59:00Z" }, NOW_SUMMER)).toBe(true);
    // 13:00 UTC on 16 Jan = 00:00 on 17 Jan Sydney: exactly 14 days, kept
    expect(isArchived({ created_at: "2026-01-16T13:00:00Z" }, NOW_SUMMER)).toBe(false);
    // 12:59 UTC on 15 Jan = 23:59 on 15 Jan Sydney: 16 days
    expect(isArchived({ created_at: "2026-01-15T12:59:00Z" }, NOW_SUMMER)).toBe(true);
  });

  it("handles the daylight saving end (5 Apr 2026)", () => {
    // now = 13 Apr 00:30 AEST. Created 30 Mar 00:30 AEDT is 14 Sydney days.
    const now = new Date("2026-04-12T14:30:00Z");
    expect(disputeAgeDays("2026-03-29T13:30:00Z", now)).toBe(14);
    expect(isArchived({ created_at: "2026-03-29T13:30:00Z" }, now)).toBe(false);
    // 29 Mar 23:30 AEDT is 15 days.
    expect(isArchived({ created_at: "2026-03-29T12:30:00Z" }, now)).toBe(true);
  });

  it("handles the daylight saving start (4 Oct 2026)", () => {
    // now = 12 Oct 12:00 AEDT. Created 28 Sep 11:00 AEST is 14 Sydney days.
    const now = new Date("2026-10-12T01:00:00Z");
    expect(disputeAgeDays("2026-09-28T01:00:00Z", now)).toBe(14);
    expect(isArchived({ created_at: "2026-09-28T01:00:00Z" }, now)).toBe(false);
    expect(isArchived({ created_at: "2026-09-27T01:00:00Z" }, now)).toBe(true);
  });

  it("does not depend on status", () => {
    const old = "2025-11-01T00:00:00Z";
    for (const status of ["open", "confirmed", "denied"]) {
      expect(isArchived({ created_at: old, status } as never, NOW_SUMMER)).toBe(true);
    }
    const recent = "2026-01-30T00:00:00Z";
    for (const status of ["open", "confirmed", "denied"]) {
      expect(isArchived({ created_at: recent, status } as never, NOW_SUMMER)).toBe(false);
    }
  });

  it("treats unparseable dates as not archived", () => {
    expect(isArchived({ created_at: "nope" }, NOW_SUMMER)).toBe(false);
  });
});

describe("totals exclude archived disputes", () => {
  const rows = [
    { id: 1, status: "open", created_at: "2026-01-30T00:00:00Z" },
    { id: 2, status: "open", created_at: "2025-10-01T00:00:00Z" },
    { id: 3, status: "confirmed", created_at: "2026-01-20T00:00:00Z" },
    { id: 4, status: "denied", created_at: "2025-10-02T00:00:00Z" },
  ];
  const count = (list: typeof rows) => ({
    open: list.filter((d) => d.status === "open").length,
    closed: list.filter((d) => d.status !== "open").length,
  });

  it("drops archived open and closed disputes from the totals", () => {
    expect(count(excludeArchived(rows, NOW_SUMMER))).toEqual({ open: 1, closed: 1 });
    expect(excludeArchived(rows, NOW_SUMMER).map((d) => d.id)).toEqual([1, 3]);
  });

  it("includes them when show archived is on", () => {
    expect(count(visibleDisputes(rows, true, NOW_SUMMER))).toEqual({ open: 2, closed: 2 });
    expect(visibleDisputes(rows, false, NOW_SUMMER)).toHaveLength(2);
  });
});
