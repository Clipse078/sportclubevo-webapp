# 30 December · CR034 + CR083 manual integration candidate

Base STAGE: `65d987c59506a1e16f6f69b462bb94072acef313`. Sources #1215 / #1208, plus actual assignment-time sorting and a localized truthful assigned-today indicator. No PROD, database changes, new role grants or extra Vercel preview.

## CR034 — Team/organisation analytics
- Scope: season analytics inside /dashboard/teams, with active-team/kader/staff totals, primary organisation and publication filters. [Directory target](../design/targets/CR014/teams-directory-v1.webp) and [programme target](../design/targets/CR016/team-programme-v1.webp); roster read capability required, active tenant and exact season, no personal data in the summary. Existing directory visibility unchanged; no mutation. Native team/season authority unchanged; no new native admin analytics screen in this slice.
- Prior isolated #1215 integrated build/typecheck and Chromium passed, but current integrated candidate still needs its own checks. Re-run fixture desktop/mobile and exact read authority; signed-in role QA, target comparison and measured hosted performance not done. HOLD.

## CR083 — Meine Aufgaben
- Scope: own-account dashboard section, canonical assignment predicate, exact open and urgency counts, fresh on navigation/focus, same-browser invalidation after mutations, today-assigned ordering for nonurgent items using canonical assignment timestamps. [Task target](../design/targets/CR083/dashboard-desktop-v1.webp). No RT push, background polling, endpoint, migration or native contract activation. See detailed CR specification and mobile record.
- Signed-in synthetic desktop/mobile with both themes and real workflow acceptance required; fixture render is not signed-in acceptance. Cross-device commit-to-render 5 seconds and hosted performance remain HOLD. No numerical quality score inferred.

## Out of candidate
CR081 global search: documented representative tail latency still above target; keep on its scoped branch, do not silently waive the gate.

## Release disposition
HOLD pending exact combined CI, signed-in role desktop/mobile, target comparison and performance evidence. Do not promote or claim acceptance on compilation/fixture checks alone. STAGE-only after gates; PROD separate.

## Measured optimization checkpoint

First candidate `03c1ed1d4632c32233a4171a300045fd36e02119`: 68/68 targeted cases, 13 suites, no skips including two Chromium fixtures, route and performance governance green (Actions run 52715749218). First candidate query was too slow: 1,000-task disposable paired baseline 293.25 ms p50 / 502.38 ms p95 vs candidate 447.07 / 658.99 ms. Replaced with one tenant/assignee-scoped window aggregate and bounded preview query, rather than two; exact count and preview retain statement consistency. Revised 12-pair baseline p50/p95 301.34/479.13 ms vs optimized 280.90/530.46 ms. Median improved, but tail not accepted and no hosted performance claim. First-head browser and governance evidence does not transfer automatically: rerun final exact head. No Vercel candidate deployment observed; STAGE and PROD aliases unchanged.

## Signed-in acceptance blocker work

Added a real local Next/isolated PostgreSQL Playwright gate: active and historical exact-season organisation totals, publication drilldown, team-only account denied analytics, actual dashboard 1→3 synthetic assignments with browser BroadcastChannel refresh and 1440/390 screenshot captures. The mutation is direct fixture DB assignment; no assertion of cross-device push or actual assignment UI. Existing performance and quality holds remain. No operational credentials or data.

## Owner-approved cross-device freshness

Michael approved the foreground-only 4-second revision check on 30 Dec. No new hosting, API route, DB migration or provider. The server action derives the exact own-account scope, uses canonical live task snapshot and returns only a hash/status. A single check in flight, stops hidden/offline/unmounted, retries after 16 s errors, stops/reloads on unauthorized response, and requests a full refresh only on projection change or same-browser signal. At most 900 action requests per visible dashboard-hour; actual Vercel/Neon charges monitored separately. Tenant-local date boundaries now reuse a bounded, nonpersonal cache with fresh Date objects. Real isolated second browser context test measures commit-to-render against 5 s; no push, direct fixture mutation not an assignment UI. Existing p95 and quality gates still require exact measurement. No PROD or new hosted previews.

Previous exact b0e67bde all integrated and signed-in checks passed; captured screenshots showed duplicate season label and mobile analytics occupying large vertical area. Removed the duplicate summary card (season picker remains authoritative), placed three count cards in one row and added mobile disclosure for analytics while desktop stays expanded; real responsive and role checks updated. Calendar-window compute paired local 30 warm samples, 10 calls/sample, 3 timezones/3 dates inc DST: p50 2.481→0.272 ms, p95 8.610→0.767 ms, exact boundary equality and mutation-isolation passed. This is CPU-only, not end-to-end DB or hosted p95.
