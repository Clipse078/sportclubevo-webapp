# CR067/068/070 — STAGE evaluation release

30 Dec 2026, 19:09 CET. PR #1225 exact candidate `7e95ba8dc47f28ed75544e18c5fa8ecd6c847d5b`; STAGE squash merge `38c672f8e0f260a169dc1f921565cf6193c7af98`; Vercel deployment `dpl_HqFvck2dU3HoBjCenpQnoG6cKxu1`.

## Delivered

- CR067: fresh effective module permission keys for shared Knowledge navigation and actions, canonical file/document ACL retained, restricted ancestor metadata suppressed on current/published-version views; directly accessible child promoted without restricted parent identity.
- CR068: compact searchable root directory with authorized active files and folders, type/size/date and direct links; explicit folder creation and empty state validated, upload scanner policy unchanged.
- CR070: searchable read-only list of accessible pages across bounded spaces; no automatic redirect or implicit initialization; an own-account capable manager may explicitly create the first draft on an empty tenant.

## Exact QA

20/20 focused tests; integrated typecheck/build, migration safety, design-system, performance safeguards and route lifecycle governance all green; real disposable migrated PostgreSQL + signed-in Chromium desktop/mobile PASS including mixed-role navigation, authorized root files, filters/direct document, explicit accessible child with concealed parent/space names in current/published version, API 403 and settled direct route denial for documentation-only user, actual manager initial draft setup and new root-folder creation. Screenshot artifact 18264228233 reviewed.

[Exact CI](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52807638159) and [signed-in screenshots](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52807638159/artifacts/18264228233). Earlier checks caught invalid test fixtures (PERSON grants are not canonical published audience; now real active ORG_UNIT membership) and a streaming redirect race (now waits for browser denial and checks API 403/direct-file absence). No authorization gates were weakened. All exact applicable checks green.

## Live verification

30 Dec 2026, 19:09 CET: Vercel READY at https://stage.sportclubevo.com, exact merge 38c672f8e0f260a169dc1f921565cf6193c7af98; /api/health HTTP200 OK; /api/health/diag HTTP200 exact STAGE commit, runtime identity PASS, isolated DB fingerprint f2b339b5eb5271d1, invitations DRY_RUN. Protected Files and Documentation routes resolve to app login, no unauthorized fixture content; hosted signed-in session unavailable. Exact isolated signed-in desktop/mobile functional/security gate passed. GitHub PROD and FCA operational alias unchanged at 37713ee237691d704203c840f2fc1fa5850a32bf.

## STAGE evaluation exception and remaining gaps

Michael said “Proceed for 30”; interpreted and communicated as approval toward 30/83 live on STAGE with existing limits clearly open. All exact functional/security gates passed before merging. Independent 9.5/10 is unverified; no formal acceptance or PROD promotion.

- CR067: Shared module chrome and full visual/IA target remain open; hosted authenticated smoke and independent 9.5/10 not verified.
- CR068: Global/local search controls remain visually redundant; full three-pane target, actual upload scanner workflow and full file operations belong to separate CR073; independent 9.5/10 not verified.
- CR070: Read-only directory and explicit setup passed; full editor/inspector/template/authoring target belongs to separate CR071; independent 9.5/10 not verified.

Original ledger: **30/83 live** (29 STAGE-only evaluation, 1 accepted/live); 53 remain. Other CRs retain existing status.
