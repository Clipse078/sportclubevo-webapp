# Manual STAGE candidate 3 — CR050/CR051 (30 December 2026)

Base: STAGE 65d987c59506a1e16f6f69b462bb94072acef313. Owner-approved [Material team inventory target](../design/targets/CR048/team-inventory-v1.webp), [catalogue target](../design/targets/CR047/material-catalog-v1.webp). Existing /vereinsleitung/material, same design system; no new route, migration, grants, service or production action.

- CR050: atomic issue of distinct stock articles and quantities to a current authorized person or team, common due date, full rollback for stale/invalid item. Catalog and inventory entry point; selected team deep link. No inferred person responsibility or season.
- CR051: selected team return shortcut opens return mode directly, including eligible inactive teams with outstanding non-sample stock. Mixed intact, damaged and missing movements, exact selected due lots or FIFO, mandatory reason for loss/damage; one stock revision per article and common booking identifier. Before confirmation show the quantity across all selected movements and condition totals. Existing team and report views remain.
- Business authority: require own live tenant administrator and independent material and holder role gates; before recipient lookup and inside serializable append transaction. Client previews are not write authority. Test stock, foreign holders, stale revisions, other source types and mixed issue/returns are rejected. No new permissions. No native endpoint or app release.
- Existing material access matrix unchanged. Existing exact season allocation/rollover, serialized inventory, trainer self-service and native workflow remain separate CRs.
- QA evidence: local migrated disposable DB and component cases; candidate CI requires exact integrated typecheck/build, targeted actual Chromium fixtures and governance. Signed-in local/isolated desktop and mobile, target comparison, real concurrency, hosted performance and independent 9.5 quality scores remain HOLD until evidenced. Fixture renders are not signed-in acceptance.
- PROD untouched. Preview deployment disabled for this candidate; no STAGE deployment until pre-STAGE gates are satisfied.

Local exact STAGE-file candidate: 19/19 in 3 suites (10 migrated database cases, 4 team view and 5 navigation); mobile impact check passed. Actual Chromium and integrated CI required on exact committed candidate.

An exact-candidate signed-in CI gate has been authored using a disposable PostgreSQL service and existing verification fixture guard. It will sign into the real Next application, issue and return stock, verify persisted revisions and denied account, and capture 1440/390px synthetic screenshots. No external database, live credentials or deployment. This check is pending, not an acceptance result.
