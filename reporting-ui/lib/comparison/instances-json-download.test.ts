// Master and analyst "Download JSON" share buildInstancesJsonDownload. The
// master output must stay byte-identical to the previous inline
// serializeInstancesToJson(master.instances) + filename logic. Uses the JSON
// fixture (no DOMParser) to keep the test light.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  buildInstancesJsonDownload,
  jsonEventsToInstances,
  serializeInstancesToJson,
  type JsonEvent,
} from "./json-adapter";

const FIX = join(__dirname, "__fixtures__");
const FEED_JSON = "pd-819-34131-AI.json";

function loadInstances() {
  const feed = JSON.parse(readFileSync(join(FIX, FEED_JSON), "utf8")) as {
    allStatistics: JsonEvent[];
  };
  return jsonEventsToInstances(feed.allStatistics);
}

describe("buildInstancesJsonDownload", () => {
  it("master output is byte-identical to serializeInstancesToJson", () => {
    const master = loadInstances();
    const { json, fileName } = buildInstancesJsonDownload(
      "pd-834-35379-Teamtrack_session.xml",
      master
    );
    expect(json).toBe(serializeInstancesToJson(master));
    expect(fileName).toBe("pd-834-35379-Teamtrack_session.json");
  });

  it("analyst export uses the master's shape and a sanitised .json name", () => {
    const analyst = loadInstances();
    const { json, fileName } = buildInstancesJsonDownload(
      "pd-834-35379-Training.xml",
      analyst
    );
    expect(fileName).toBe("pd-834-35379-Training.json");
    expect(json).toBe(serializeInstancesToJson(analyst));
    const parsed = JSON.parse(json) as { allStatistics: unknown[] };
    expect(Object.keys(parsed)).toEqual(["allStatistics"]);
    expect(parsed.allStatistics).toHaveLength(analyst.length);
    expect(analyst.length).toBeGreaterThan(0);
  });

  it("keeps a .json source name and leaves other names alone", () => {
    expect(buildInstancesJsonDownload("a.JSON", []).fileName).toBe("a.json");
    expect(buildInstancesJsonDownload("a.b", []).fileName).toBe("a.b.json");
  });
});
