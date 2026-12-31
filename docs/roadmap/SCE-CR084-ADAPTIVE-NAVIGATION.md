# CR084 · Persistent, simplified adaptive navigation

**29 December 2026 · P1 · approved v2 · candidate implemented / QA HOLD · [GitHub issue #1211](https://github.com/Clipse078/sportclubevo-webapp/issues/1211) · Target design v2 approved by Michael on 29 December 2026.** New scope after the frozen 82-CR consolidation; explicitly tracked separately, not mistaken for a completed or deployed item. No PROD changes, hosting change, paid service or dependency.

## Problem and source review

Users report that navigating SCE is unintuitive because the menu disappears. The two supplied screenshots show the dashboard unobstructed and then a dominant three-column mega panel with a background scrim. They include private data and are not stored in the repo. The 29 December draft currently uses:

- `components/admin/layout/AppShellNavigation.tsx`: click-triggered domain overlay; path changes, outside pointer events, Escape and certain utility interactions dismiss it. This is an intentional interaction contract, not proof of a single runtime bug.
- `components/sce/navigation/SceDomainNavigationPanel.tsx`: nested secondary selections can change on mouse pointer entry. As users cross the left column to reach the right, the displayed destinations can change.
- `docs/roadmap/SCE-NAVBAR-UPGRADE-01.md`: previous design explicitly opposed permanent secondary desktop strips. CR084 proposes replacing that architectural decision after owner target approval, not quietly reverting it.

Screenshots and source support the investigation; actual occurrence frequency and task times remain unmeasured. Reproduce with club members and signed-in synthetic fixtures before scoring.

## Research findings

| Evidence | Application to SCE |
|---|---|
| [NN/g Menu Design Checklist, 2024](https://www.nngroup.com/articles/menu-design/) and [hidden-navigation experiment, 2016](https://www.nngroup.com/articles/hamburger-menus/) | Visible desktop app navigation and current-location cues improve discoverability; concealed links add interaction cost. Do not cover the workspace with the menu. These studies are not SCE-specific measurements. |
| [NN/g Hamburger menu recognizability, 2025](https://www.nngroup.com/articles/hamburger-menu-icon-recognizability/) | Recognition has improved, but hiding primary navigation still has disadvantages; mobile only as necessary. |
| [NN/g timing of hidden content](https://www.nngroup.com/articles/timing-exposing-content/) | Hover-triggered multi-column menus risk accidental changes when moving diagonally. Merely tuning timers retains the underlying complexity. |
| [Carbon UI shell left panel, updated 2 Oct 2026](https://www.carbondesignsystem.com/building-blocks/core/components/ui-shell-left-panel/guidelines) | Frequent cross-module switching and numerous secondary links warrant a persistent left pane. Expand submenus on explicit click and push items down; deeper content belongs in pages/tabs. |
| [Fluent 2 Nav](https://fluent2.microsoft.design/components/web/react/core/nav/usage) | Keep primary destinations available, labels familiar, active ancestor identifiable, and collapse explicit. Approximately 260px is a reasonable starting width. |
| [Jira navigation](https://www.atlassian.com/software/jira/guides/navigation/overview) and [old vs new](https://support.atlassian.com/navigation/docs/old-vs-new-navigation-in-jira/) | Comparable complex work applications use persistent sidebar access; Jira replaced top menus with sidebar work contexts. Use the principle, not a copy of the visual design. |
| [Material 3 adaptive rail](https://m3.material.io/components/navigation-rail/specs) and [Apple HIG tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) | Adapt navigation to viewport and platform; retain labeled frequent destinations and stable tab positions. |
| [WAI consistent navigation](https://www.w3.org/WAI/WCAG22/Understanding/consistent-navigation), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [hover/focus](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html), [disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) | Maintain stable ordering, visible active/focused states, predictable explicit disclosure, safe sticky controls and touch interaction. Use semantic links and buttons (not an ARIA application menubar). WCAG 2.2 AA is the minimum, SCE aims for larger 44px targets. |

## Options and recommendation

| Pattern | Suitability | Trade-off |
|---|---|---|
| Current mega panel with longer delay/click-only | Low; short-term mitigation only | Low effort but still obstructs page and requires reopening every time. |
| Existing top-level domains + permanent contextual sidebar | Medium; transitional approach | Preserves familiarity but splits global/local navigation and consumes two persistent surfaces. |
| **One persistent adaptive left sidebar + utility header** | **Recommended** | Stable spatial locations; one navigation surface; costs about 250–260px desktop space. Explicit collapse and adaptive views protect dense data screens. |
| Full-screen app launcher / search-only | Low as primary route | Useful secondary accelerator, not substitute for discoverable navigation. |

Do not redesign the whole dashboard or all modules. Keep existing brand, semantic Copper Flow icons, text labels, canonical registry, route aliases, role gates and content components.

## Proposed targets v2 · original SCE mockups, synthetic records (not live screenshots)

Fixed-light-palette image files, authored with the existing FC Allschwil brand mark and SCE Copper White palette. They avoid theme inheritance and are directly reviewable independently of the chat preview. The example member/task/team records, counts and notification badge are illustrative. The team workspace is a navigation example, not a request to redesign the team module.

| State | Target |
|---|---|
| Desktop 1600 × 1000 — default, five quiet collapsed groups | [Dashboard](../design/targets/CR084/navigation-desktop-v2.webp) |
| Desktop 1600 × 1000 — expanded Verein and highlighted leaf, local tabs | [Context](../design/targets/CR084/navigation-desktop-context-v2.webp) |
| Desktop 1600 × 1000 — explicitly collapsed rail, wider content, labeled reopen button | [Collapsed](../design/targets/CR084/navigation-desktop-collapsed-v2.webp) |
| Tablet 1024 × 768 — compact rail, explicitly expandable | [Tablet](../design/targets/CR084/navigation-tablet-v2.webp) |
| Mobile 390 × 844 — persistent labeled primary tabs | [Dashboard](../design/targets/CR084/navigation-mobile-v2.webp) |
| Mobile 390 × 844 — Mehr, initially collapsed authorized groups | [Mehr](../design/targets/CR084/navigation-mobile-more-v2.webp) |
| Mobile 390 × 900 — expanded group inline, never overlaying the navigation | [Expanded group](../design/targets/CR084/navigation-mobile-expanded-v2.webp) |

v2 supersedes the three v1 concepts as the approved design direction; v1 files are preserved for change history. All mockups were individually inspected for visible contrast, clipping and alignment. This is **not** a real browser, accessibility, permission or live data QA result. Visual target direction is approved; implementation and real-user acceptance remain pending.

### Behaviour

- Wide screen: expanded ~250–260 CSS px pane, fixed/sticky within the app shell with independent vertical scrolling when necessary, never overlays main content. Brand and utility header (search, notification, account, tenant/season context) remain; remove duplicate mega navigation. Dashboard and Meine Aufgaben visible as direct links. Keep Verein, Planung, Veröffentlichen, Kommunikation, Administration as groups, plus all currently permitted child routes. Default to quiet collapsed domain groups on the dashboard unless a deliberate same-account preference applies; reveal active ancestry on a module route. General Aufgaben and Meine Aufgaben are distinct destinations.
- Click/Enter/Space disclose group without navigating; visible chevrons and active leaf/ancestor indicator, active branch automatically revealed on deep link, no transient hover changes, no close after route, pointer move, content click or scroll. If pane explicitly collapsed, maintain an always-accessible labeled toggle, accessible names and clear active-route context; no auto expansion on hover. Prefer inline disclosure with at most two navigational levels; where the current registry has a third level, flatten useful leaf labels or use accessible in-page module tabs without losing paths. One source of route truth.
- Tablet (starting breakpoint hypothesis 768–1199 CSS px): compact rail with explicit labeled expansion, choose nonmodal vs modal based on space; preserve focus. Desktop expands by default at >=1200 but respect explicit preference. Validate real components at breakpoints, not arbitrary fixed pixels.
- Mobile (<768 starting hypothesis): four stable labeled items Übersicht, Planung, Aufgaben, Mehr where authorized; if a role lacks a destination, use a deliberate role-specific fixed mapping, not shifting order during a session. Mehr is a full-screen navigation page or explicitly controlled drawer with complete permitted destinations and clear back/close semantics. No hover. Native app mirrors concepts only after checking native role/route mapping and safe areas. Account and tenant switches clear sensitive/cross-account preferences; never persist raw role/grant/route payloads in browser storage. No new grants.
- Preserve route-specific filters, back/forward, deep links, active state, dashboard shortcuts/search/notifications, sign-out, tenant and season switch; don't change page-specific tabs or public website marketing header. Don't change navigation on PROD or alter roles. Use existing design-system tokens and canonical filtered server menu model.

## Implementation plan

1. Baseline: inventory registry/tree for board/admin, coach, parent, multi-role and revoked user. Reproduce current navigation, collect route count and task-time baseline using existing local/CI and synthetic test accounts. Michael approved the v2 desktop/tablet/mobile targets; validate tasks and baseline with a small club-user sample.
2. Build one reusable adaptive app shell, reusing canonical route registry and existing permission-filtered projection. Implement disclosure/active-route state, user-controlled collapse, responsive layout, account/session reset, focus and keyboard. No third-party component library or new infrastructure.
3. Integrate only authenticated web shell in existing draft, retire redundant desktop mega trigger after parity; preserve native nav until separately validated. Keep code migration isolated/reversible. Add authorization and browser regressions before merge.
4. Test exact candidate as below. No STAGE until integrated gates and owner approval; no PROD. Avoid one deployment per iteration.

## Acceptance matrix — target, not achieved results

| Area | Pass criteria |
|---|---|
| Usability | Zero unintended disappearance/hover replacement, stable expanded context after route change or content clicks, immediately find Dashboard/Meine Aufgaben. At least 95% successful completion and at least 25% median task-time improvement against measured baseline (proposed targets; revise only with owner approval). Key destinations within 1–2 deliberate interactions from default/context. Test real users with five representative tasks: assigned task, team, member, calendar/week, material/finance (role permitting). Report sample sizes and before/after median/error counts; no invented measurements. |
| Accessibility | WCAG 2.2 AA: contrast, 320 CSS px reflow, 200% zoom, focus visible/not obscured, stable DOM tab order, semantic named nav, aria-current, aria-expanded, Enter/Space, touch, screen reader, focus return on modal close; 44px action targets SCE goal. |
| Responsive | Desktop 1440/1920, laptop 1024/1280, tablet 768, phone 320/390, portrait/landscape, long German/French labels, both current themes, dense finance/team tables, focus and safe areas. No horizontal shell overflow, content scrim on desktop, clipped controls or surprise layout shifts. |
| Security | Every allowed canonical destination reachable and forbidden link absent; independent route/API checks; same-tenant/team-season scoped coach and parent restrictions, mixed-role union, inactive/revoked data, cross-tenant and account switch, no UI/cache leak. |
| Performance | Existing route/runtime/bundle budgets must pass. No new polling, full data fetch, heavy dependency, permissions or external request. Compare before/after build, interaction, CLS and route navigation. |
| Release | Signed-in actual Chromium desktop/mobile and native parity review, documented real-user checks and owner quality 9.5/10 acceptance. Original 82 CRs remain independently gated; CR084 is a new follow-up unless deliberately added to the frozen candidate. PROD untouched. |


## Implementation checkpoint — 29 December 2026

Included in the existing consolidated draft PR #1210 along with the original 82, without changing the frozen baseline counts. The club shell now uses a persistent 252px desktop sidebar, compact 72px tablet rail, visible explicit collapse/expand, and mobile primary tabs with inline Mehr. Domain and nested group disclosure is click/keyboard controlled, active ancestors reveal on deep links, no hover-triggered display changes. Dashboard and personal tasks remain distinct from management tasks. Existing canonical route projection, security notices, season and tenant context, utility controls and native/platform navigation remain; no new authorisation, runtime service or storage of role data. Existing query parameters and fragments now survive season insertion. The consolidated branch retains its original verification checkpoint; the isolated candidate preserves the approved design assets and current STAGE global-search authority.

The implementation is not yet accepted: fixture tests verify projected routes, mounted interaction and geometry contracts, not all actual authenticated pages or real user task times. Chromium is unavailable on this local host, so the existing standard public draft CI now includes an actual no-skip viewport test. Real signed-in role/tenant/accessible reflow, dark theme, representative performance and native parity review remain mandatory. No STAGE/PROD promotion or 9.5 score asserted.


## Isolated STAGE candidate — 31 December 2026

- Ported only adaptive navigation and its target designs onto verified STAGE `2d61d65d`; retained the existing CR081 search, authentication boundary, permission mapping and native/platform navigation. The original 82-CR ledger remains separate.
- Local test run: 30 of 36 tests passed (11 adaptive route projection, 4 mounted interactions, 12 current global search, 3 existing club order). One existing local club-development navigation assertion expects five old tabs although the base implementation exposes only the consolidated tree and meetings. Five auth-layout cases could not run locally because Prisma client generation is unavailable. The old assertion is retained in CI; do not interpret this as green.
- Zero-warning scoped ESLint and whitespace checks passed. Remote CI uses the existing public runner, full build/typecheck, a no-skip Chromium fixture and exact signed-in PostgreSQL fixture covering admin desktop/tablet/phone and restricted-reader navigation; all data remains disposable on loopback. Actual CI and screenshot review pending.
- No STAGE release, independent score, native-device parity or real-user improvement claimed. Keep all required security, accessibility, performance, integrated lint and acceptance gates.

### Exact CI checkpoint (31 December 01:04 CET)

Candidate d000bfdd passed integrated build and typecheck. Authenticated Chromium reached desktop geometry but failed strict-mode selection because the existing page contains two main landmarks; artifact 18289316192. The retry scopes the assertion and actual outside-navigation click to the existing unique authenticated content region/workspace element, without removing any interaction or visibility assertion. Nested landmarks remain an accessibility review item. Repository-wide ESLint reported 247 errors and 893 warnings (1140 findings); the full lint step remains mandatory and fails the job, but the independent no-skip focused/browser cases now execute after a lint failure to reveal all blockers in one run. No release or quality waiver.


### 31 December 02:40 CET — consolidated tree and legacy bookmark reconciliation

The product owner’s superseding single-page strategy → goals → tasks design is implemented in the existing hub. The older six-local-tab assertion conflicted with the already deployed single-tree contract and two other consolidated-workspace tests. Retain one strategy/goal destination and a permission-filtered meetings shortcut; add exact destination, org scope and denied-view assertions instead of restoring dead links. The hub now resolves a named legacy initiative through the existing tenant- and visibility-scoped initiative reader, so an accessible detail bookmark is not silently discarded; denied and missing records have the same fallback. Preserve only validated organisation and explicit goal/strategy focus, never untrusted return destinations. No new grant or data mutation. Existing legacy list aliases and detail routes remain.

50/50 local tests passed across 8 suites (auth-layout, responsive navigation/component controls, L2 order, canonical legacy entry, prior consolidated workspace, existing search). Existing actual Chromium assertion retained; CI adds five exact legacy-entry cases and requires all 42 exact candidate cases or fails. Full repository lint, real authenticated browser on the new revision, accessibility and independent 9.5 measurements still HOLD.

### Prepared integration (31 December, 09:32 CET)

Reconciled with unpublished first-six candidate `c5eea3df99eea75d5cec33a1573b0fc4b78563b4` (STAGE base `d53c43cb529ee6c10426ac5ce58eef8dd46eafce`). This incorporates the independently observed CR049 follow-up and the guarded route-scoped Finance client catalogue. All ten approved navigation target image blobs remain exact; canonical German common catalogue regenerated for the seven added AppShell labels, with no Finance message changes. Existing toggle-only policy and single-tree workspace guidance retained. Updated the preserved strict gate to expect 43 cases including the additional intent-loaded search regression. The actual signed-in browser test now also checks Ctrl+K from the collapsed desktop rail, lazy search focus, Escape focus return, and opening search from the mobile More surface at 320/390px without overlay resurgence. No test, runner or release started for this unpublished candidate; full strict lint, actual exact browser, native parity, measured comparative performance and independent 9.5 acceptance remain mandatory.

### 31 December, 12:53 CET — integrated More keyboard correction

Reconcile all 34 intended changed paths and ten approved target image blobs against exact first-six draft head 751a79a7967cc0df0079a81f6baa410956f2b68c, on STAGE 7b1acf07d5eaeb0b849d8463e9463573f429f96b. Preserve the independently integrated mobile compatibility gate; existing navigation strict gate requires 44 cases now, not 43. Correct More keyboard dismissal when focus has moved into the always-visible mobile navigation tabs or header. Preserve focus return, foreground modal Escape ownership, existing region Escape and no overlay resurgence. Synthetic component and real Chromium fixture assertions authored; not executed because local executor was offline. No publication, independent 9.5 acceptance, waived gate or deployment.

### 31 December 2026 — navigation release recovery, HOLD

Parent e0a80ebb. Run 53002270722 rejected memoization over a derived day. Derive the filtered calendar, selected day and resource groups from the week, URL state and current date together. Run 53002270696 exposed obsolete checkbox locators and an ambiguous count in the email history filter. Keep keyboard, recipient and address filtering assertions, expose the short filter name separately from the linked count, and use the supported native switch props. Exercise expanded and collapsed layouts at 1280/1440/1920, retain 768/1024 and 320, add 360/430 alongside 390, and wait for the personal inbox on the task route.

Access review: these edits do not change session, tenant selection, permission checks, data access, membership, grants or recipient eligibility. The overflow props remain compatible. Synthetic admin and restricted reader runtime checks, broader role and tenant verification, native impact review, comparative performance, strict lint and independent design acceptance remain open. No database, billing, hosted access or deployment change.

### 31 December — task route editor lifecycle recovery, HOLD

The 390px route transition in job 164114484910 reached /dashboard/aufgaben?bereich=meine but crashed before the inbox was visible. Both keyboard listeners previously re-read editor.view.dom during teardown. Capture the attached element, detach on unmount, and subscribe again on mount. Use the existing deferred editor option for both inline task forms. Keep the visible inbox assertion and fail on browser exceptions. Local synthetic lifecycle checks passed for capture and bubble, including view replacement. Exact integrated browser, accessibility, full lint, performance and independent acceptance remain open.

The preceding fixture cleanup retains calls and assertions, including negative deployment cases. No changes to access rules, memberships, data boundaries, tenant or role decisions, routes, native clients, paid capacity, database or deployment. Reverify the restricted reader and admin against the integrated revision.

### 31 December — integrated lint cleanup and editor checks, HOLD

The signed-in task inbox and navigation browser job passed at f0b5b2d2. Subsequent integrated head 09846dfa passed the build, TypeScript and signed-in navigation but failed strict lint. Reconciled with the separate hook corrections on that head. No lint threshold, rule, workflow or coverage downgrade. The isolated local file set now has zero lint errors and warnings. The new projection helper passed the focused test for omission and input immutability. Full-repository and integrated checks are pending.

Scope includes unused private helper and test binding removal, explicit public compatibility signatures, SVG ref forwarding, unoptimized same-source media, document downloads using the existing authenticated endpoints, and shared data projection. Existing attachment, public event, finance, personnel and storage-key exclusions must remain in effect. No permission, role, database, tenancy, billing or release change is intended. Recheck restricted user, direct delivery denial, desktop and mobile presentation, sign-out, document actions, performance and independent acceptance on the exact integrated version.


### 31 December — exact visual evidence and discoverable collapsed navigation

Exact signed-in browser job 164149645987 produced nine synthetic responsive screenshots and timings. The desktop context capture had only the shell and loading placeholder; the earlier 84ms URL/shell timing is **not** useful-content navigation. The collapsed rail also lacked the approved target's visible labeled reopen action. Add a header action with the same rail state, keyboard/focus restoration to the existing collapse control, and hide it on phones. Align More heading, group boundary and bottom-label legibility with the target. Actual QA seeds explicitly synthetic team rows, requires visible loaded Teams content before timing/review, captures mobile Dashboard before More, and tests labeled tablet reopening and focus. Keep all previous assertions, no changed permission or route, no final independent acceptance claim.


### 31 December, 21:30 CET — exact functional train green; comparative acceptance remains HOLD

Exact `c5edb0592d73ce63ca980096e836fef6652c65ac`, PR #1237, existing CI run 53031709955: all 13 applicable incremental jobs passed, including whole-repository `eslint . --ignore-pattern baseline-backups/** --max-warnings=0`, build/typecheck, 98/98 focused navigation, 198+11 focused team/season, 92 registration and seven physical rollover tests. Route, migration, performance-safeguard, design, pilot-role and import governance also passed. Counts may overlap. Actual signed-in isolated Chromium captured 9 reviewed navigation screenshots against the v2 design direction (artifact 18356224758): persistent rails and context, visible collapsed reopening, tablet reflow, mobile shortcuts and More, personal task inbox and restricted reader. The fixture club/data/available modules differ from the target example; exact owner visual/UX and real FCA theme acceptance remain open.

All 16 × 30 warm feedback samples reached a 10/10 **lab subscore**: 390/320 More open p75 54.91/55.30 ms, global search open 62.15/57.76 ms (4x CPU, 150ms Fast4G); desktop shared interaction p75 below 38ms. One-shot 1440 useful Teams 856.33ms, mobile 390 useful task inbox 1624.22ms. The latter still needs repeat useful-content evidence. Combined CR066 authenticated job 164209473321 passed: six × 30 order-page next/previous sets p75 300.64–666.58ms (1000ms budget); 5 cold documents per 1440/390/3440 had LCP p75 300/2300/332ms, CLS 0, TTFB p75 202.6/251/234.4ms; capture/receipt 820.96/816.26ms. This is not overall independent 9.5/10 or hosted signed-in acceptance.

Add one exact paired navigation measurement protocol **inside the existing authenticated QA job**, without replacing any tests or creating another runner/service. Same synthetic fixture is reset with explicit local-only guards before each revision, same exact source script copied to the immutable PR base checkout, separately verified SHA; 5 independently fresh browser contexts per width, plus first and five repeat document visits each in uncached and genuine warm-cache profiles, and 30 common search and mobile More opening/closing observations. 1440/3440 desktop, 390/320 mobile under the same throttling, report raw, median/p75/worst, LCP/CLS/TTFB/transfer and focus. Record single observations separately; strict critical budgets and unresolved comparative >10% signals hold release. New harness has scoped lint/TS syntax and comparator synthetic self-test only, not actual runtime evidence yet. Real club-user five-task baseline/after comparison, native device and independent 9.5 acceptance remain unverified. No STAGE release, new exception, paid runner, PROD or hosted database mutation.


### 31 December, 21:38 CET — personal inbox critical path, verification pending

The exact prior signed-in candidate measured 1624.22ms from the 390px task shortcut to the visible inbox (single observation; not a repeat p75). Start the already-authorized inbox read and optional quick-create account/person reads concurrently; omit composer-only reads when the task create control is not available. Retain the same account-label resolution, tenant-scoped person-ID query, source permissions, full count and 50-item limit. The existing collapsible quick-create card now mounts rich editor/picker content on first explicit open, preserving the draft on collapse, focus on reopen and existing cancel/reset behavior. No form control, default, permission, migration or visual target changes. The 14 local tests (3 suites) passed, including the two identity boundaries and editor lifecycle; scoped strict lint passed. Extend the existing focused CI job with all 14 cases, without replacing the 98 navigation cases. In the existing signed-in browser job, retain every previous assertion, capture five additional actual shortcut-to-loaded-inbox visits at each 390/320px throttled viewport, separately report all samples and p75/worst and enforce the pre-existing 1000ms useful-content repeat budget. Actual candidate runtime evidence and independent 9.5/10 remain pending. No extra service, runner, hosted database or deployment.

Exact 73a3ec8 follow-up auth job 164215612133 reproduced slower warm feedback under the same stated constrained profile: search open p75 108.46ms (390) and 100.89ms (320), More open 98.23/85.73ms, 390 task content first visit 2068.73ms. Earlier faster samples are not sufficient proof of stability. Preserve both results. Memoize persistent glyphs and tenant rail, avoid redundant empty-search React state writes, give explicit-size mobile overlay strict layout/style/paint/size containment, and defer the shared rich editor module while keeping the serialized input (including any existing value) outside its loading boundary. Reverify actual browser geometry, focus, keyboard, existing search clearing/abort, draft lifecycle and all previous suites. The existing job now reports navigation and meeting-search independently and runs paired evidence if the exact build is green even after a preceding gate failure; no failure is suppressed and no assertion or performance threshold is removed. Local 41 non-browser tests passed, scoped lint zero; local Chromium wrapper lacks its binary so actual browser confirmation is still required from CI. No score or release is claimed.
