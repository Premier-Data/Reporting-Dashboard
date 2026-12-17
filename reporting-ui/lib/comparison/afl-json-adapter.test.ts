// Aussie Rules JSON feeds: name-only stat matching, Start Quarter, bounce timing.
// Fixtures mirror pd-810-32710 (master codes are lower-case, e.g. "centrebounce";
// analyst codes are Pascal-case, e.g. "CentreBounce"; statTypeName is shared).
import { describe, it, expect } from "vitest";
import {
  jsonEventsToInstances,
  jsonAdapterOptionsForReport,
  isAflReport,
  isAflMarkerStat,
  serializeInstancesToJson,
  type JsonEvent,
} from "./json-adapter";
import { compareInstances } from "./xml-compare";
import { filterToAccuracyCard } from "./accuracy-card";
import { computeAflPlayerAccuracy } from "./afl-player-accuracy";
import { scopeToOverlapPaired } from "./overlap-window";

const ev = (
  uid: number,
  relativeTime: number,
  statTypeName: string,
  statTypeCode: string,
  extra: Partial<JsonEvent> = {}
): JsonEvent => ({
  uid,
  quarter: 1,
  relativeTime,
  statTypeName,
  statTypeCode,
  teamName: "Waratah",
  teamUid: 10221,
  playerName: "Ryley Hutchins",
  playerNumber: 18,
  playerUid: 215381,
  ...extra,
});

const aflReport = (allStatistics: JsonEvent[]) => ({
  q1Start: 0,
  q2Start: 1927,
  q3Start: 4263,
  q4Start: 6226,
  allParticipants: [],
  allStatistics,
});

const toInstances = (r: ReturnType<typeof aflReport>) =>
  jsonEventsToInstances(r.allStatistics, jsonAdapterOptionsForReport(r));

