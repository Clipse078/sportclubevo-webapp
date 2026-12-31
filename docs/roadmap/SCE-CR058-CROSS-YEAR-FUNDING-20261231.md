# CR058 · Cross-year team-season funding planning (STAGE evaluation increment)

Finance → Budget → Saisonbudget über Finanzjahre. Select two current approved, active, non-overlapping annual baselines, then the same eligible canonical TeamSeason and primary organisation unit from both. Select one expense account and period per year, enter amounts and explicitly verify the scenario against a new consistent read. Annual line and team-share bounds are validated independently; different currencies, stale versions, overlap, foreign data and denied permissions fail closed. Missing annual share or a period gap is explicitly marked. The verified total is **non-binding**, not available/spendable funds; no write, commitment, payment, allocation, reservation or new role grant. The current baseline options and comparisons are separately fresh-authorized. 
   
Target design: [desktop](../design/targets/CR058/cross-year-funding-desktop-v1.svg) · [mobile](../design/targets/CR058/cross-year-funding-mobile-v1.svg). Actual signed-in synthetic screen evidence and independent performance/visual assessment are separate.

Still open for CR058: persistent governed multi-year funding plans and slices, spending entitlement, commitment/actual attribution and full finance integration. Existing canonical migration draft #1240 is separate; no hosted migration is part of this candidate. No production environment, FCA alias or hosted database change. 

### Cross-year QA — pending exact verification

Check the alert element's own text and require a successful server-side recheck between the explicit denial and disabled capability cases. This rules out a stale identical alert satisfying both tests. Verify six viewport widths and retain the ledger comparison excluding only the deliberately changed baseline timestamp. Test-only change, no runtime permissions, API, schema, financial or native behavior changes. Visual and independent approval remain open.

### Finance route stylesheet delivery candidate

The prior paired signed-in lab run (53032175600, exact head 92350dac3cb2cf2a56231fe4778aee0ffa21bb8d) still recorded mobile funding cold/repeat LCP of 1308/1220 ms. The budget route's route-specific CSS completed at about 1114 ms after the already segmented shared CSS. As a follow-up to the root CSS segmentation, the workspace navigation and period/activity controls can load without the planning-matrix and chart-only styles. Local selector/declaration parity was checked against the previous modules including media/container conditions; a local keyframe is duplicated only where required by module scoping. Combined gzip source size for the lightweight modules is 2114 bytes versus 6097 bytes for both previous modules. This is a source-size measure, not actual route transfer size or a release score.

Local focused checks: 60/60 across seven suites, including source delivery boundaries, semantic tokens and adjacent finance controls; scoped lint. Existing signed-in finance gates remain mandatory, including exact candidate paired cold/warm browser performance with physical disposable data, tenant/permission isolation, actual desktop/mobile QA, and independent acceptance. No change to permissions, finance calculations, schema, interaction semantics, or release thresholds. No final acceptance claimed.
