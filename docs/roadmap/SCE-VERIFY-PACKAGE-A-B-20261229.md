# SCE packages A/B security and interaction checkpoint · 29 December 2026

**Acceptance HOLD.** Starting candidate `c4b30bc103f96b4a088dce7b55b4134554253a31` on draft #1210. This checkpoint advances four CRs to local automated passes, not final closure. 19/82 have local automated evidence; 63 have other outstanding implementation/verification, and all 82 still require final acceptance. CR004 remains previously verified live. No STAGE/PROD deployment or hosted configuration changes.

## Changes

- CR021: the public current-week Wochenplan now treats the internal plan as candidates only. Live active tenant, reviewed same-tenant event of exact type, separate website/Wochenplan flags, canonical owner and active team-season/team website switches are required. Legacy team/season matches use exact ownership proof; stale/conflicting/cross-tenant owner records and tournament-only match owners fail closed. Training requires an approved, unarchived same-tenant parent series, exact session/series/season, active team and both website/training website flags. Enrichment and summary labels follow authorised candidates; withdrawn or wrong-season rows do not contribute hidden team labels. One batched event owner query, not per-row requests. Infoboard permission remains independent. Existing tournament participant display and legacy season-feed runtime unchanged.
- CR078: assignment dialog keyed by exact kind and ID, cancels abandoned reads, validates goal identity/version and expected mutation acknowledgement, prevents duplicate submits and stale refreshes; strategy writes must return the selected identity. Task mutations keep canonical guarded action. Existing permissions and API contracts unchanged; this does not claim strategy write CAS or new rights.
- Hierarchy lint: removed cascading effect state changes and impure render-time clock; scope-keyed tree/sprint snapshots, abort abandoned fetches, clear stale private rows on access denial; preserve server-authorised quick-create availability after transient failures only, not after revocation. Local overdue clock changes on filter selection, focus and minute timer without extra network requests. Expansion uses scoped session storage external-store subscription with local fallback.
- Corrected older regression fixtures to exercise exact live membership and canonical notification read scope/order, exact current-season query and team tenant filter. Retain negative and positive assertions; added revoked membership case. Existing notification/strategy-reference/season-feed runtime not relaxed.

## Evidence

[Machine-readable latest result per test file](SCE-VERIFY-PACKAGE-A-B-20261229.json): **740 passed, zero failed, three skipped across 50 distinct selected files**. Do not sum duplicate reruns. This includes 199 passed cases across nine migrated-database fixture files, six specifically for public current-week authority, plus one optional disposable file with two skipped. The latter requires the dedicated loopback database identity and was not pointed at a hosted database. CR083 real Chromium layout case was skipped because the required executable was not available. Those skips are NOT acceptance. The ten initially failing regressions were resolved by explicit fixture corrections and task-list transient/denied distinction; corrected rerun 47/47 across four files. Selected files were run with empty inherited environment except PATH/HOME/CI; database fixtures replay checked-in migrations against disposable local synthetic data. No actual tenant data or paid service.

| CR | Current local verification | Remaining |
|---|---|---|
| CR003 | LOCAL_AUTOMATION_PASS | Private references across three levels: authenticated exact candidate linking and download/scan/role and performance gates. |
| CR021 | LOCAL_AUTOMATION_PASS | Actual signed-in settings, public season/current-week/Infoboard external parity, tournament participant privacy, concurrent revocation and performance; no new release. |
| CR026 | LOCAL_PARTIAL_EVIDENCE | Verified guardian and full roster/person/staff flows, roles and devices. |
| CR074 | LOCAL_PARTIAL_EVIDENCE | Full security/migration, scanner, actual authorised Knowledge and performance gates. |
| CR075 | LOCAL_PARTIAL_EVIDENCE | Verified guardian, complete trainer/parent scoped commands and roles, native device and skipped directory DB case. |
| CR076 | LOCAL_AUTOMATION_PASS | Native actual approved policy, switches and legal wording, device and full build/role/latency gates. |
| CR078 | LOCAL_AUTOMATION_PASS | Actual signed-in assignments, concurrency rights, target desktop/mobile and performance. |
| CR080 | LOCAL_PARTIAL_EVIDENCE | Full preferences/delivery and web/native UX, role and measured latency. |
| CR081 | LOCAL_PARTIAL_EVIDENCE | Full actual query/action scope, live revocation, cross-role UX and load. |
| CR082 | LOCAL_PARTIAL_EVIDENCE | Full person/privacy context across surfaces, actual touch/hover/focus and timing. |
| CR083 | LOCAL_PARTIAL_EVIDENCE | Actual responsive browser, independent-session freshness, measured p95 and role/target parity. |

The 19 local passes do not mean 19 fully accepted CRs. No 9.5/10 score is inferred from test counts. Full integrated build, full repository lint/types, signed-in target QA, actual tenant-isolation role/device acceptance and performance are outstanding. Persistent goal service retry was unavailable; no claim of unattended continuation.

Scoped ESLint: all 13 changed TypeScript/TSX files checked; zero errors; the one unused import warning was removed and its file rerun with zero warnings. The three known hierarchy findings are cleared. Route governance: zero blockers; mobile impact review present.

Follow-up on the same selected runtime/test scope: strict TypeScript initial rerun revealed duplicate wochenplanVisible fixture keys after typing cleanup. Removed exact duplicates, 24/24 current-week test rerun, then strict affected-domain TypeScript including the newly touched finance preview files exited zero. No type suppression. Final affected ESLint passed. See next C/D checkpoint for additional evidence.
