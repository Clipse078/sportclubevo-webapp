# SCE — Versioned visual target index

Audit date: 29 December 2026. Scope: CR001–CR083, current STAGE documentation and 36 open PRs. The register lists 82 outstanding CRs and one live CR. These are **proposed design references, not implementation evidence or approved specifications**. Shared targets are intentional where multiple CRs govern one user journey. Refer to the change request and its acceptance criteria for behaviour, permissions, responsive states and exact values. All examples use fictional records, and must not be interpreted as real tenant data. No mock-up should require production screenshots containing member data.

## Target gallery

| Target | CR coverage | Visual reference |
|---|---|---|
| Vereinsentwicklung – Strategie, Ziele und Aufgaben | CR001, CR002, CR005, CR008, CR009, CR010 | [Open target](CR002/development-tree-v1.webp) |
| Vereinsentwicklung – Inline Ziel / Aufgabe detail | CR003, CR006, CR007, CR079 | [Open target](CR006/development-details-v1.webp) |
| Verantwortlich – Desktop und Smartphone | CR078 | [Open target](CR078/assignment-dialog-v1.webp) |
| Sitzungsmodus – Agenda, focus timer and results | CR001, CR011, CR012, CR013 | [Open target](CR013/meeting-focus-v1.webp) |
| Teams – Directory and organisation analytics | CR014, CR015, CR034 | Pending rendering / verification |
| Team-Cockpit – Unified sporting programme | CR015, CR016, CR019, CR034 | Pending rendering / verification |
| Kader & Staff – Roster planning and role separation | CR017, CR026, CR035 | Pending rendering / verification |
| Team-Cockpit – Communication, audience and documents | CR018, CR025 | Pending rendering / verification |
| Team erstellen – Season, organisation and publication defaults | CR020, CR021, CR023, CR024, CR027, CR028, CR031, CR037 | Pending rendering / verification |
| Verein konfigurieren – Sport profiles and defaults | CR001, CR019, CR022, CR027, CR032, CR033, CR065 | Pending rendering / verification |
| Warteliste & Saisonwechsel – enrolment and rollover | CR029, CR030, CR035 | Pending rendering / verification |
| Mitgliedschaft – Tenant category catalog | CR036, CR042, CR044 | Pending rendering / verification |
| Person profile – Effective memberships, roles and tariff preview | CR031, CR037, CR038, CR039, CR040, CR044 | Pending rendering / verification |
| Family contributions – Preview and legacy review | CR039, CR040, CR041, CR043 | Pending rendering / verification |
| Material – Image-led catalogue and article details | CR045, CR046, CR047, CR052, CR053 | Pending rendering / verification |
| Material – Team inventory, issue, return and reconciliation | CR046, CR048, CR049, CR050, CR051, CR053, CR055, CR056 | Pending rendering / verification |
| Optional mobile inventory – QR scan and stock count | CR052, CR054, CR055, CR056 | Pending rendering / verification |
| Trainer self-service – Catalogue and one-cart request | CR047, CR057, CR058, CR059 | Pending rendering / verification |
| Finance – Seasonal team budgets and economic commitments | CR058, CR059, CR061, CR065 | Pending rendering / verification |
| Material – Stock-first fulfilment and supplier order queue | CR059, CR060, CR061, CR062, CR063, CR066 | Pending rendering / verification |
| Finance – Supplier invoice and receipt matching | CR062, CR063, CR064, CR065, CR066 | Pending rendering / verification |
| Knowledge workspace – Dateien & Ordner | CR067, CR068, CR069, CR073, CR074 | Pending rendering / verification |
| Knowledge workspace – Documentation authoring and publishing | CR067, CR070, CR071, CR072, CR074 | Pending rendering / verification |
| Benachrichtigungen – Desktop bell and mobile inbox | CR080 | Pending rendering / verification |
| SCE Suche – Global command and authorised results | CR081 | Pending rendering / verification |
| Native Datenschutz – Pre-login and approved club notice | CR076 | Pending rendering / verification |

## Per-CR traceability

