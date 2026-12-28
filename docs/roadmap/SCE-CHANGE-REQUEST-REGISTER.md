# SportClubEvo · Active and future change-request register

**Owner:** Michael · **Development branch:** `feature/sce-org-hub-20261225` · [Draft PR #1165](https://github.com/Clipse078/sportclubevo-webapp/pull/1165)

Snapshot: 28 December 2026, 10:00 manual recovery cycle. This is the consolidated index of the known interactive CR scope, including future dependencies, not a release claim. Detailed implementation evidence remains in [the original interactive register and batch log](SCE-INTERACTIVE-CR-20261227.md), [material & procurement](../design/SCE-MATERIAL-WORKSPACE-20261228.md), and [knowledge workspace](../design/SCE-KNOWLEDGE-WORKSPACE-20261228.md). Existing CR number ranges in the original register remain authoritative; the individual subscopes below expand those grouped entries for tracking, without renumbering the original work or replacing its evidence. The wider product roadmap is linked at the end.

**State key:** **Implemented slice** = specific feature code and local evidence recorded; further acceptance still required. **Partial** = useful implemented work with remaining functionality. **Queued** = accepted scope not yet established as implemented. **Gate** = mandatory verification/approval; does not itself mean a feature shipped. **Optional** = proposal requiring owner prioritisation. Never mark a CR released merely because code was committed, or mark a 9.5/10 score without measured independent acceptance.

Last verified STAGE: `51cfc6aa`; last known live: `33972264`. All seven hosted workflows completed successfully on Batch AL `9c5d3efe` (including the full strict Next build and actual Design System Chromium checks); new batches require fresh exact-head evidence. Follow draft PR #1165 for the current exact head, gates and outstanding work. No feature-to-STAGE/PROD promotion, no new environment or hosted data changes are authorized in this CR run.

## 1. Vereinsentwicklung, meetings, global visual system (CR001–013)

| CR | Scope | State | Evidence / next acceptance |
|---|---|---|---|
| CR001 | Global Copper Flow semantic vectors; sport-specific variants when appropriate | Partial | A/X: shared paint, sport and meeting variants; remaining audit of every actual rendered icon, geometry, accessibility and all routes. Old STAGE screenshot is not evidence of latest branch. |
| CR002 | Unified Strategie → Ziel → Aufgabe workspace; fast creation | Implemented slice | A: inline creation and connected hierarchy; verify every role, empty and loaded states and mobile navigation. |
| CR003 | Private documents on all three hierarchy levels | Partial | A/Z: strategy/task existing version references, exact goal-version reference; tenant/ACL and conclusive clean-scan gate; no scanner-dependent new file exposure. |
| CR004 | Remove redundant approval and meeting-link UI | Implemented slice | A: simplified panels; preserve necessary underlying review controls and audit trail. |
| CR005 | Label and colour-code hierarchy levels | Implemented slice | A: shared cues, accessible text and consistent details/rows; independent visual review pending. |
| CR006 | Inline editable titles, description and key fields; no separate edit journey for routine changes | Partial | A/AB: descriptions/status and direct titles across hierarchy; check owner, category, time period and other fields for safe inline parity. |
| CR007 | Fix task loading and real task-ID navigation | Implemented slice | A: server-loaded tasks, recoverable error; test real deep links and role denials. |
| CR008 | Live actual completion counts across three levels | Implemented slice | A/AC: strategy goals, goal tasks, task parent progress; validate data freshness and all levels. |
| CR009 | Compact single-line desktop rows, intentional mobile wrapping | Implemented slice | A: responsive rows; actual desktop/mobile authenticated acceptance still required. |
| CR010 | Direct status changes and semantic priority vectors | Partial | A: goal inline status and priority; review full strategy/goal/task state parity and rollback. |
| CR011 | Consistent Copper Flow meeting buttons, remove accidental blue primary | Implemented slice | A: disabled carry-forward neutrality; audit enabled, disabled and pending states. |
| CR012 | Attendance status colours and labels | Implemented slice | A/X: semantic attendance + meeting icon; verify visual contrast and all attendance states. |
| CR013 | Premium minimal meeting focus mode, timer and agenda/results flow | Implemented slice | A/Y: local Chromium and JS budget evidence; actual signed-in roles and latency pending. |

## 2. Teams, sport capability, season and organisation (CR014–035)

| CR | Scope | State | Evidence / next acceptance |
|---|---|---|---|
| CR014 | Compact Teams directory with identity, roster, status and channels | Implemented slice | B: desktop compact rows, mobile reflow and filters; authenticated data review. |
| CR015 | Persistent unified team cockpit, minimal header, reduce duplicate navigation/cards | Queued | Existing workspace is the foundation; review same header/context, avoid empty tabs and redundant sections. |
| CR016 | Unified programme, games, tournament, results and table views | Partial | F/I/J/N: seasonal availability settings; consolidate programme rows and competition-specific information next. |
| CR017 | Compact Kader & Staff management, access kept separate | Partial | K/M/T and existing roster foundation; unify practical team people management, no implicit coach access/grants. |
| CR018 | Simplified team communication and documents | Queued | Connect existing authorized services; compact composer and file view, no external sends or broadened ACLs. |
| CR019 | Sport programme capabilities per team/season | Partial | F/I/J/N/U: standings, tournament mode, event visibility; configurable G–E tournament-only and D no standings are FCA examples, not universal rules. Extend to all relevant modules. |
| CR020 | Central Team-Einstellungen, effective options and private defaults | Partial | B/F/O: seasonal standings and team/season channel controls; complete remaining feature toggles in one place. |
| CR021 | Effective internal, website and Infoboard visibility | Partial | B/F/L/O/P/U: private new season, separate parent/season controls, actual event consumers; audit all routes, API, public and display caches. No live routing. |
| CR022 | Sport-aware profiles and configurable defaults | Partial | I/J/N/V/X: tournament/standings mode, profile preview and sport icons; tenant-defined multisport capability catalog and legacy mapping remain. |
| CR023 | One-page team creation with canonical TeamSeason, safe publication settings | Partial | B/J/L/O: configured participation and private defaults; finish end-to-end create flow with canonical placement and preview. |
| CR024 | Mandatory canonical TeamSeasonOrgUnit, primary and secondary ordered links | Partial | M/T: preserved primary, no silent promotion, season-scoped sources; review team create, update, archive and all downstream reads. |
| CR025 | Computed communication Zielgruppen tied to team/organisation | Partial | T: preview only using actual assignment data; no automatic campaign, grant or external send. |
| CR026 | Person/player/staff/guardian relationships for the team context | Queued | Existing canonical relationships remain; explicit assignment and visibility review. No implicit access or recipient selection. |
| CR027 | Reusable sport/organisation defaults, visible overrides | Partial | V/G/H: sport and membership defaults; broader profile and override reconciliation. |
| CR028 | Safe visibility and publication preview in creation/settings | Partial | B/L/O/P/U: channels off by default and effective checks; end-to-end explicit preview and existing visibility preservation. |
| CR029 | Registration, waiting list and roster journey | Queued | Preserve existing membership and waiting list flows; link authorized team-season context with explicit review. |
| CR030 | Season rollover, source review and inactive team lifecycle | Partial | L/M/N: private bulk rollover, exact preceding source and optional sport offer copy; budget, membership, material and roster carryover remain independently explicit. |
| CR031 | Team/membership/fee connection, not a duplicate fee ledger | Partial | G/H, C, AA–AG: independent categories and tariff previews; no fees or grants triggered by team membership. |
| CR032 | Multisport tenant configuration and sport-neutral profiles | Partial | V/X: club-admin sport preview and icon choice; complete configurable capability catalog. |
| CR033 | Tenant self-service sport/club onboarding | Partial | V/AG: settings foundations; full onboarding and reconciliation not proven. |
| CR034 | Team/organisation analytics using canonical scope | Queued | Useful current-season totals, no raw personal export by default, no inferred role or public data. |
| CR035 | Preserve Kaderplanung: drafts, primary/secondary roles, explicit publish | Implemented slice | K/M/T: synthetic Chromium and DB scope tests; continue rights, concurrency and cross-module acceptance; no auto-publish. |

## 3. Flexible membership catalogue and contribution configuration (CR036–044)

| CR | Scope | State | Evidence / next acceptance |
|---|---|---|---|
| CR036 | Tenant-managed membership types: add, rename, archive, restore; active, passive, honorary, supporting and custom | Implemented slice | C/AG: sport-neutral catalogue and setup, compatibility classes; safe historical handling and independent grants. |
| CR037 | Default membership suggestion from org and exact team-season, explicit override | Implemented slice | G/H: suggestions, no auto-assignment; preserve conflicts and membership dates. |
| CR038 | Person list/detail colour-coded roles, memberships and effective dates | Partial | C/R: selected category colours and dates; complete distinct person roles, sports/groups, accessible semantic status. |
| CR039 | Durable tariff linkage and contribution previews | Partial | AA/AD/AE/AF: stable IDs, effective-dated category-to-tariff relationships, aggregate preview; actual historical rate/eligibility and governed calculation not finalized. |
| CR040 | Independent effective-dated categories and multi-membership | Partial | C/Q/R/S/AE/AF: no overlap per category, historical day rules and counts; preserve all independent periods and explicit choice. |
| CR041 | Family/multiple membership deduplication and contribution policy | Partial | Q/S/AA/AD/AE/AF: aggregate overlaps and recorded guardian context only; explicit payer, family discounts, exemptions, period/version and obligation deduplication policy remain. No invoices. |
| CR042 | Tenant self-service membership setup | Partial | AG: starter draft and existing admin navigation; full onboarding wizard, scope and import reconciliation pending. |
| CR043 | Legacy membership reconciliation and import review | Partial | W: preview without guessing; individual governed reconciliation, conflicts and audit remain. |
| CR044 | Tenant-selectable accessible category colours | Implemented slice | C/AG: validated sRGB and black/white contrast; verify all actual rendered category views and keep semantic status independent. |

## 4. Material & inventory (CR045–056)

| CR | Scope | State | Dependency / next action |
|---|---|---|---|
| CR045 | Article photo upload, thumbnail, replacement | Gate / queued | Reuse reviewed sponsor-image pattern only where safe; validate/decode/type/size, tenant/private read, no scan bypass. No new external storage or resources. |
| CR046 | Bidirectional inventory by article and team | Partial | AH: actual current team inventory overview including zero teams, scoped inverse read; article distribution, links and historical reconciliation next. |
| CR047 | Compact image-led Material catalog and article distribution | Queued | Photo optional while gate pending; quick filters/issue, clear availability, avoid more cards and redundant counts. |
| CR048 | Team cockpit Material view, correct team-scoped authority | Queued | One view of issued stock/return dates, no grant from team identity alone. |
| CR049 | Exact season allocation, handover, reconciliation and rollover | Queued | Separate season/team lifecycle, no silent stock transfer or duplicate issues. |
| CR050 | Multi-item issue, quantity and responsible holder | Queued | Explicit confirmation, concurrency and atomic stock movements, clear error/retry. |
| CR051 | Return, partial handover, damage, repair, remaining quantities | Partial / queued | Existing inventory transactions remain; extend and prove full lifecycle, history and no negative stock. |
| CR052 | Tenant-selectable quantity/serialized/consumable inventory | Optional | Multisport policies, no unnecessary complexity for small clubs. |
| CR053 | Team kits and configurable minimum/target quantities | Optional | Saved bundles and thresholds after dependable stock truth. |
| CR054 | Mobile QR/barcode and stock count | Optional | Offline/accessibility review, no new device or paid service implied. |
| CR055 | Stock reports, inventory and authorized export | Queued | Tenant, exact date/season, stock reconciliation, aggregate/export permissions. |
| CR056 | Material accessibility, rights, responsive and performance acceptance | Gate | Synthetic and real authorized role/device acceptance, independent UI/UX/workflow/performance score. |

## 5. Team–Finance–Material–supplier ordering (CR057–066)

| CR | Scope | State | Dependency / next action |
|---|---|---|---|
| CR057 | Trainer self-service catalog and one-cart material request | Queued | One team/season, quick quantity and price, stock-first, explicit request preview, no real procurement. |
| CR058 | Finance Teambudgets: canonical seasonal funding, trainer allocation/booked/committed/remaining | Partial | AI/AJ: annual lifecycle review and read-only, not-saved approved-baseline funding preview. Next persist explicit approved slices across accounting years; account for new/deactivated/reactivated teams without auto-reallocation; distinguish missing vs zero and season total vs current spendability. Actuals/commitments/trainer view still pending. |
| CR059 | Reservations, commitments, price/tax variance and economic-obligation reconciliation | Queued | Use canonical obligation evidence and idempotent transactional reservation/release, not duplicate ledger. Hard budget/permissions, race/retry and stale approvals. |
| CR060 | Material team order queue and stock-first shortage routing | Queued | One queue, fulfill available items internally; redirect shortages only after explicit review. |
| CR061 | Tenant-approved thresholds and exception policy | Queued | Configurable approval rules; no automatic privileges, approvals or overspend. |
| CR062 | Supplier identity/combined supplier draft and preview | Queued | Reuse existing Finance supplier identity and scoped contacts, draft only; no real supplier send. |
| CR063 | Partial receipt, backorder, team handoff and tracking | Queued | Link stock movements, open order balance, status and audit. |
| CR064 | Match approved supplier bill to receipt and attributable actuals | Gate / future | Preview only; no automatic posting, invoice issuance, payment or banking. |
| CR065 | Tenant setup for sport, purchasing rules, catalogs and team budgets | Queued | Configurable policies, season and currency, no resources or subscriptions. |
| CR066 | End-to-end procurement role workflow and independent 9.5 target | Gate | Synthetic role, tenant isolation, race, duplicate, denied/retry, budget conservation, real responsive acceptance before any operational activation. |

## 6. Workspace (files) and Documentation (knowledge pages) (CR067–074)

| CR | Scope | State | Dependency / next action |
|---|---|---|---|
| CR067 | One permission-aware knowledge area: files/folders plus existing Documentation | Implemented slice | AK: shared mode switch appears only for independently authorized destinations; no auto-grant or unauthorized navigation; exact actual user reason for missing STAGE entry not yet verified. |
| CR068 | Premium minimal file workspace: obvious create/upload, compact folder/file rows and meaningful empty state | Partial | AK: labelled root create, unique dialog IDs, no duplicated empty sidebar, preserve existing file functions. Continue populated desktop/mobile UX, upload and create journey. |
| CR069 | Unified authorized file/folder search, sort, filters, recent and favourites | Partial / queued | Existing scoped folder search and local recent/favourite features; cross-folder document search and clear no-results/loading, bounded access-aware pagination next. |
| CR070 | Read-only authorized documentation landing and explicit setup | Implemented slice | AK: existing `/dashboard/dokumentation` (not a new module), authorized page tree, no GET seed/grants, explicit first draft setup with fresh capability and resource checks. AL: tree/search use fresh exact-tenant independent module rights and explicit VIEW denial; restricted empty spaces return not-found. Other APIs and bounded multi-space performance still require review. |
| CR071 | Minimal documentation page tree, direct draft authoring, autosave and clear publish/version controls | Partial | AK: existing draft/collaboration, search, versions, archive preserved; quick create directly into authorized active unpublished draft. AL: published search and page-tree read permission parity verified locally; review title hierarchy, collapsed navigation, focus, mobile and publication safety. |
| CR072 | Reusable page templates and contextual links: org, team, strategy, goal, task, meeting | Queued | Link authoritative content without copying data or widening access; optional tenant-selected templates, no sample auto-seeds. |
| CR073 | File operations: reliable upload, preview, version, drag/drop, selected details, batch move and share | Partial / queued | Existing private files, version and ACL tools; review discoverability, bulk integrity/cancellation, file-type preview, access-aware links and fail-closed scanner. No automatic external share. |
| CR074 | Knowledge/files security, migration parity, performance and independent 9.5 acceptance | Gate | AL: disposable tree/search role, revocation, tenant and resource ACL tests; remaining other API parity, safe drafts/publication, access-aware search pagination, version/history/archive/restore, responsive keyboard, request/bundle budgets and exact-head CI. |

## 7. Parent/trainer isolation, connected native privacy and cross-platform delivery (CR075–077)

| CR | Scope | State | Dependency / next acceptance |
|---|---|---|---|
| CR075 | **P0 release gate:** parent/guardian and trainer exact tenant, team-season and organisation isolation across web and native app | Gate | Explicit verified guardian-to-child authority + active canonical roster; active trainer assignment + explicit capability. Preserve independently authorized club-wide roles and current multi-team/child/dual-role unions only; no inferred access or sibling unit inheritance. Batch AM: active same-tenant self/legacy guardian subject and inverse reminder scope, exact current roster and event anchors, personal participation APIs tested with disposable DB. Verified general guardian authority, trainer capabilities, remaining consumers and native scope remain release-blocking. |
| CR076 | Native Datenschutz/Datenschutzerklärung connected to existing SCE privacy/consent module | Queued | Public approved general policy and selected tenant policy before sign-in, after sign-in Profil → Datenschutz; use existing canonical backend/auth/tenant/permissions and policy versions, no duplicate policy text/database. Consolidated native handoff: proposed existing consent-backed read route and app sheet retested in isolation only; correct app-wide approved policy content and actual device acceptance still required. |
| CR077 | Unified ongoing webapp + native app product development lifecycle | Partial / gate | One canonical product/CR register, versioned server contracts, shared synthetic acceptance and paired platform capability matrix. Align module release planning, backward compatibility, native rollout and explicit exceptions; no parallel conflicting ownership or duplicate backend. |

**CR075 acceptance:** default deny on server independently of navigation. Derive actor/tenant from fresh server-side identity; never infer guardian authority from matching email/name, relationship labels or consent receipts alone, nor trainer permissions from team assignment, membership, job title or roster draft alone. Retain active verified child relationships and exact published/current team-season allocations, explicit scoped capabilities, independently authorized tenant-wide administrators, explicit multi-role unions and auditable assignment changes. Check cross-tenant and sibling org/team IDs, stale/inactive/revoked assignments, users, seasons, teams and memberships, direct URLs, API reads/writes, search/counts/calendar, attendance/rosters, communications, documents/downloads, budgets/material, notification recipients, exports and cached/offline web/mobile data. Parents see the authorized child context only; do not disclose unrelated children or private contact, DOB, medical or document fields without a separate legitimate authorization. Verify synthetic negative and positive fixtures before release; preserve draft/publish and external visibility boundaries. No new grants or automated authorization from configuration.

**CR076 acceptance:** premium minimal accessible screen with approved current version/date, responsible entity, policy, contact and actually available privacy settings/rights request path; clear tenant selection, safe offline/stale state. Viewing policy is not consent, no preselected/forced/inferred consent. Preserve guardian verification and existing consent audit; no invented policy or claims of legal compliance, no external contact/publication. Web and native use the same tenant-aware SCE backend and canonical permission/identity/policy services, no direct native database access. Confirm actual available legal policy endpoint/approved content with native workstream; separately authorized integration and real tenant/role/device acceptance before release.

**CR077 acceptance:** operate one SportClubEvo product roadmap for existing and new modules, with the webapp and mobile app as clients of the same versioned SCE backend, canonical domain data, session/identity/tenant policies and authorization. Specify cross-platform use cases before implementing a server contract. Each CR records backend contract/owner, web and native applicability, implementation and exact tested revisions, feature settings, rights, data fields, error/empty/offline behaviour, minimum compatible client version and release dependencies. Use typed/generated API contracts and shared schemas/fixtures where appropriate; keep platform-specific UI (premium minimal native experiences, no webview duplication), semantic design tokens and accessibility. Test authorization and data scoping through the same contract for both clients, including stale app versions, revocation, deep links, notifications, uploads and offline/cache invalidation. Backend changes must preserve approved older mobile clients or fail closed with an actionable update state; do not force migration or roll out automatically. Every relevant future webapp CR gets an explicit native companion acceptance item or an owner-approved, reasoned platform-only exception. Coordinate implementation, contract CI and actual web/native responsive/device tests before release; record release status and rollbacks independently. Owner now consolidated coordination into this webapp CR workstream; use the [verified native handoff and paired capability matrix](SCE-WEB-NATIVE-HANDOFF-20261228.md). Separate mobile scheduler paused; confirm final old-chat manual/goal checkpoint before editing native source. No forced monorepo migration, grants, new services, paid resources or native store release implied.

## 8. Execution order and gates

1. Continue small tested batches; do not start a conflicting cycle. Prioritize current interactive P0 CR075 exact scope and revocation (coordinate CR076 with native workstream), then preserve existing work and remaining ordering dependencies. Verify CR067–071 discovery/creation foundation on the exact head, then address API read/write permission parity, actual responsive renders, accessibility and performance before wider workspace enhancements. CR058 persistent funding and CR059 obligations precede actual trainer budget availability; CR046/048 stock truth precedes order fulfillment. Continue team settings and tenancy/roles cross-cutting fixes; revisit CR001 actual renders across the application.
2. Release readiness and security are independent of feature completeness. See [release inventory](SCE-RELEASE-INVENTORY-20261227.md), [daytime handoff](SCE-DAYTIME-HANDOFF-20261227.md), [module access review](MODULE-ACCESS-REVIEW.md), [role simplification](SCE-PILOT-ROLE-SIMPLIFICATION-2026-12-24.md), [performance manifest](PERFORMANCE-MANIFEST.md), [page quality roadmap](PAGE-QUALITY-ROADMAP.md), [go-live gates](02-go-live-checklist.md). Keep existing grants and authenticated tenant identity intact; use synthetic disposable data only. Scanner PR #1160 is deferred by explicit owner decision. Preserve fail-closed paths; any new scanner-dependent functionality is excluded until approved separately. Never bypass safety, pretend a skipped browser ran or conflate local and hosted checks.
3. Actual full exact-head TypeScript and Next build, CI, local/isolated PostgreSQL where required, synthetic multi-role and authenticated acceptance, routing isolation and rollback readiness precede any separately approved STAGE or PROD decision. Never force push, merge or deploy from this development run without exact owner authorization. No live routing, hosted migrations/SQL, new resources, real communications, publication, credentials/grants, invoices, financial posting/payments or destructive operations.
4. For each start/end update this register or its evidence log with actual time, exact commit/PR, local vs hosted results, unresolved blockers and next task. Keep prior evidence/history; new accepted scope gets a new CR or explicit linked sub-scope, not a replacement. Link new requests here before implementation. Proposed/optional features are not silently approved operationally.

## 9. Broader roadmap and existing parallel requests (not superseded)

This index covers the 77 known interactive CR IDs. Other historic product and release work is retained in the repository; do not duplicate, discard or claim completion of separate PRs or areas. Review [product backlog and other change requests](SCE-BACKLOG.md), [master backlog](sportclubevo-v1-master-backlog.md), [product roadmap](01-roadmap.md), [technical debt](03-technical-debt.md), [post-v1 ideas](08-post-v1-ideas.md), [module dependencies](07-module-dependencies.md), [daytime/overnight handoff](SCE-OVERNIGHT-HANDOFF-20261227.md), and [roadmap documentation index](README.md) for their own evidence/owners. Rights/roles, consent/privacy, Sponsoring, communication, Finance contributions, tournament/planning, website/Infoboard and performance are also tracked there. The consolidated register is the entry point for this CR run, not authority to change unrelated work, grants or deployments.
