# Package A · Native member work read foundation (CR075 / CR077) · 29 December 2026

**HOLD — source integration only.** Existing candidate 8042e636d9f6b2c60c8a176bfdc7c935c32a4862 from STAGE 909eadbe, PROD 37713ee2. Original handoff remains intact. The native app previously had an integrated privacy route but no editable club/work route. The new GET-only routes are wired to the existing installed app contract, **disabled by default** behind SCE_MOBILE_WORK_READ_ENABLED and matching canonical deployment/data identity. No environment values, hosted data, mail, consent, uploads or deployment are changed.

## Scope and release exclusions

- Club GET returns only branding, club key/name/ID and the precise own account/membership identity; canonical branding defaults. Reject anonymous, substituted/impersonated, inactive, cross-tenant, caller-supplied query and cross-site requests. Every response private/no-store.
- Work GET returns the actor's own current player roster and explicit, currently allocated trainer programme (existing trainings.manage tenant right required in addition to allocation). No organisation-wide browse, platform-admin inference, historical/foreign team, draft/unpublished activity, notes, family details or contact data. Exact team-season and legacy canonical match anchors, published training ownership, actual override times; bounded 45-day/100-item projection and resource + role/roster + exact membership rechecks.
- This checkpoint intentionally does **not** expose guardian proxy data. Verified general guardian authority must be independently implemented/approved; a relationship record or consent-specific evidence is not sufficient. No task/move/RSVP commands or task management are enabled; the contract has empty actions until a separately reviewed command slice is integrated. Full server test remains explicitly blocked until commands exist. No new rights, migration or native UI changes.

## Target and QA

CR075 is a technical security gate; no new UI or visual target is invented. Retain the [approved native concept](../mobile/checkpoints/2026-12-28/SCE-Mobile-Design-Concept.png) and the existing team and native privacy target designs. Native app real device/export, authenticated STAGE desktop/mobile role journeys and guardian/coach/material/coordinator commands remain on HOLD. Never score 9.5/10 without those and measured cold/warm latency, realistic club size, race/revocation, capacity and performance evidence.

Budget: ordinary warm read p95 ≤300 ms. Explicit allocation cap 100 each for own player and trainer; training/base/override and match candidate reads each bounded to 100; re-read only those candidate IDs, then select ≤100 total. No per-event query, external delivery or paid infrastructure. Record local measured latencies and source query count separately from actual field performance.

## Verification

- Actual local results: 13/13 real native route/database/client contract cases passed after correcting a duplicate synthetic training-series fixture; 105/105 native offline client unit checks passed; route governance passed with zero blocking findings/debt; mobile impact and release ledger checks passed.
- Wider Package A baseline run: 127 tests passed; 201 skipped, including six suites whose fixture setup hooks exceeded 45–60 seconds (no failed test assertion reported); nine suites passed and one skipped. This is not green. Retry timed-out suites serially against isolated synthetic fixtures; do not run resource-intensive type checking concurrently with fixture initialization.

- Run npm run test:work-read --prefix apps/mobile against disposable local schema fixture (actual HTTP route handlers, real Prisma membership/roster/publication/RBAC, real installed client parsing via synthetic transport).
- npm run test:server --prefix apps/mobile remains HOLD until all real commands have proper transactional live authorization and stale-confirmation checks, followed by device acceptance.
- Existing native privacy tests remain separate; no privacy activation or change to approvals.

Next: real verified guardian authority and exact scoped proxy list; trainer and personal participation response commands (version/deadline checks inside canonical transaction); assigned task and move actions with independent role/ownership checks; safe end-to-end native device release and final combined package acceptance.
