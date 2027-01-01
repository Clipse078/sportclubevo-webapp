<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## SCE control standard — toggles only (product-owner decision, 31 December 2026)

- **No user-facing checkboxes.** Use the canonical `SwitchToggle` / `SwitchThumb` from `components/ui/SwitchToggle.tsx` for every independent Boolean choice, including selected/unselected list rows, membership and team selections, visibility, settings and explicit review/consent confirmations. When native form submission or constraint validation is required, use `NativeSwitch` with visible switch styling and `role="switch"`. A native implementation detail is not permission to render a checkbox.
- Do not introduce or expand raw checkboxes, `SceCheckbox`, checkbox-shaped controls or user-facing `role="checkbox"`. Existing checkbox-based surfaces are migration debt: replace them with canonical toggles when touching the journey; preserve the underlying selection, disabled, required, bulk, privacy and confirmation semantics. No automatic permission, consent, approval, publication or data change.
- Every toggle needs a visible meaningful label, accessible switch name, correct checked state, clear disabled state and keyboard/touch activation. For consequential actions the toggle is an explicit, initially-off review confirmation; a separate action commits the selected change. Do not weaken tests or use forced clicks; update selectors only when the actual control changes and verify checked state, keyboard, focus, mobile/desktop and tenant/permission isolation.
- This supersedes previous checkbox exceptions for bulk selection/consent. Existing governance baseline exceptions are historical migration debt, not permission for new work. Reference: [SCE webapp style guide](docs/design/SCE-WEBAPP-STYLE-GUIDE.md).

## Club Development contextual create (SCE)

- Contextual create/link on **Ziel** and **Strategie** parent surfaces must use **inline collapsible cards** (`SceClubDevelopmentContextualCreateCollapsibleShell`), not `Dialog` / `SceClubDevelopmentComposerShell` overlays.
- Enforced via `SCE-DS-GOV-CONTEXTUAL-CREATE-001` and `lib/club-development/sce-contextual-create-governance.ts`.
- List-workspace modal composers (`CreateTargetComposerDialog`, `/initiativen/new`) are unchanged until a separate migration.

## Vereinsentwicklung workspace IA (PKG-05)

- Main nav: one **Vereinsentwicklung** hub (`/vereinsleitung/club-entwicklung`) plus the direct **Sitzungen** shortcut (`/vereinsleitung/meetings`); local permission-filtered navigation: **Strategie & Ziele**, **Übersicht**, **Prioritäten**, **Aufgaben**, **Umsetzungsphasen**, **Sitzungen**. Canonical local tree navigation: `lib/club-development/development-tree-navigation.ts`. **Prozesse & Richtlinien** stays reachable at `/vereinsleitung/prozesse` but is not in the menu.
- Legacy list routes (`/strategie`, `/targets`, `/vorhaben`, backlog, `/sprints`, `/initiativen`) redirect into consolidated workspaces; detail URLs unchanged.
- Local view switches use `ansicht` query params and dirty-state discard via `VereinsentwicklungWorkspaceViewNav`.

## Vereinsentwicklung visual standard (ClubDevelopmentOverview)

- **Reference route:** `/vereinsleitung/club-entwicklung` (`ClubDevelopmentOverview`). Reuse `SceClubDevelopmentSectionShell`, `SceClubDevelopmentEmptyState`, and `sce-club-development-surface-styles.ts` — do not add a parallel card system.
- **Vorhaben & Umsetzung:** one page subtitle (`CD_VORHABEN_UMSETZUNG_WORKSPACE_COPY.pageSubtitle`); no duplicate intros or shortcut cards inside local views; **Vorhaben** = full-width expandable cards; **Aufgaben** = cross-Vorhaben task list; **Prioritäten** via `VorhabenPrioritaetenControl` on the Vorhaben view only.
- **Copy:** club language only on user-facing surfaces (Sitzungen, Vorhaben, Kennzahlen); no redundant **Verfügbar** badges on working destinations.
- **Governance:** `SCE-DS-GOV-CD-VISUAL-001` + `lib/club-development/sce-vereinsentwicklung-visual-governance.ts`.
- **Remaining adoption:** see `docs/design/SCE-VEREINSENTWICKLUNG-VISUAL-ADOPTION.md` (do not whole-app rewrite outside Vereinsentwicklung without an explicit package).

## Verein (Club) L2 navigation order

PO order for Club domain secondary nav (desktop panel + mobile explorer): **Vereinsentwicklung → Organisation → Personen & Teams → Mitgliedschaft → Vereinsbetrieb → Aufgaben → Finanzen → Sponsoring → Dokumente**. Canonical source: `CLUB_TARGET_L2_GROUPS` / `CLUB_VEREIN_L2_LABEL_ORDER` in `lib/nav/nav-ia-v2/target-ia-matrix.ts`. Vereinsentwicklung is a direct hub; its five workspace views live inside it, not as duplicate global child destinations; the direct Sitzungen shortcut remains. Preserve legacy bookmarks and permission gates.

