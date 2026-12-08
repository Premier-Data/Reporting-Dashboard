import { describe, it, expect } from "vitest";
import {
  buildAnalystCheckFileName,
  serializeAnalystExport,
} from "./accuracyHistoryExport";
import { serializeInstancesToJson } from "@/lib/comparison/json-adapter";
import type { Instance } from "@/lib/comparison/xml-compare";

describe("buildAnalystCheckFileName", () => {
  it("builds label - analyst - date and strips .xml/.json", () => {
    expect(
      buildAnalystCheckFileName("Team A v Team B.xml", "Jane", "2025-03-04T10:00:00Z", "json")
    ).toBe("Team A v Team B - Jane - 2025-03-04.json");
    expect(
      buildAnalystCheckFileName("Game.JSON", "Jane", "2025-03-04", "xml")
    ).toBe("Game - Jane - 2025-03-04.xml");
  });
  it("sanitises Windows-forbidden characters and falls back", () => {
    expect(
      buildAnalystCheckFileName('A/B: "C"?', "Bo<b>|x", "2025-01-02", "json")
    ).toBe("A-B- -C-- - Bo-b--x - 2025-01-02.json");
    expect(buildAnalystCheckFileName("", "", null, "json")).toBe(
      "master - analyst - unknown-date.json"
    );
  });
});

describe("serializeAnalystExport", () => {
  const inst = [
    { id: "1", start: 1, end: 3, mid: 2, team: "Home", playerNumber: 10, playerRaw: "10", stat: "Tackles Successful", category: "Tackles", code: "Home 10 Tackles Successful" },
  ] as unknown as Instance[];
  it("json matches the master serialisation", () => {
    expect(serializeAnalystExport(inst, "json")).toBe(
      serializeInstancesToJson(inst)
    );
  });
  it("xml is XML", () => {
    expect(serializeAnalystExport(inst, "xml")).toContain("<");
  });
});

