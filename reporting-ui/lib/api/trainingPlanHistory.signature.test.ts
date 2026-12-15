import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { signature } from "./trainingPlanHistory";
import type { AccuracyCheckMeta } from "./accuracyChecks";

const meta = (card: string | null) =>
  ({ id: 1, accuracy: 0.9, tolerance: 3, accuracy_card: card }) as AccuracyCheckMeta;

describe("training-plan cache signature", () => {
  it("changes with the full card set", () => {
    const sigs = [null, "defensive", "defensive,offensive"].map((c) =>
      signature(meta(c))
    );
    expect(new Set(sigs).size).toBe(3);
  });
  it("is stable for the same set", () => {
    expect(signature(meta("defensive,offensive"))).toBe(
      signature(meta("defensive,offensive"))
    );
  });
});