## Person avatars in SCE

Pair each person identity in the webapp with `components/shared/PersonAvatar.tsx` and a visible name. Pass the authorized profile photo from the active tenant. Keep initials visible for missing or failed photos. Check search results, selected people, lists and detail views at mobile widths. See the person avatar section in `docs/roadmap/PAGE-QUALITY-ROADMAP.md`.

## SCE project continuity

Read [Tulip Digital Manifest](docs/TULIP-DIGITAL-MANIFEST.md) and the [SCE appendix](docs/roadmap/SCE-Manifest-v2.md) for every change. Use its impact matrix and release record. Repeat the rights and roles review against the final diff after every feature or module, including existing roles. Verify isolated STAGE separately. PROD requires explicit approval by Michael for the exact release. Preserve stricter workstream gates.

Read docs/roadmap/SCE-BACKLOG.md alongside the release and page quality roadmaps. Record incoming product requests, open decisions, verification environment and remaining follow-up there. Never include personal import records or credentials.

For SCE page changes, read docs/design/SCE-WEBAPP-STYLE-GUIDE.md. Apply the Finance reference as each route is reviewed and record signed-in checks separately from sample renders.

## UI review for every SCE page

Follow [the webapp style guide](docs/design/SCE-WEBAPP-STYLE-GUIDE.md) for every UI change. Review the actual workflow and alternatives, optimise, then render and rate again on phone, desktop and ultrawide. Require 9.5/10 separately for UI, UX, end-to-end workflow and overall quality. Check default and customer themes across states. Document remaining gaps and distinguish local fixtures from deployed checks.


## Independent performance release gate (Clubcorner and consent workstream)

Performance and responsiveness must independently achieve at least 9.5/10, alongside visual design, UX and overall quality. Record baseline and final measurements, tested revision, environment, dataset size, device/network conditions and remaining limitations. Never infer a verified score from code alone.

Score initial loading (20%), navigation and interactions (20%), API/backend (15%), database efficiency (15%), caching/data fetching (10%), scalability (10%), resource efficiency (5%) and device consistency (5%). Define scoring thresholds before testing; missing evidence means Unverified. Critical defects or material regressions block release regardless of average.

Applicable targets: LCP <= 2.5s, INP <= 200ms, CLS <= 0.1, TTFB <= 800ms, Lighthouse performance >= 95 under documented conditions, cached navigation <= 300ms and standard API p95 <= 300ms. Use field p75 for Core Web Vitals where sufficient data exists; distinguish lab measurements. Define separate budgets for imports and asynchronous jobs. Measure realistic synthetic datasets, query counts, pagination, tenant isolation and concurrent workloads.

Repeat baseline → measure → optimize → remeasure → rate. Record performance separately in the quality register and definition of done. Coordinate with the parallel performance upgrade; do not merge into STAGE or deploy to production without explicit release approval. Never commit real member data or credentials.


## International member import
Keep shared person, member and consent workflows provider- and country-neutral. CSV is the default. Surface optional import adapters only when the corresponding tenant integration is explicitly enabled, never inferred from country. Clubcorner/SFV-specific rules belong in that adapter.

## Performance for all future SCE work

Read [the SCE performance manifest](docs/roadmap/PERFORMANCE-MANIFEST.md) before changing a feature, workflow, shared component, module, API or job. Target **9.5/10 on every critical path**. A documented §8.5 exception may allow 9.0 or higher only where stricter requirements do not apply. Define budgets, compare baseline and candidate, check clicks, taps and scrolling with realistic data at the relevant device sizes, and record evidence and unresolved gaps. Keep incomplete scores provisional and preserve tenant and role checks.


## Required module access review

For every new or changed module, feature, route or permission, review navigation and authoritative page/API gates together, tenant/scope and active membership, view versus write/delete/send rights, and existing user/role gaps. Use `lib/roles/board-module-access-policy.ts` for the approved additive FCA board read supplement. Never grant administration or sensitive-domain access simply to reveal a destination; provide an appropriate read path where possible. Update `docs/roadmap/MODULE-ACCESS-REVIEW.md` and the explicit access-inventory test when a new destination or permission is introduced. Test authorized and unauthorized users, cross-tenant denial, inactive membership, and migration/reconciliation of existing roles. Do not automatically apply new grants to users or tenants. Record owner-authorized role reconciliation and preview evidence before release.

## Unified web + native delivery (CR077)

