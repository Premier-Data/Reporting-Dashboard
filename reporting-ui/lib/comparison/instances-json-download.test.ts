// Master and analyst "Download JSON" share buildInstancesJsonDownload. The
// master output must stay byte-identical to serializeInstancesToJson. Each
// exported event now also carries endRelativeTime (the instance's end), so an
// XML exported to JSON and re-imported keeps its windows and code times and
// grades exactly like the XML. Native feeds (no endRelativeTime) still parse
// at end == start.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  buildInstancesJsonDownload,
  instancesToNativeStatEvents,
  jsonEventsToInstances,
  serializeInstancesToJson,
  type JsonEvent,
} from "./json-adapter";
import { canonicaliseTeams, compareInstances, parseInstances, type Instance } from "./xml-compare";
import { scopeToOverlapPaired } from "./overlap-window";
const FIX = join(__dirname, "__fixtures__");
const FEED_JSON = "pd-819-34131-AI.json";
const MASTER_XML = "National League North 2026_08_full_Chester FC_Merthyr Town FC.xml";
function loadFeedEvents(): JsonEvent[] {
  const feed = JSON.parse(readFileSync(join(FIX, FEED_JSON), "utf8")) as {
    allStatistics: JsonEvent[];
  };
  return feed.allStatistics;
}
function loadInstances() {
  return jsonEventsToInstances(loadFeedEvents());
}
function loadXml(): Instance[] {
  return parseInstances(readFileSync(join(FIX, MASTER_XML), "utf8"));
}
function reimport(instances: Instance[]): Instance[] {
  const { json } = buildInstancesJsonDownload("master.xml", instances);
  return jsonEventsToInstances((JSON.parse(json) as { allStatistics: JsonEvent[] }).allStatistics);
}
const timing = (list: Instance[]) =>
  list.map((i) => ({ id: i.id, start: i.start, end: i.end, mid: i.mid, stat: i.stat }));
function grade(master: Instance[], analyst: Instance[], tol: number) {
  const canon = canonicaliseTeams(master, analyst, tol, MASTER_XML);
  const scoped = scopeToOverlapPaired(canon.master, canon.analyst, tol, MASTER_XML);
  return compareInstances(scoped.master, scoped.analyst, tol, MASTER_XML).summary;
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
describe("Download JSON keeps the XML window (endRelativeTime)", () => {
  it("each exported event carries relativeTime = start and endRelativeTime = end", () => {
    const xml = loadXml();
    const events = instancesToNativeStatEvents(xml);
    expect(events).toHaveLength(xml.length);
    events.forEach((e, k) => {
      expect(e.relativeTime).toBe(xml[k].start);
      expect(e.endRelativeTime).toBe(xml[k].end);
    });
    expect(xml.some((i) => i.end > i.start)).toBe(true);
  });
  it("an XML exported to JSON and re-imported gives the same times as the XML", () => {
    const xml = loadXml();
    const back = reimport(xml);
    expect(back.length).toBeGreaterThan(1000);
    const byId = new Map(timing(xml).map((t) => [t.id, t]));
    for (const t of timing(back)) {
      const src = byId.get(t.id)!;
      expect(src).toBeDefined();
      expect([t.start, t.end, t.mid]).toEqual([src.start, src.end, src.mid]);
    }
  });
  it("the re-imported JSON master grades exactly like the XML master", () => {
    const xml = loadXml();
    const back = reimport(xml);
    const analyst = loadInstances();
    // Labels the adapter excludes on JSON import are dropped from both sides.
    const kept = new Set(back.map((i) => i.id));
    const xmlKept = xml.filter((x) => kept.has(x.id));
    expect(back).toHaveLength(xmlKept.length);
    for (const tol of [3, 5]) {
      expect(grade(back, analyst, tol)).toEqual(grade(xmlKept, analyst, tol));
    }
  });
  it("native feeds without endRelativeTime parse exactly as before (end == start)", () => {
    const events = loadFeedEvents();
    expect(events.some((e) => "endRelativeTime" in e)).toBe(false);
    const list = jsonEventsToInstances(events);
    expect(list.length).toBeGreaterThan(0);
    for (const i of list) expect(i.end).toBe(i.start);
  });
  it("ignores an endRelativeTime that is not a finite number or is before relativeTime", () => {
    const ev = (endRelativeTime: unknown): JsonEvent =>
      ({ uid: 1, relativeTime: 100, endRelativeTime, statTypeCode: "Carry", statTypeName: "Carry" }) as JsonEvent;
    for (const bad of [null, "110", Number.NaN, 90]) {
      const [i] = jsonEventsToInstances([ev(bad)]);
      expect([i.start, i.end, i.mid]).toEqual([100, 100, 100]);
    }
    const [ok] = jsonEventsToInstances([ev(110)]);
    expect([ok.start, ok.end, ok.mid]).toEqual([100, 110, 100]);
  });
});
