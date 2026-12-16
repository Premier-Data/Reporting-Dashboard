import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api/deputyShifts", () => ({
  getDeputyShiftEmployeeNames: () => Promise.resolve([]),
}));

const counts: Record<string, number> = {};
const deleteSpy = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => {
        const result = Promise.resolve({ count: counts[table] ?? 0, error: null });
        return Object.assign(result, { or: () => result, ilike: () => result });
      },
      delete: () => ({
        ilike: (...args: unknown[]) => {
          deleteSpy(table, ...args);
          return Promise.resolve({ error: null });
        },
      }),
    }),
  },
}));

import { deletePlatformAnalyst } from "./analysts";

beforeEach(() => {
  counts.accuracy_checks = 0;
  counts.analyst_team_affiliations = 0;
  deleteSpy.mockReset();
});

describe("deletePlatformAnalyst", () => {
  it("deletes the analysts row when there are no checks or affiliations", async () => {
    await deletePlatformAnalyst(" Zoe Analyst ");
    expect(deleteSpy).toHaveBeenCalledWith("analysts", "name", "Zoe Analyst");
  });

  it("refuses to delete an analyst with accuracy checks", async () => {
    counts.accuracy_checks = 3;
    await expect(deletePlatformAnalyst("Zoe")).rejects.toThrow(/3 accuracy check/);
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it("refuses to delete an analyst with team affiliations", async () => {
    counts.analyst_team_affiliations = 2;
    await expect(deletePlatformAnalyst("Zoe")).rejects.toThrow(/2 team/);
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