describe("AFL JSON adapter", () => {
  it("detects an AFL report by its quarter start markers, not football", () => {
    expect(isAflReport(aflReport([]))).toBe(true);
    expect(isAflReport({ allStatistics: [] })).toBe(false);
  });
  it("detects an AFL report whose quarter starts are all 0 (Reports32710.json) by its stat names", () => {
    const zeroQuarters = { q1Start: 0, q2Start: 0, q3Start: 0, q4Start: 0 };
    const afl = {
      ...zeroQuarters,
      allParticipants: [],
      allStatistics: [
        ev(1, 100, "Effective Handball", "HandballEffective"),
        ev(2, 110, "Uncontested Mark", "MarkUncontested"),
        ev(3, 120, "Hit Out", "HitOut"),
      ],
    };
    expect(isAflReport(afl)).toBe(true);
    // Name mode: one row per statTypeName, so the master's code is not the label.
    expect(jsonEventsToInstances(afl.allStatistics, jsonAdapterOptionsForReport(afl)).map((i) => i.stat))
      .toEqual(["Effective Handball", "Contested/Uncontested Mark", "Hit Out"]);
    const football = {
      ...zeroQuarters,
      allStatistics: [
        ev(1, 100, "Short Pass Successful", "ShortPassEffective"),
        ev(2, 110, "Corner", "Corner"),
        ev(3, 120, "Cross Successful", "CrossEffective"),
      ],
    };
    expect(isAflReport(football)).toBe(false);
  });

  it("matches on statTypeName only: differing statTypeCode does not change the stat", () => {
    const master = toInstances(
      aflReport([ev(1, 100, "Effective Kick", "kick"), ev(2, 200, "Effective Kick", "kickeffective")])
    );
    const analyst = toInstances(aflReport([ev(3, 100, "Effective Kick", "KickEffective")]));
    expect(new Set([...master, ...analyst].map((i) => i.stat))).toEqual(new Set(["Effective Kick"]));
  });

  it("ignores statTypeCode when the name is the same but the code would map elsewhere", () => {
    // Code "Clearance"/"Goal" are football-map codes; name-only keeps the name.
    const [i] = toInstances(aflReport([ev(1, 50, "Shot", "Clearance")]));
    expect(i.stat).toBe("Shot");
  });

  it("pairs master and analyst events whose codes differ but names agree", () => {
    const master = toInstances(aflReport([ev(1, 100, "Centre Bounce", "centrebounce", { playerName: "", playerNumber: null, playerUid: 0 })]));
    const analyst = toInstances(aflReport([ev(2, 100, "Centre Bounce", "CentreBounce", { playerName: "", playerNumber: null, playerUid: 0 })]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(1);
  });

  it("keeps football (no quarter markers) code-driven", () => {
    const r = { allParticipants: [], allStatistics: [ev(1, 10, "Pass", "ShortPassEffective")] };
    const [i] = jsonEventsToInstances(r.allStatistics, jsonAdapterOptionsForReport(r));
    expect(i.stat).toBe("Short Passes Successful");
  });

  it("includes Start Quarter as 'Start Quarter' for master (code 'startquarter') and analyst ('StartQuarter')", () => {
    const m = toInstances(aflReport([ev(1, 175, "Start Quarter", "startquarter", { playerUid: 0, teamName: "" })]));
    const a = toInstances(aflReport([ev(2, 180, "Start Quarter", "StartQuarter", { playerUid: 0, teamName: "" })]));
    expect(m.map((i) => i.stat)).toEqual(["Start Quarter"]);
    expect(a.map((i) => i.stat)).toEqual(["Start Quarter"]);
  });

  it("still excludes Start Half / End Half markers by name", () => {
    const r = aflReport([ev(1, 0, "Start Half", "StartHalf"), ev(2, 9, "End Half", "EndHalf")]);
    expect(toInstances(r)).toHaveLength(0);
  });

  it("shows Centre Bounce at the file time (183s), not +6s", () => {
    const [i] = toInstances(aflReport([ev(1, 183, "Centre Bounce", "CentreBounce")]));
    expect(i.mid).toBe(183);
  });

  it("shows Around Ground Bounce at the file time (1423s), not +9s", () => {
    const [i] = toInstances(aflReport([ev(1, 1423, "Around Ground Bounce", "AroundGroundBounce")]));
    expect(i.mid).toBe(1423);
  });

  it("leaves Throw In at the file time", () => {
    const [i] = toInstances(aflReport([ev(1, 425, "Throw In", "ThrowIn")]));
    expect(i.mid).toBe(425);
  });

  it("shows the raw start time even when the feed carries its own window (no lead-in offset)", () => {
    const [i] = jsonEventsToInstances(
      [ev(1, 100, "Centre Bounce", "CentreBounce", { endRelativeTime: 110 })],
      { statSource: "name" }
    );
    expect(i.mid).toBe(100);
  });

  it("football native feed keeps the +9s ball-up lead-in (rule is AFL name-mode only)", () => {
    const [i] = jsonEventsToInstances([ev(1, 100, "Ball Up", "BallUp")], {});
    // Ball Up carries the +9s lead-in; AFL name mode (above) does not.
    expect(i.stat).toBe("Ball Up");
    expect(i.mid).toBe(109);
  });

  // pd-810-32710 master rows 43/44 and 45/46: one action exported once per
  // statTypeCode with the same statTypeName, time, team and player.
  it("collapses master rows that share statTypeName but differ by statTypeCode into one event", () => {
    const master = toInstances(
      aflReport([
        ev(43, 190, "Effective Handball", "handballeffective", { playerName: "Clay Shadforth", playerNumber: 41, playerUid: 216288 }),
        ev(44, 190, "Effective Handball", "handball", { playerName: "Clay Shadforth", playerNumber: 41, playerUid: 216288 }),
        ev(45, 193, "Shallow I50", "shallowinside50", { playerName: "Mitchell Jorgensen", playerNumber: 19, playerUid: 213809 }),
        ev(46, 193, "Shallow I50", "inside50", { playerName: "Mitchell Jorgensen", playerNumber: 19, playerUid: 213809 }),
      ])
    );
    expect(master.map((i) => i.stat)).toEqual(["Effective Handball", "Shallow I50"]);
    const analyst = toInstances(
      aflReport([
        ev(54, 190, "Effective Handball", "HandballEffective", { playerName: "Clay Shadforth", playerNumber: 41, playerUid: 216288 }),
        ev(57, 195, "Shallow I50", "ShallowInside50", { playerName: "Mitchell Jorgensen", playerNumber: 19, playerUid: 213809 }),
      ])
    );
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(2);
    expect(r.summary.missed).toBe(0);
    expect(r.rows).toHaveLength(2);
  });

  it("collapses a team-level master row exported twice with the same code (Deep I50)", () => {
    const team = { teamName: "Palmerston Magpies", teamUid: 10224, playerName: undefined, playerNumber: undefined, playerUid: 0 };
    const master = toInstances(
      aflReport([ev(34, 183, "Deep I50", "deepinside50", team), ev(35, 183, "Deep I50", "deepinside50", team)])
    );
    expect(master).toHaveLength(1);
  });

  it("keeps separate events of the same statTypeName for different players or times", () => {
    const master = toInstances(
      aflReport([
        ev(1, 186, "Effective Handball", "handball", { playerNumber: 21, playerUid: 1 }),
        ev(2, 186, "Effective Handball", "handball", { playerNumber: 22, playerUid: 2 }),
        ev(3, 187, "Effective Handball", "handball", { playerNumber: 22, playerUid: 2 }),
      ])
    );
    expect(master).toHaveLength(3);
  });

  it("football (code mode) does not collapse same-name rows", () => {
    const evs = [ev(1, 10, "Pass", "ShortPassEffective"), ev(2, 10, "Pass", "LongPassEffective")];
    expect(jsonEventsToInstances(evs, {})).toHaveLength(2);
  });

  it("pairs master Start Quarter (175s, no team) with analyst Start Quarter (180s, Waratah) as exact", () => {
    const master = toInstances(aflReport([ev(31, 175, "Start Quarter", "startquarter", { teamName: "", playerName: undefined, playerNumber: undefined, playerUid: 0 })]));
    const analyst = toInstances(aflReport([ev(46, 180, "Start Quarter", "StartQuarter", { playerName: undefined, playerNumber: undefined, playerUid: 0 })]));
    // Decision: Master keeps its real file time (175s = 02:55); it is not shifted to the analyst's 180s.
    expect(master[0].mid).toBe(175);
    expect(analyst[0].mid).toBe(180);
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(1);
    expect(r.summary.extra).toBe(0);
  });

  it("keeps the master Start Quarter just before the analyst's overlap window", () => {
    const noPlayer = { playerName: undefined, playerNumber: undefined, playerUid: 0 };
    const master = toInstances(
      aflReport([
        ev(31, 175, "Start Quarter", "startquarter", { teamName: "", ...noPlayer }),
        ev(32, 182, "Centre Bounce", "centrebounce", { teamName: "", ...noPlayer }),
        ev(40, 186, "Effective Handball", "handball"),
      ])
    );
    const analyst = toInstances(
      aflReport([
        ev(46, 180, "Start Quarter", "StartQuarter", noPlayer),
        ev(47, 183, "Centre Bounce", "CentreBounce", noPlayer),
        ev(52, 186, "Effective Handball", "HandballEffective"),
      ])
    );
    const scoped = scopeToOverlapPaired(master, analyst, 3);
    expect(scoped.master.map((i) => i.stat)).toContain("Start Quarter");
    const r = compareInstances(scoped.master, scoped.analyst, 3);
    expect(r.summary.exact).toBe(3);
    expect(r.summary.extra).toBe(0);
  });

  it("pairs End Quarter markers across the wider window", () => {
    const noPlayer = { playerName: undefined, playerNumber: undefined, playerUid: 0 };
    const master = toInstances(aflReport([ev(1, 1920, "End Quarter", "endquarter", { teamName: "", ...noPlayer })]));
    const analyst = toInstances(aflReport([ev(2, 1927, "End Quarter", "EndQuarter", noPlayer)]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(1);
    expect(r.summary.extra).toBe(0);
  });

  it("pairs each quarter's Start Quarter with its own, not a neighbouring quarter's", () => {
    const noPlayer = { playerName: undefined, playerNumber: undefined, playerUid: 0 };
    const mk = (id: number, t: number, code: string, team: string) => ev(id, t, "Start Quarter", code, { teamName: team, ...noPlayer });
    const master = toInstances(aflReport([mk(1, 175, "startquarter", ""), mk(2, 1927, "startquarter", "")]));
    const analyst = toInstances(aflReport([mk(3, 180, "StartQuarter", "Waratah"), mk(4, 1929, "StartQuarter", "Waratah")]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(2);
    expect(r.summary.extra).toBe(0);
  });

  it("does not pair a Start Quarter with an End Quarter", () => {
    const noPlayer = { playerName: undefined, playerNumber: undefined, playerUid: 0 };
    const master = toInstances(aflReport([ev(1, 100, "Start Quarter", "startquarter", { teamName: "", ...noPlayer })]));
    const analyst = toInstances(aflReport([ev(2, 110, "End Quarter", "EndQuarter", noPlayer)]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(0);
  });

  it("the wider quarter-marker window does not apply to other stats", () => {
    const master = toInstances(aflReport([ev(1, 175, "Effective Kick", "kick")]));
    const analyst = toInstances(aflReport([ev(2, 180, "Effective Kick", "KickEffective")]));
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(0);
  });

  it("master Shot with statTypeCode Goal is a Goal and pairs Exact with the analyst Goal", () => {
    const master = toInstances(aflReport([ev(58, 203, "Shot", "Goal", { playerName: "Robert Warrell", playerNumber: 31 })]));
    const analyst = toInstances(aflReport([ev(64, 203, "Goal", "Goal", { playerName: "Robert Warrell", playerNumber: 31 })]));
    expect(master.map((i) => i.stat)).toEqual(["Goal"]);
    const r = compareInstances(master, analyst, 3);
    expect(r.summary.exact).toBe(1);
    expect(r.summary.wrongStat).toBe(0);
  });
  it("only Shot with code Goal becomes Goal: Behind, Shot in Play and Shot with other codes keep their name", () => {
    const m = toInstances(
      aflReport([
        ev(1, 100, "Behind", "behind"),
        ev(2, 200, "Shot in Play", "shotinplay"),
        ev(3, 300, "Shot", "Behind"),
      ])
    );
    expect(m.map((i) => i.stat)).toEqual(["Behind", "Shot in Play", "Shot"]);
  });  it("accuracy card grades name-only AFL instances from differing-code master/analyst", () => {
    const master = toInstances(aflReport([ev(1, 100, "Goal", "goal"), ev(2, 200, "Pressure Act", "pressureact")]));
    const analyst = toInstances(aflReport([ev(3, 101, "Goal", "Goal"), ev(4, 200, "Pressure Act", "PressureAct")]));
    const m = filterToAccuracyCard(master, "afl", "scoring");
    const a = filterToAccuracyCard(analyst, "afl", "scoring");
    expect(m.map((i) => i.stat)).toEqual(["Goal"]);
    const pa = computeAflPlayerAccuracy(compareInstances(m, a, 3).rows);
    expect(pa.scoring.pct).toBe(1);
  });
});

describe("AFL comparison rules (user decisions)", () => {
  const status = (m: JsonEvent[], a: JsonEvent[]) =>
    compareInstances(toInstances(aflReport(m)), toInstances(aflReport(a)), 3).rows.map((r) => r.status);
  const other = { playerName: "Other Player", playerNumber: 9, playerUid: 999 };

  it("treats any Rebound 50 variant pairing as Exact", () => {
    for (const [mn, an] of [
      ["Rebound 50 - Deep", "Rebound 50"],
      ["Rebound 50 - Shallow", "Rebound 50"],
      ["Rebound 50 - Shallow", "Rebound 50 - Deep"],
    ])
      expect(status([ev(1, 100, mn, "rebound50")], [ev(2, 100, an, "Rebound50")])).toEqual(["exact"]);
  });

  it("leaves Rebound 50s names alone", () => {
    const i = toInstances(aflReport([ev(1, 100, "Rebound 50s - Deep", "rebound50deep")]));
    expect(i[0].stat).toBe("Rebound 50s - Deep");
  });

  it("shows Kick In at its real file time (no +6s), and pairs master vs analyst", () => {
    const m = toInstances(aflReport([ev(517, 1065, "Kick In", "kickin")]));
    const a = toInstances(aflReport([ev(444, 1061, "Kick In", "KickIn")]));
    expect(m[0].mid).toBe(m[0].start);
    expect(a[0].mid).toBe(a[0].start);
    const a2 = toInstances(aflReport([ev(445, 1063, "Kick In", "KickIn")]));
    expect(compareInstances(m, a2, 3).rows.map((r) => r.status)).toEqual(["exact"]);
  });
  it("ignores Home/Away Half (and Zone) on both sides", () => {
    const names = ["Home Half", "Away Half", "Home Half Zone", "Away Half Zone"];
    const m = names.map((n, i) => ev(i + 1, 100 + i, n, "backhalf"));
    const a = names.map((n, i) => ev(i + 10, 100 + i, n, "backhalf"));
    expect(toInstances(aflReport(m))).toEqual([]);
    expect(status([...m, ev(30, 200, "Turnover", "turnover")], [...a])).toEqual(["missed"]);
  });

  it("pairs master Turnover with analyst Player Turnover for the same player, else Wrong player", () => {
    expect(status([ev(1, 100, "Turnover", "turnover")], [ev(2, 100, "Player Turnover", "Turnover")])).toEqual(["exact"]);
    expect(status([ev(1, 100, "Turnover", "turnover")], [ev(2, 100, "Player Turnover", "Turnover", other)])).toEqual(["wrong_player"]);
  });

  it("treats Loose Ball Get and Hard Ball Get as one stat (same player exact, else Wrong player)", () => {
    expect(status([ev(1, 100, "Loose Ball Get", "looseballget")], [ev(2, 100, "Hard Ball Get", "hardballget")])).toEqual(["exact"]);
    expect(status([ev(1, 100, "Hard Ball Get", "hardballget")], [ev(2, 100, "Loose Ball Get", "looseballget")])).toEqual(["exact"]);
    expect(status([ev(1, 100, "Loose Ball Get", "looseballget")], [ev(2, 100, "Hard Ball Get", "hardballget", other)])).toEqual(["wrong_player"]);
  });

  it("treats Boundary Throw as Throw In and Tackle Eff. as Tackle Eff", () => {
    const np = { playerName: undefined, playerNumber: undefined, playerUid: 0 };
    expect(status([ev(1, 100, "Boundary Throw", "boundarythrow", np)], [ev(2, 100, "Throw In", "ThrowIn", np)])).toEqual(["exact"]);
    expect(status([ev(1, 100, "Tackle Eff", "TackleEffective")], [ev(2, 100, "Tackle Eff.", "TackleEffective")])).toEqual(["exact"]);
  });

  it("pairs Free For/Against - <desc> with the master name when the description matches", () => {
    const m = (n: string) => [ev(1, 100, n, "free_holdingtheball")];
    expect(status(m("Holding the ball"), [ev(2, 100, "For - Holding the Ball", "Free_HoldingTheBall")])).toEqual(["exact"]);
    expect(status(m("Holding the ball"), [ev(2, 100, "Against - Holding the Ball", "Free_HoldingTheBall")])).toEqual(["exact"]);
    expect(status(m("Holding the ball"), [ev(2, 100, "For - Holding the Ball", "Free_HoldingTheBall", other)])).toEqual(["wrong_player"]);
    expect(status(m("Holding the ball"), [ev(2, 100, "For - Holding the Man", "Free_HoldingTheMan")])).toEqual(["wrong_stat"]);
  });
});
describe("AFL display time and markers", () => {
  it("shows every stat at its file time (no lead-in offsets)", () => {
    const stats: [string, string][] = [
      ["Effective Kick", "EffectiveKick"],
      ["Ineffective Kick", "IneffectiveKick"],
      ["Uncontested Mark", "UncontestedMark"],
      ["Turnover", "turnover"],
      ["Player Turnover", "Turnover"],
      ["Team Turnover", "TeamTurnover"],
      ["Behind", "Behind"],
      ["Rushed Behind", "RushedBehind"],
      ["Centre Bounce", "CentreBounce"],
      ["Around Ground Bounce", "AroundGroundBounce"],
      ["Kick In", "KickIn"],
      ["Throw In", "ThrowIn"],
    ];
    const events = stats.map(([n, c], i) => ev(i + 1, 100 + i * 100, n, c));
    const inst = toInstances(aflReport(events));
    expect(inst).toHaveLength(stats.length);
    for (const x of inst) {
      expect(x.mid).toBe(x.start);
    }
    expect(inst.find((x) => x.stat === "Contested/Uncontested Mark")!.mid).toBe(300);
  });

  it("ignores Home Inside F50 and Away Inside F50 on both sides", () => {
    const e = [
      ev(1, 100, "Home Inside F50", "inside50home"),
      ev(2, 110, "Away Inside F50", "inside50away"),
      ev(3, 120, "Deep I50", "deepinside50"),
    ];
    expect(toInstances(aflReport(e)).map((x) => x.stat)).toEqual(["Deep I50"]);
  });

  it("flags only the AFL marker stats for purple display", () => {
    for (const n of ["Start Quarter", "End Quarter", "Centre Bounce", "Around Ground Bounce", "Throw In"])
      expect(isAflMarkerStat(n)).toBe(true);
    const boundary = toInstances(aflReport([ev(1, 100, "Boundary Throw", "boundarythrow")]));
    expect(isAflMarkerStat(boundary[0].stat)).toBe(true);
    for (const n of ["Kick In", "Turnover", "Bounce", "Effective Kick"]) expect(isAflMarkerStat(n)).toBe(false);
  });
});
describe("AFL I50 zone markers", () => {
  it("ignores Home/Away I50 Zone and Home/Away Inside F50 but keeps real Inside 50 stats", () => {
    const e = [
      ev(1, 100, "Home I50 Zone", "inside50home"),
      ev(2, 110, "Away I50 Zone", "inside50away"),
      ev(3, 120, "Home Inside F50", "inside50home"),
      ev(4, 130, "Away Inside F50", "inside50away"),
      ev(5, 140, "Deep I50", "deepinside50"),
      ev(6, 150, "Shallow I50", "shallowinside50"),
      ev(7, 160, "Inside 50", "Inside50"),
    ];
    expect(toInstances(aflReport(e)).map((x) => x.stat)).toEqual(["Deep I50", "Shallow I50", "Inside 50"]);
  });
});

describe("AFL Kick In pairing (TEMPORARY 30s rule)", () => {
  const other = { playerName: "Other", playerNumber: 7, playerUid: 99 };
  const run = (masterT: number, analystT: number, analystExtra: Partial<JsonEvent> = {}) => {
    const m = toInstances(aflReport([ev(1, masterT, "Kick In", "kickin")]));
    const a = toInstances(aflReport([ev(2, analystT, "Kick In", "KickIn", analystExtra)]));
    return compareInstances(m, a, 3).rows.map((r) => r.status);
  };
  it("pairs same player within 30s as exact", () => {
    expect(run(597, 580)).toEqual(["exact"]);
    expect(run(1065, 1061)).toEqual(["exact"]);
  });
  it("pairs a different player within 30s as Wrong player", () => {
    expect(run(597, 580, other)).toEqual(["wrong_player"]);
    expect(run(6871, 6862, other)).toEqual(["wrong_player"]);
  });
  it("does not pair beyond 30s (same or different player)", () => {
    expect(run(597, 560).sort()).toEqual(["extra", "missed"]);
    expect(run(597, 560, other).sort()).toEqual(["extra", "missed"]);
  });
  it("does not widen the tolerance for other stats", () => {
    const m = toInstances(aflReport([ev(1, 597, "Effective Kick", "kick")]));
    const a = toInstances(aflReport([ev(2, 580, "Effective Kick", "KickEffective")]));
    expect(compareInstances(m, a, 3).rows.map((r) => r.status).sort()).toEqual(["extra", "missed"]);
  });
});
// Regression: Centre Bounce / Throw In / Around Ground Bounce / Start Quarter
// must display at the file relativeTime, also after the app re-serializes the
// timeline (master edit, saved check, dispute correction, Download JSON).
describe("AFL marker display time survives a JSON round trip", () => {
  // Shapes mirror Reports32710.json (master) and the pd-810-32710 analyst feed.
  const marker = (uid: number, relativeTime: number, statTypeName: string, statTypeCode: string, preBuffer: number) =>
    ev(uid, relativeTime, statTypeName, statTypeCode, {
      teamName: "",
      teamUid: 0,
      playerName: "",
      playerUid: 0,
      playerNumber: undefined,
      ...({ preBuffer, postBuffer: 15 } as Partial<JsonEvent>),
    });
  const master = aflReport([
    marker(30000, 175, "Start Quarter", "StartQuarter", 5),
    marker(30001, 182, "Centre Bounce", "CentreBounce", 5),
    marker(30082, 425, "Boundary Throw", "BoundaryThrow", 5),
    marker(30309, 1422, "Around Ground Bounce", "AroundGroundBounce", 8),
    ev(30010, 200, "Effective Kick", "KickEffective"),
  ]);
  const analyst = aflReport([
    marker(46, 180, "Start Quarter", "StartQuarter", 0),
    marker(47, 183, "Centre Bounce", "CentreBounce", 0),
    marker(90, 425, "Throw In", "ThrowIn", 0),
    marker(300, 1423, "Around Ground Bounce", "AroundGroundBounce", 0),
  ]);
  const expected: Record<string, [number, number]> = {
    "Start Quarter": [175, 180],
    "Centre Bounce": [182, 183],
    "Throw In": [425, 425],
    "Around Ground Bounce": [1422, 1423],
  };
  const reimport = (insts: ReturnType<typeof toInstances>) => {
    const parsed = JSON.parse(serializeInstancesToJson(insts));
    return jsonEventsToInstances(parsed.allStatistics, jsonAdapterOptionsForReport(parsed));
  };
  const midOf = (insts: ReturnType<typeof toInstances>, stat: string) =>
    insts.find((i) => i.stat === stat)?.mid;

  it("native feeds: displayed time equals relativeTime on both sides", () => {
    const m = toInstances(master);
    const a = toInstances(analyst);
    for (const [stat, [mt, at]] of Object.entries(expected)) {
      expect(midOf(m, stat), `master ${stat}`).toBe(mt);
      expect(midOf(a, stat), `analyst ${stat}`).toBe(at);
    }
  });

  it("re-serialized feeds: displayed time still equals relativeTime on both sides", () => {
    const m = reimport(toInstances(master));
    const a = reimport(toInstances(analyst));
    for (const [stat, [mt, at]] of Object.entries(expected)) {
      expect(midOf(m, stat), `master ${stat}`).toBe(mt);
      expect(midOf(a, stat), `analyst ${stat}`).toBe(at);
    }
    // Other stats also stay at file time (no +5s kick lead-in).
    expect(midOf(m, "Effective Kick")).toBe(200);
  });

  it("re-serialized master pairs with the analyst at the file-time difference", () => {
    const r = compareInstances(reimport(toInstances(master)), toInstances(analyst), 3);
    const delta = (stat: string) =>
      r.rows.find((row) => row.status === "exact" && row.master?.stat === stat)?.timeDelta;
    expect(delta("Centre Bounce")).toBe(1);
    expect(delta("Throw In")).toBe(0);
    expect(delta("Around Ground Bounce")).toBe(1);
    expect(delta("Start Quarter")).toBe(5);
  });
});