| CR | Scope | Reference |
|---|---|---|
| CR001 | Global Copper Flow semantic vectors; sport-specific variants when appropriate | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp); [Sitzungsmodus – Agenda, focus timer and results](CR013/meeting-focus-v1.webp); Verein konfigurieren – Sport profiles and defaults (pending) |
| CR002 | Unified Strategie → Ziel → Aufgabe workspace; fast creation | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp) |
| CR003 | Private documents on all three hierarchy levels | [Vereinsentwicklung – Inline Ziel / Aufgabe detail](CR006/development-details-v1.webp) |
| CR004 | Remove redundant approval and meeting-link UI | Already verified live; no new target needed |
| CR005 | Label and colour-code hierarchy levels | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp) |
| CR006 | Inline editable titles, description and key fields; no separate edit journey for routine changes | [Vereinsentwicklung – Inline Ziel / Aufgabe detail](CR006/development-details-v1.webp) |
| CR007 | Fix task loading and real task-ID navigation | [Vereinsentwicklung – Inline Ziel / Aufgabe detail](CR006/development-details-v1.webp) |
| CR008 | Live actual completion counts across three levels | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp) |
| CR009 | Compact single-line desktop rows, intentional mobile wrapping | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp) |
| CR010 | Direct status changes and semantic priority vectors | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp) |
| CR011 | Consistent Copper Flow meeting buttons, remove accidental blue primary | [Sitzungsmodus – Agenda, focus timer and results](CR013/meeting-focus-v1.webp) |
| CR012 | Attendance status colours and labels | [Sitzungsmodus – Agenda, focus timer and results](CR013/meeting-focus-v1.webp) |
| CR013 | Premium minimal meeting focus mode, timer and agenda/results flow | [Sitzungsmodus – Agenda, focus timer and results](CR013/meeting-focus-v1.webp) |
| CR014 | Compact Teams directory with identity, roster, status and channels | Teams – Directory and organisation analytics (pending) |
| CR015 | Persistent unified team cockpit, minimal header, reduce duplicate navigation/cards | Teams – Directory and organisation analytics (pending); Team-Cockpit – Unified sporting programme (pending) |
| CR016 | Unified programme, games, tournament, results and table views | Team-Cockpit – Unified sporting programme (pending) |
| CR017 | Compact Kader & Staff management, access kept separate | Kader & Staff – Roster planning and role separation (pending) |
| CR018 | Simplified team communication and documents | Team-Cockpit – Communication, audience and documents (pending) |
| CR019 | Sport programme capabilities per team/season | Team-Cockpit – Unified sporting programme (pending); Verein konfigurieren – Sport profiles and defaults (pending) |
| CR020 | Central Team-Einstellungen, effective options and private defaults | Team erstellen – Season, organisation and publication defaults (pending) |
| CR021 | Effective internal, website and Infoboard visibility | Team erstellen – Season, organisation and publication defaults (pending) |
| CR022 | Sport-aware profiles and configurable defaults | Verein konfigurieren – Sport profiles and defaults (pending) |
| CR023 | One-page team creation with canonical TeamSeason, safe publication settings | Team erstellen – Season, organisation and publication defaults (pending) |
| CR024 | Mandatory canonical TeamSeasonOrgUnit, primary and secondary ordered links | Team erstellen – Season, organisation and publication defaults (pending) |
| CR025 | Computed communication Zielgruppen tied to team/organisation | Team-Cockpit – Communication, audience and documents (pending) |
| CR026 | Person/player/staff/guardian relationships for the team context | Kader & Staff – Roster planning and role separation (pending) |
| CR027 | Reusable sport/organisation defaults, visible overrides | Team erstellen – Season, organisation and publication defaults (pending); Verein konfigurieren – Sport profiles and defaults (pending) |
| CR028 | Safe visibility and publication preview in creation/settings | Team erstellen – Season, organisation and publication defaults (pending) |
| CR029 | Registration, waiting list and roster journey | Warteliste & Saisonwechsel – enrolment and rollover (pending) |
| CR030 | Season rollover, source review and inactive team lifecycle | Warteliste & Saisonwechsel – enrolment and rollover (pending) |
| CR031 | Team/membership/fee connection, not a duplicate fee ledger | Team erstellen – Season, organisation and publication defaults (pending); Person profile – Effective memberships, roles and tariff preview (pending) |
| CR032 | Multisport tenant configuration and sport-neutral profiles | Verein konfigurieren – Sport profiles and defaults (pending) |
| CR033 | Tenant self-service sport/club onboarding | Verein konfigurieren – Sport profiles and defaults (pending) |
| CR034 | Team/organisation analytics using canonical scope | Teams – Directory and organisation analytics (pending); Team-Cockpit – Unified sporting programme (pending) |
| CR035 | Preserve Kaderplanung: drafts, primary/secondary roles, explicit publish | Kader & Staff – Roster planning and role separation (pending); Warteliste & Saisonwechsel – enrolment and rollover (pending) |
| CR036 | Tenant-managed membership types: add, rename, archive, restore; active, passive, honorary, supporting and custom | Mitgliedschaft – Tenant category catalog (pending) |
| CR037 | Default membership suggestion from org and exact team-season, explicit override | Team erstellen – Season, organisation and publication defaults (pending); Person profile – Effective memberships, roles and tariff preview (pending) |
| CR038 | Person list/detail colour-coded roles, memberships and effective dates | Person profile – Effective memberships, roles and tariff preview (pending) |
| CR039 | Durable tariff linkage and contribution previews | Person profile – Effective memberships, roles and tariff preview (pending); Family contributions – Preview and legacy review (pending) |
| CR040 | Independent effective-dated categories and multi-membership | Person profile – Effective memberships, roles and tariff preview (pending); Family contributions – Preview and legacy review (pending) |
| CR041 | Family/multiple membership deduplication and contribution policy | Family contributions – Preview and legacy review (pending) |
| CR042 | Tenant self-service membership setup | Mitgliedschaft – Tenant category catalog (pending) |
| CR043 | Legacy membership reconciliation and import review | Family contributions – Preview and legacy review (pending) |
| CR044 | Tenant-selectable accessible category colours | Mitgliedschaft – Tenant category catalog (pending); Person profile – Effective memberships, roles and tariff preview (pending) |
| CR045 | Article photo upload, thumbnail, replacement | Material – Image-led catalogue and article details (pending) |
| CR046 | Bidirectional inventory by article and team | Material – Image-led catalogue and article details (pending); Material – Team inventory, issue, return and reconciliation (pending) |
| CR047 | Compact image-led Material catalog and article distribution | Material – Image-led catalogue and article details (pending); Trainer self-service – Catalogue and one-cart request (pending) |
| CR048 | Team cockpit Material view, correct team-scoped authority | Material – Team inventory, issue, return and reconciliation (pending) |
| CR049 | Exact season allocation, handover, reconciliation and rollover | Material – Team inventory, issue, return and reconciliation (pending) |
| CR050 | Multi-item issue, quantity and responsible holder | Material – Team inventory, issue, return and reconciliation (pending) |
| CR051 | Return, partial handover, damage, repair, remaining quantities | Material – Team inventory, issue, return and reconciliation (pending) |
| CR052 | Tenant-selectable quantity/serialized/consumable inventory | Material – Image-led catalogue and article details (pending); Optional mobile inventory – QR scan and stock count (pending) |
| CR053 | Team kits and configurable minimum/target quantities | Material – Image-led catalogue and article details (pending); Material – Team inventory, issue, return and reconciliation (pending) |
| CR054 | Mobile QR/barcode and stock count | Optional mobile inventory – QR scan and stock count (pending) |
| CR055 | Stock reports, inventory and authorized export | Material – Team inventory, issue, return and reconciliation (pending); Optional mobile inventory – QR scan and stock count (pending) |
| CR056 | Material accessibility, rights, responsive and performance acceptance | Material – Team inventory, issue, return and reconciliation (pending); Optional mobile inventory – QR scan and stock count (pending) |
| CR057 | Trainer self-service catalog and one-cart material request | Trainer self-service – Catalogue and one-cart request (pending) |
| CR058 | Finance Teambudgets: canonical seasonal funding, trainer allocation/booked/committed/remaining | Trainer self-service – Catalogue and one-cart request (pending); Finance – Seasonal team budgets and economic commitments (pending) |
| CR059 | Reservations, commitments, price/tax variance and economic-obligation reconciliation | Trainer self-service – Catalogue and one-cart request (pending); Finance – Seasonal team budgets and economic commitments (pending); Material – Stock-first fulfilment and supplier order queue (pending) |
| CR060 | Material team order queue and stock-first shortage routing | Material – Stock-first fulfilment and supplier order queue (pending) |
| CR061 | Tenant-approved thresholds and exception policy | Finance – Seasonal team budgets and economic commitments (pending); Material – Stock-first fulfilment and supplier order queue (pending) |
| CR062 | Supplier identity/combined supplier draft and preview | Material – Stock-first fulfilment and supplier order queue (pending); Finance – Supplier invoice and receipt matching (pending) |
| CR063 | Partial receipt, backorder, team handoff and tracking | Material – Stock-first fulfilment and supplier order queue (pending); Finance – Supplier invoice and receipt matching (pending) |
| CR064 | Match approved supplier bill to receipt and attributable actuals | Finance – Supplier invoice and receipt matching (pending) |
| CR065 | Tenant setup for sport, purchasing rules, catalogs and team budgets | Verein konfigurieren – Sport profiles and defaults (pending); Finance – Seasonal team budgets and economic commitments (pending); Finance – Supplier invoice and receipt matching (pending) |
| CR066 | End-to-end procurement role workflow and independent 9.5 target | Material – Stock-first fulfilment and supplier order queue (pending); Finance – Supplier invoice and receipt matching (pending) |
| CR067 | One permission-aware knowledge area: files/folders plus existing Documentation | Knowledge workspace – Dateien & Ordner (pending); Knowledge workspace – Documentation authoring and publishing (pending) |
| CR068 | Premium minimal file workspace: obvious create/upload, compact folder/file rows and meaningful empty state | Knowledge workspace – Dateien & Ordner (pending) |
| CR069 | Unified authorized file/folder search, sort, filters, recent and favourites | Knowledge workspace – Dateien & Ordner (pending) |
| CR070 | Read-only authorized documentation landing and explicit setup | Knowledge workspace – Documentation authoring and publishing (pending) |
| CR071 | Minimal documentation page tree, direct draft authoring, autosave and clear publish/version controls | Knowledge workspace – Documentation authoring and publishing (pending) |
| CR072 | Reusable page templates and contextual links: org, team, strategy, goal, task, meeting | Knowledge workspace – Documentation authoring and publishing (pending) |
| CR073 | File operations: reliable upload, preview, version, drag/drop, selected details, batch move and share | Knowledge workspace – Dateien & Ordner (pending) |
| CR074 | Knowledge/files security, migration parity, performance and independent 9.5 acceptance | Knowledge workspace – Dateien & Ordner (pending); Knowledge workspace – Documentation authoring and publishing (pending) |
| CR075 | **P0 release gate:** parent/guardian and trainer exact tenant, team-season and organisation isolation across web and native app | Governance / security release gate; use technical acceptance evidence, not an invented UI. See [native concept](../../mobile/checkpoints/2026-12-28/SCE-Mobile-Design-Concept.png) where relevant. |
| CR076 | Native Datenschutz/Datenschutzerklärung connected to existing SCE privacy/consent module | Native Datenschutz – Pre-login and approved club notice (pending) |
| CR077 | Unified ongoing webapp + native app product development lifecycle | Governance / security release gate; use technical acceptance evidence, not an invented UI. See [native concept](../../mobile/checkpoints/2026-12-28/SCE-Mobile-Design-Concept.png) where relevant. |
| CR078 | Vereinsentwicklung · Verantwortlich dialog in active and backlog rows | [Verantwortlich – Desktop und Smartphone](CR078/assignment-dialog-v1.webp) |
| CR079 | Inline Ziel description editor parity with Strategie | [Vereinsentwicklung – Inline Ziel / Aufgabe detail](CR006/development-details-v1.webp) |
| CR080 | [Unified notification centre](SCE-CR080-NOTIFICATIONS.md) for web and mobile | Benachrichtigungen – Desktop bell and mobile inbox (pending) |
| CR081 | [SCE Suche](SCE-CR081-SEARCH.md) across permitted club content and actions | SCE Suche – Global command and authorised results (pending) |
| CR082 | [Person card and target design](../design/CR082-person-preview.md) | [Existing person preview](../CR082-person-preview.png) |
| CR083 | [Meine Aufgaben — immediate assignment visibility and premium personal task overview](SCE-CR083-MY-TASKS.md) | [Dashboard tasks target (PR #1208)](https://github.com/Clipse078/sportclubevo-webapp/blob/08d96fb89e6fc27a0ca6573c878f4a0c132f7a65/docs/design/targets/CR083/dashboard-desktop-v1.webp) |

## Workflow

- Create privacy-safe, versioned target image(s) for UI/UX CRs before implementation. Prefer a coherent journey over redundant one-image-per-CR duplicates; include mobile or alternate states when useful.
- Store images under `docs/design/targets/CRnnn/` and link them from the CR/design brief and this index. Keep superseded versions for meaningful revision history.
- Written criteria override illustrative text, counts, and icons. Treat target images as proposed design, not completed QA; validate actual desktop/mobile implementation, accessibility, roles and tenant isolation independently.
- For purely backend/security/release CRs, document technical test criteria; never invent a visual screen just to satisfy a checklist.
