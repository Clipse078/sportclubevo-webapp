# Interactive change-request run · 27 December 2026

Owner: Michael. Draft PR #1165, feature/sce-org-hub-20261225. New interactive run began at 17:25 CET, hard cutoff 22:00 CET. The earlier 16:00 run concluded; no automatic release of this new batch. STAGE last confirmed at 51cfc6aa (all seven hosted workflows green on that SHA only); live last confirmed 33972264. Keep the two persistent environments separate. No PROD merge, migration, publication, real delivery, credentials/grants, payments, new resources, or hosted SQL. Deploy STAGE only after Michael separately requests it and exact-head gates pass.

## Batch A: local implementation checkpoint

| CR | Scope | Evidence / remaining work |
|---|---|---|
| 001 | Copper Flow default gradient | Shared paint definitions updated; contextual semantic status paint preserved. Full icon geometry and sport-specific variants remain open. |
| 002, 007 | Strategy → Goal → Task workflow | Quick task creation from target details; initial server-loaded task rows; task route uses actual task ID, not target ID; recoverable loading errors. |
| 003 | Documents at each level | Existing versioned private references on strategy and task; exact access checks on strategy references. Goal-specific attachment support still requires an additive model/rights review. No scanner bypass or upload to hosted services. |
| 004 | Simpler interface | Strategy supporting links collapsed; redundant goal approval/link panels removed from detail; underlying review controls and audit history retained. |
| 005 | Hierarchy cues | Shared labelled strategy/goal/task visual hierarchy. |
| 006 | Inline editing | Goal description/status and strategy/task editing improvements. Additional fields/title review remains. |
| 008 | Completion counts | Authoritative goal task and strategy goal counts; task-level broader parent-progress and mobile acceptance pending. |
| 009 | Single-line rows | Container-responsive compact strategy/goal/task rows; wrapped mobile layout. |
| 010 | Semantic priorities/status | Priority vectors and goal inline status mutation; wider status parity review pending. |
| 011–013 | Meeting workspace | Neutral disabled carry-forward buttons, attendance colours with text, redesigned timer/agenda focus mode. |

### Local evidence

- Focused regression: 109 assertions in 18 suites, plus one actual Chromium meeting workspace test (320/390/768/1440/3440 CSS px).
- Strict affected-domain TypeScript passes; unchanged full hosted build gate must run on new SHA.
- Wider affected-domain Vitest run: 907 passed, 44 skipped, 1 test failed; 209 suites passed, 5 skipped, 2 failed. Failures: the deliberate disposable-DB guard refused missing local TEST_DATABASE_URL, and a Git-SHA evidence test cannot run in the metadata-free scratch copy. Neither indicates a reproduced product assertion failure. Preserve both gates; hosted and true disposable PostgreSQL tests still required. Do not pretend a mocked run is database acceptance.
- Scanner #1160 excluded by explicit owner decision at 14:50; fail-closed private-file paths must remain intact; no scanner-dependent new file release or weakened authorization. Existing legacy shared-email READY/PENDING residual risk remains separate.

## Following batches (scope accepted, not complete)

- CR014–021: compact Teams directory, persistent unified workspace, programme/competition views, Kader & Staff, simplified communication/documents, central settings, tenant-controlled capabilities, effective website/Infoboard/internal visibility.
- CR022–030: sports-aware profiles, one-page create, organisation units, computed target groups, person/staff/guardian relationships, profile defaults, safe visibility, registration/waitlist/roster, seasonal rollover. New team publication defaults off; existing visibility unchanged. No implicit grant.
- CR031–035: membership/fees linkage, multisport profile, self-service setup, analytics, preserve Kaderplanung (draft isolation, primary/secondary roster and explicit publish).
- CR036–044: tenant-managed flexible membership categories, team/org defaults, colour-coded person tags, authoritative financial tariff association, family and multi-membership rules, effective dates, tenant onboarding, legacy reconciliation, editable tenant colours with accessible contrast. Categories are not permissions, roles, or team labels. Passive/supporting/honorary and custom sport types work independently of roster. Archive used categories; never silently delete historic obligations. One obligation per eligible membership/product/period, not per team. No invoice issuance, banking or messages in this run.

G–E tournament-only and D no standings are Michael's FC Allschwil policy examples, not global defaults. Configured visibility and provider availability must both be respected. Tenant sport-neutral defaults, opt-in sport-specific vectors (including green soccer pitch for football and meeting-room vector). Keep semantic status colours separate from tenant-chosen taxonomy colours.

## Acceptance

Independent UI, UX, workflow, performance and overall 9.5/10 remain goals, not scores achieved. Test desktop/mobile, keyboard/focus, real data paths, tenant/season isolation, integrity and permission boundaries, then exact-head full CI. New changes stay in draft. The consolidated STAGE release remains distinct from the new feature head.

## Batch B · Teams directory / creation privacy

