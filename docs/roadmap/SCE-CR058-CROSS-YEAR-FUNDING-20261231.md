# CR058 · Cross-year team-season funding planning (STAGE evaluation increment)

Finance → Budget → Saisonbudget über Finanzjahre. Select two current approved, active, non-overlapping annual baselines, then the same eligible canonical TeamSeason and primary organisation unit from both. Select one expense account and period per year, enter amounts and explicitly verify the scenario against a new consistent read. Annual line and team-share bounds are validated independently; different currencies, stale versions, overlap, foreign data and denied permissions fail closed. Missing annual share or a period gap is explicitly marked. The verified total is **non-binding**, not available/spendable funds; no write, commitment, payment, allocation, reservation or new role grant. The current baseline options and comparisons are separately fresh-authorized. 
   
Target design: [desktop](../design/targets/CR058/cross-year-funding-desktop-v1.svg) · [mobile](../design/targets/CR058/cross-year-funding-mobile-v1.svg). Actual signed-in synthetic screen evidence and independent performance/visual assessment are separate.

Still open for CR058: persistent governed multi-year funding plans and slices, spending entitlement, commitment/actual attribution and full finance integration. Existing canonical migration draft #1240 is separate; no hosted migration is part of this candidate. No production environment, FCA alias or hosted database change. 

### Cross-year QA — pending exact verification

Check the alert element's own text and require a successful server-side recheck between the explicit denial and disabled capability cases. This rules out a stale identical alert satisfying both tests. Verify six viewport widths and retain the ledger comparison excluding only the deliberately changed baseline timestamp. Test-only change, no runtime permissions, API, schema, financial or native behavior changes. Visual and independent approval remain open.