Follow [shared mobile delivery](docs/mobile/DELIVERY.md). For every new or changed web or native module, record explicit native applicability, canonical shared service/contract, compatibility, tenant and role scope, and platform-specific acceptance in `docs/mobile/changes/`. Run `node scripts/mobile-impact.cjs --staged` prior to committing a feature batch. The isolated `apps/mobile` package has its own dependency installation, client/contract and server verification gates; the existing exact-draft feature CI runs the client + simulated screen and scoped lint gate without credentials. Never infer device or backend authorization acceptance from these checks. Do not activate the proposed mobile API routes until independent canonical scope/policy and disposable-database checks pass. Keep the web strict build, all existing access checks and separate native export/device and owner release gates.

## Versioned visual design targets (SCE)

- For every UI/UX change request with a generated visual target, commit the relevant target image(s) to the scoped CR draft as versioned files under `docs/design/targets/CRnnn/` (for example `dashboard-desktop-v1.webp`, `mobile-v1.webp`, or meaningful scenario-specific filenames). Store additional views when they clarify an important interaction, alternate viewport, or state; do not require mock-ups for purely backend/security fixes without UI effects.
- Use illustrative or synthetic content and anonymised identities; never commit real member records, private case content, credentials, raw customer screenshots or identifiable customer avatars. Prefer compact, legible images; keep the original outside runtime assets. Do not use assets as substitutes for reusable components or production UI.
- Embed/link each proposed design in the authoritative CR specification and PR, record version, status (proposed/owner-approved/superseded), date, relevant viewport/state and scope. Preserve meaningful previous versions. The written requirements, permissions, brand tokens and actual responsive signed-in QA remain authoritative. A mock-up alone is not implementation, acceptance or release evidence.
- Audit all outstanding UI/UX CRs for missing visual targets during roadmap consolidation; reuse an adequate existing reference with an explicit link rather than duplicate it. Track missing references and generate only useful views. Keep all design-only work in reviewed drafts, not direct STAGE/PROD deployments.

## CR visual acceptance and pre-STAGE gate (mandatory)

Michael approved the [versioned target gallery](docs/design/targets/README.md) on 29 December 2026. For every outstanding or new SCE CR, use its linked target(s) as the visual implementation reference; retain the written functional, permission, tenant and accessibility criteria, shared SCE brand tokens and components. For CRs with no UI effect, explicitly record the technical-only reason and applicable regression evidence. A target is not proof that the feature is implemented.

- Before implementing or modifying a UI CR, identify its CR ID(s), versioned target link(s), affected routes and states. Adapt the target to actual permissions, data and responsive layout; never hard-code illustrative content. If the design and functional requirements conflict or a material design deviation is needed, record it and obtain product-owner approval before release. Create and link additional versioned targets for important missing states or viewports.
- Before a feature or combined candidate may be merged for deployment to STAGE, complete the [CR design and QA evidence record](docs/design/targets/QA-EVIDENCE-TEMPLATE.md) for each affected CR and route; verify the exact candidate revision on desktop (1280/1440/1920px or representative documented equivalent) and mobile (360/390/430px or equivalent), with real signed-in synthetic-role flows in a local or isolated preview. Include actual privacy-safe screenshots against targets, responsive layout and interaction checks, meaningful loading/empty/error/permission states, keyboard/focus/accessibility, tenant and authorization checks, and measured performance as applicable. Native applicability requires separate platform checks per CR077. Use actual test evidence; missing or unverified desktop/mobile QA, unresolved material deviations or other release blockers mean HOLD, not PASS.
- Each release candidate must provide an integrated regression/build result and per-CR QA evidence or a reasoned technical-only exemption. A documentation-only PR may state no runtime change, without fabricating UI test evidence. Do not deploy a feature to STAGE on the basis of a mock-up, a successful compile, screenshots alone or a draft PR. After deploying the verified candidate, repeat authenticated desktop/mobile smoke and access checks against the actual isolated STAGE revision/domain. Explicit PROD approval remains separate.


## Toggle-only user interface (product owner decision, 31 December 2026)

All user-facing binary controls, including selections of individual items, confirmation, enabled/disabled, visibility and multi-selection rows, must be rendered as switches/toggles. Do not introduce visually rendered checkboxes or expose `role="checkbox"` in user-facing SCE routes. Use the canonical `SwitchToggle`, `SwitchThumb` or `NativeSwitch` where native form submission is required. A native checkbox input may exist only as the implementation primitive of an accessible, visually rendered `role="switch"`, retaining keyboard interaction, labels, checked state and form semantics. Migrate touched legacy checkbox controls and their interaction tests; do not change permissions, default values or validation. Verify actual keyboard and desktop/mobile operation before STAGE. Any unavoidable exception requires explicit product-owner approval and documentation; none is assumed.
