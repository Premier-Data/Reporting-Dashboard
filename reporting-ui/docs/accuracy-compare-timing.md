# Accuracy Compare: stat timing and match tolerance

Reference for how a coded stat is placed on the timeline ("code time") and how
master and analyst stats are matched. Source of truth is the code; this file
was written from it. If you change a value in the code, update this file.

Files:

- `lib/comparison/xml-compare.ts` - `STAT_START_OFFSETS` (the offset table),
  `codeTime()` (applies it), `compareInstances()` (does the matching).
- `lib/comparison/json-adapter.ts` - reads a JSON feed into the same shape and
  calls the same `codeTime()`.
- `app/accuracy-compare/page.tsx` - the Tolerance control and its default.

## 1. Master and analyst use the same timing

There are no separate master or analyst offsets. Every instance, from an XML
file or a JSON feed, gets its code time (`mid`) from the one `codeTime()`
function, so a stat sits at the same offset on both sides. This is what the
matcher compares.

- Stat names are normalised first: lower case, runs of spaces collapsed
  (`normStat`). A rule matches if the normalised name CONTAINS the keyword,
  unless the rule is marked "exact", in which case the whole name must equal
  the keyword.
- XML: `start` and `end` are the lead/lag window in seconds.
- JSON feed: `relativeTime` is used as `start`. A native feed has no end time,
  so `end = start` and the midpoint is the start itself.
- JSON option `timeSemantics: "code-time"` (not the default) uses
  `relativeTime` directly as the code time with no offsets.
- JSON option `quarterOffsets` (per-quarter seconds) is optional and unset by
  default. The confirmed Chester/Merthyr feed needs none because its clock
  keeps counting across quarters.
- The JSON adapter applies no per-stat time shift of its own. (A former -6 s
  throw-in shift was removed.)
- Exception, AFL: an Aussie Rules JSON feed is read in name mode (see below)
  and applies NO fixed offset or midpoint rule. Every stat, including Centre
  Bounce, Throw In, Around Ground Bounce, Start/End Quarter, Kick In and
  Uncontested Mark, displays and matches at its JSON `relativeTime`. This also
  holds for this app's Download JSON (which is tagged `sport: "afl"`).
  Football/soccer feeds and SportsCode XML keep the offset table below.
- Aussie Rules JSON (report has `sport: "afl"`, or `q3Start`/`q4Start` > 0, or
  AFL stat names with all quarter starts 0) identifies stats by
  `statTypeName` only; `statTypeCode` is ignored.

## 2. Code time rules (first match wins; football and XML only)

1. Fixed offset table: code time = `start + offset`. Not clamped to the window
   end.
2. Name contains `shot saved`: midpoint - 2 s.
3. Name contains `touch`, `foul` (also covers "Fouls Drawn"), `claim` or
   `save`: midpoint + 2 s.
4. Anything else: midpoint, `(start + end) / 2`.

### Fixed offset table (rule 1)

The first matching row in this order is used.

| Keyword | Match | Offset after start |
|---|---|---|
| `corner` | contains | +5 s |
| `uncontested mark` | contains | +5 s |
| `around the ground bounce` | contains | +9 s |
| `around ground bounce` | contains | +9 s |
| `ball up` | contains | +9 s |
| `centre bounce` | contains | +6 s |
| `center bounce` | contains | +6 s |
| `kick in` | contains | +6 s |
| `kick-in` | contains | +6 s |
| `turnover` | contains | +7 s |
| `ineffective kick` | contains | +5 s |
| `effective kick` | contains | +5 s |
| `rushed behind` | exact | +6 s |
| `rushed behinds` | exact | +6 s |
| `behind` | exact | +30 s |
| `behinds` | exact | +30 s |

Notes:

- The table does not distinguish sport inside `codeTime()`. AFL JSON never
  calls it (see section 1), so in practice the table applies to football/soccer
  JSON and to SportsCode XML. The code comment calls `corner` a football stat;
  the others use AFL terms.
- "Exact" rows match the whole stat name, so `behind` does not catch "Behind
  Assist".
- `rushed behind` is listed before `behind` on purpose.

### Stats with deliberately NO fixed offset

- Goals: use the midpoint. A +45 s offset was removed because it put the code
  time about 35 s past the instance's own end.
- Throw-ins: use the midpoint. A +7 s offset was removed because throw-ins show
  no consistent lead-in (see check 562 investigation).

## 3. Match tolerance

- A master stat and an analyst stat can match only if their code times differ
  by no more than the tolerance (`|master.mid - analyst.mid| <= tolerance`).
- The Tolerance control on the Accuracy Compare page offers +/-2 s, +/-3 s and
  +/-5 s. The default is +/-3 s. Each saved check stores the value it used.
- One tolerance applies to all stats. No per-stat tolerance exists.
- Time is not the only test. Team, stat (including base action ignoring
  "successful/unsuccessful"), and player also affect whether a pair counts as
  a match, exact, wrong stat, wrong player, and so on. That logic is in
  `compareInstances()` and is not described here.

## 4. Not covered here

- Video review auto-skip and seek (`app/accuracy-compare/review-seek.ts`) is a
  separate display concern. The timeline order stays sorted by code time.
- Not verified: whether previously saved checks are recomputed from their
  stored XML when opened, so it is not known whether changing an offset alters
  old results on screen.
