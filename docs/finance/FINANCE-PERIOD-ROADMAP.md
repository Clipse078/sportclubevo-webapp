# SCE Finance delivery roadmap

13 December 2026 · Local development on codex/sce-dashboard-live-data after 9090e31b6.

## 1. Reporting periods and club seasons

Finance resolves the current date in the tenant time zone (fallback Europe/Zurich). Prefer an unarchived tenant finance year's linked season containing that date. Otherwise use the tenant transition settings, with July as the fallback when no start is defined. A July start crosses on 1 July. Never hardcode a season year. The FC Allschwil seed and the database default currently use August. Verify the live configuration separately. No tenant data has been edited.

The selector works at month precision. If a season starts mid-month, the month containing the boundary is included. Explicit fiscal-year and reporting cutoffs constrain the available range. Historical years outside the season stay accessible. Custom filters are local to each view. The standalone simulator defaults to July and uses synthetic entries.

| View | Local behaviour | Preview acceptance |
| --- | --- | --- |
| Übersicht | Chart, result and reporting groups follow the selected period. Month clicks inspect a single month. | Verify partial last month, credits and matching prior-year dates. |
| Planung, Budget, Prognose, Berichte | Authorised period actuals and account drill-down beside annual models | Reconcile with Ist. Keep annual figures, snapshots, editor drafts and publishing independent. Check restricted users. |
| Finanzstruktur | Current finance year activity for accounts with entries | Confirm structure edits remain independent. |
| Ist | Monthly selection through existing fiscal month indexes and URL handling | Test reload, deep links, back, year changes, full year, YTD and quarter modes. |
| Verpflichtungen | Expected payment months by currency. Undated items stay visible separately. | Confirm annual list and status counters remain separate from filtered schedule. |
| Rechnungen and registers | Filter by issue date. Warn about open invoices outside the period. Full contact history remains accessible. | Check changing range cancels pending batch selection and duplicate detection still covers all history. |
| Banking | Filter uploaded statement review by booking month | Confirm hidden months block whole-file import. Check unmatched and undated rows. |
| Einrichtung | Filter financial years by date overlap | Verify gaps and year boundaries without changing setup. |

## 2. Preview and sign-off

- Review the local branch against STAGE before publishing. Confirm Vercel team access, an isolated database and safe test mail. Record deployment URL, migration state and exact SHA.
- Use two authorised sessions. Test creation, duplicate rejection, blocked self-approval, independent approval, external payment recording, refresh, archival and tenant boundaries.
- Exercise phone, tablet and desktop layouts, keyboard focus, reduced motion, long translations, mixed currencies, financial cutoffs and a season rollover. Record automated results separately from owner visual acceptance and UAT. Keep the 9.5 target provisional.

## 3. Financial workflow priorities

1. Supplier invoices. Attach evidence, review extracted fields and support recurring suppliers. Link to commitments and actual payments without duplicate expense entries.
2. Membership fees. Exercise the 800-member run with exclusions, age and team tariffs, email evidence, partial payments, credit handling and reminders.
3. Banking. Prove idempotent statement import and exception handling. Confirm provider onboarding and read-only consent for the FC Allschwil Raiffeisen pilot. Verify disconnect and recovery before a second bank. No payment initiation.
4. Liquidity. Combine verified balances with dated open invoices and commitments. Keep uncertain and undated amounts visible separately.
5. Close and release. Reconcile period reports, audit evidence, permissions and migration recovery before explicit promotion. Tulip Digital admin remains deferred.

## Local evidence

340 tests across 40 files passed. TypeScript diagnostics covered 25 edited source files before the last test additions. Local Chrome component checks used 320, 390 and 1180 px. The season fixture verified 30 June and 1 July 2031 plus an August override. Local fixtures do not establish authenticated Preview results or live tenant settings.

13 December 2026 · The register server action passed a disposable Postgres test with simulated session and permission providers. It rejected self-approval, changed tenant context, revoked access and repeat approvals or payment records. The reviewer could reload a paid bill with the correct audit identities. The test file passed targeted TypeScript diagnostics. Two authenticated Preview sessions remain pending.

### 13 December 2026 · Preview follow-up

Preview b0bc67fce on codex/sce-dashboard-live-data served the seven-tab Finance overview in one authenticated FC Allschwil session. A hard reload reproduced a white dashboard. Shared STAGE lacks invoice and supplier tables. Both nominated accounts have Finance and approval roles. Second session and independent approval remain unverified. Keep shared data read-only.

Use the warm gallery canvas on login and signed-in routes. Check the deployed pages separately from isolated samples. Overview uses the current tenant day bounded by the fiscal year, independently of the forecast snapshot. Blank months remain missing. Signed amounts and differences use green for positive, red for negative and neutral for zero.

Liquidity planning shows cumulative scheduled movement after the stated cutoff. A temporary opening input enables a simulation only. No bank sync implied. Exclude undated and multi-month ranges, carry gaps forward and suppress overallocated projections. Reference guidance: [Xero](https://central.xero.com/0/article/Short-term-cash-flow), [cash calculations](https://business.gov.au/finance/cash-flow/set-up-a-cash-flow-statement), [line charts](https://www.datawrapper.de/blog/line-charts), [accessible tables](https://www.w3.org/WAI/tutorials/images/complex/).
