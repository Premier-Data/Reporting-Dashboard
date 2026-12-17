# Verification — Deputy API page enhancements (first iteration)

Implemented per `.agents/tasks/deputy-api-plan.md`. All items (1–10) complete.

## Files changed
- `lib/deputy/format.ts` (new) — pure, strictly-typed, null-safe helpers: `formatAud`, `formatHours2`, `estimatedHourlyRate`, `formatRate`. No React/Deno imports. `lib/format.ts` left untouched (shared loose helpers).
- `lib/deputy/format.test.ts` (new) — 13 vitest cases covering currency/hours formatting, est-rate derivation (incl. div-by-zero, null, negative, non-finite), and `formatRate` fallback.
- `supabase/functions/deputy-read/index.ts` — added `cost` and `on_cost` to the `readTimesheets()` SELECT only. Filter/order/limit/`resolveNames` unchanged. `readRosters` unchanged. Still excluded from Next typecheck in `tsconfig.json`.
- `lib/api/deputy.ts` — added `cost: number | null` and `on_cost: number | null` to `DeputyTimesheetRow`. Transport/anon-key auth unchanged.
- `app/deputy-api/page.tsx` — Area relabel (both tabs), date-range filter (From/To) applied to `roster_date`/`timesheet_date` (empty end = unbounded, ISO lexicographic), new sortable numeric columns Total Pay (`cost`), On-cost (`on_cost`), Est. rate /h (derived `cost/total_time`) on the timesheets tab, right-aligned numeric columns with `tabular-nums`, hours via `formatHours2`, currency via `formatAud`/`formatRate`, updated empty-state colSpan 11→14, search placeholder "unit"→"area". Dark theme / `THEME` and `overflow-x-auto` wrappers preserved.

## Commands run (from `reporting-ui`)
- `npm test` → **219 passed (219)** across 17 files, including `lib/deputy/format.test.ts` (13) and `lib/deputy/deputyRead.test.ts` (11). Exit 0.
- `npx eslint app/deputy-api/page.tsx lib/api/deputy.ts lib/deputy/format.ts lib/deputy/format.test.ts` → **clean (exit 0)**, zero errors/warnings on changed files. (Repo-wide ~256 pre-existing errors in unrelated files were not touched.)
- `npm run build` → **compiled successfully, TypeScript passing**; `/deputy-api` emitted as a static route (`○ (Static)`). Exit 0.
- Static export confirmed: `out/deputy-api.html` exists.
- Client bundle scan (`out/**/*.js` for `service_role` / `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SERVICE_KEY`) → **NO_SERVICE_ROLE_REFERENCES_IN_BUNDLE**. Service-role key not exposed to the browser.

## Notes
- No dev server started (verified via build).
- Deploying `deputy-read` so `cost`/`on_cost` actually appear in responses is the user's operational step; the Deno function is excluded from typecheck so the build does not require a live deploy. Until deployed, `cost`/`on_cost` arrive as `null` and render `-` via the helpers.
- No git commit/push (user handles git). Migrations, deputy-sync, cron migration, and schema grants untouched.