- CR014: desktop rows reflow into a single compact identity/context/status/channel line; grouped categories replace duplicated category labels when no gender context. Search, filters, titles, actual roster counts, canonical cockpit links and publication/provider indicators retained. Mobile wraps deliberately.
- CR020/021/023 foundation: new registrations default both website and Infoboard off in the wizard and route. Only explicit boolean true opts in. New legacy Team identity and first season default private; canonical new identity mirrors the requested seasonal visibility. Existing visibility, team-season organisation relations, rollover and existing roster assignment remain unchanged. Remaining capability/profile and central setting work is not implemented here.
- Local focused regression 117 passed / 5 skipped (including actual Chromium directory across 320–5120 CSS px, desktop row height ≤66px, vertical alignment ≤2px, no horizontal overflow); additional legacy creation 10/10; strict affected-domain TypeScript passed. Final browser rerun with real SCE white theme and Copper Flow CSS: 1/1. Actual inspected synthetic desktop and 320px screenshots; authenticated STAGE quality/performance scores remain open.

## Batch C · Flexible tenant membership taxonomy (CR036/038/040/044, partial)

- Tenant administrators can manage their own membership type names and colours under Organisation → Mitgliedschaftstypen. Add, rename, recolour, archive and restore. Four stable compatibility classes support existing membership and fee logic; no sport, gender, price or age restriction is inferred from a category name. Used categories are archived rather than destructively deleted; the database prevents cross-tenant or mismatched legacy-class links.
- Existing person membership records are preserved by a nullable additive migration. An explicit individual assignment is supported on the existing membership tab; a matching legacy record can be classified, while switching an already assigned category requires ending the existing period and creating a new one. All current memberships appear together with their selected colours, separate from lifecycle status. Directory and detail headers display the category when assigned. The four legacy options remain available and previously imported labels remain intact until explicitly classified. No auto-classification, access grants, invoices or routing effects.
- Tenant category colour selection uses validated sRGB hex and the higher contrast of black/white text; distinct semantic state colours remain unchanged. Category configuration requires fresh tenant administration rights; assignment requires fresh people.manage, no impersonation, correct person and active same-tenant category; mutations and audit are transactional. No private hosted data or passwords were used.
- Local: 91 focused unit/integration/component tests passed; strict affected-domain TypeScript passed; Prisma schema validation/generation passed on an isolated local client; canonical additive SQL ran once on disposable PGlite with legacy preservation, foreign and wrong-class rejection, duplicate-name/colour validation and archived-reference preservation. Earlier actual Chromium catalogue check passed at 320/390/768/1440/3440 CSS px on synthetic data. System Chromium wrapper retry failed because its binary was missing; bundled Chromium rerun passed 1/1 on the final files. No lint errors, four existing warnings in touched legacy directory/queries. New tests added to existing hosted governance coverage without weakening full build or other gates.
- Still open: org-unit/team defaults and conflict resolution, tenant-selected role/function/category label palettes beyond membership types, onboarding presets, fee-product links and effective date/tariff provenance with family/multiple subscription reconciliation, legacy classification preview, authenticated STAGE/device/role acceptance and independent UI/UX/performance ratings. No migration applied to hosted STAGE or PROD.

## Batch D · Hosted retry-test stability

At 17:51 CET, the first interactive SHA d17341db was 6/7 green; the full-build workflow had stopped before typecheck/Next at the existing target-to-initiative retry test. The failure was a click occurring before the error retry button's async React transition had re-enabled it (expected three GETs, observed two). Wait for the actual enabled action, retaining the stale-request abort, exact third GET and no-write assertions. Local reruns 5 × 2/2 and full club-development component domain 153/153 (31 suites). Predecessor f6bc237e subsequently passed all seven hosted workflows including the unchanged full strict build; newer exact heads need their own full CI. No product changes or test weakening in batch D.

## Batch F · Seasonal league standings option (CR019–021 partial)

In Team verwalten → Team-Einstellungen → Sportangebot, a team manager can allow or suppress the current season's Rangliste. The labelled switch saves through the existing seasonal settings action. The cockpit navigation, overview and bookmarked Rangliste route honour the setting. Public list and detail feeds also honour it, and only an eligible current-season provider mapping can yield standings. A provider outage still uses the existing unavailable state. The website's team/season visibility gates continue to apply.

The additive TeamSeason field defaults to enabled for compatibility with existing and newly created seasons. A club can turn it off for a particular team and season without a globally inferred age-group rule. The write uses the existing fresh teams.manage gate, requires an active tenant context, rejects impersonation for the new field and checks the team and season in both lookup and update. The selected setting has no effect on competition data, fixtures, roster assignments, rights, fees or publication flags. No migration ran against a hosted database.

Local evidence from the prior branch checkpoint a2eb0856: 788 passed and 10 skipped in the Teams and public-feed regression, plus 30/30 in the explicit save and direct-route test run. Prisma validation, affected production TypeScript, route governance and one disposable PostgreSQL-compatible migration rehearsal passed. Chromium exercised the actual settings and overview components using a synthetic response, with 320–5120px layouts, keyboard focus, no overflow, read-only state and a single save request. The bundler needed fixture shims for unused match and database imports. Three inspected screenshots show the switch at 390, 1440 and 3440px. Disabling all listed seasons skips the additional standings mapping lookup, and disabled detail requests skip provider resolution. Authenticated STAGE, real phone and theme checks, baseline/p75 performance and independent scores are still pending. Tournament-only scheduling profiles, team/organisation membership defaults, and broader channel integration remain open.
