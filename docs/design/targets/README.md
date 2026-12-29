# SCE — Versioned visual target index

Audit date: 29 December 2026. Scope: CR001–CR083, current STAGE documentation and 36 open PRs. The register lists 82 outstanding CRs and one live CR. These are **owner-approved visual implementation references as of 29 December 2026, not implementation evidence or a substitute for written specifications**. Shared targets are intentional where multiple CRs govern one user journey. Refer to the change request and its acceptance criteria for behaviour, permissions, responsive states and exact values. The first four targets are generated design concepts; the remaining targets are deterministic mock-ups rendered from authored UI compositions (not live screenshots). All examples use fictional records, and must not be interpreted as real tenant data. No mock-up should require production screenshots containing member data.

**CR084 follow-up:** seven v2 navigation targets (desktop, expanded context, collapsed rail, tablet, mobile dashboard, Mehr, expanded group) approved by Michael on 29 December 2026; v1 remains as history. These are not part of the earlier approved CR001–CR083 gallery.

## Target gallery

26 newly created, versioned image files cover 78 outstanding UI/UX CRs. The same image may support more than one CR, and several CRs have multiple complementary references. Existing references cover CR082 and CR083 (the latter on its separate scoped PR). CR004 is already live; CR075 and CR077 require technical evidence instead of standalone UI targets.

| Target | CR coverage | Visual reference |
|---|---|---|
| Vereinsentwicklung – Strategie, Ziele und Aufgaben | CR001, CR002, CR005, CR008, CR009, CR010 | [Open target](CR002/development-tree-v1.webp) |
| Vereinsentwicklung – Inline Ziel / Aufgabe detail | CR003, CR006, CR007, CR079 | [Open target](CR006/development-details-v1.webp) |
| Verantwortlich – Desktop und Smartphone | CR078 | [Open target](CR078/assignment-dialog-v1.webp) |
| Sitzungsmodus – Agenda, focus timer and results | CR001, CR011, CR012, CR013 | [Open target](CR013/meeting-focus-v1.webp) |
| Teams – Directory and organisation analytics | CR014, CR015, CR034 | [Open target](CR014/teams-directory-v1.webp) |
| Team-Cockpit – Unified sporting programme | CR015, CR016, CR019, CR034 | [Open target](CR016/team-programme-v1.webp) |
| Kader & Staff – Roster planning and role separation | CR017, CR026, CR035 | [Open target](CR017/team-roster-plan-v1.webp) |
| Team-Cockpit – Communication, audience and documents | CR018, CR025 | [Open target](CR018/team-communication-v1.webp) |
| Team erstellen – Season, organisation and publication defaults | CR020, CR021, CR023, CR024, CR027, CR028, CR031, CR037 | [Open target](CR023/team-settings-creation-v1.webp) |
| Verein konfigurieren – Sport profiles and defaults | CR001, CR019, CR022, CR027, CR032, CR033, CR065 | [Open target](CR032/sport-tenant-setup-v1.webp) |
| Warteliste & Saisonwechsel – enrolment and rollover | CR029, CR030, CR035 | [Open target](CR029/registration-rollover-v1.webp) |
| Mitgliedschaft – Tenant category catalog | CR036, CR042, CR044 | [Open target](CR036/membership-catalog-v1.webp) |
| Person profile – Effective memberships, roles and tariff preview | CR031, CR037, CR038, CR039, CR040, CR044 | [Open target](CR038/person-membership-v1.webp) |
| Family contributions – Preview and legacy review | CR039, CR040, CR041, CR043 | [Open target](CR041/family-reconciliation-v1.webp) |
| Material – Image-led catalogue and article details | CR045, CR046, CR047, CR052, CR053 | [Open target](CR047/material-catalog-v1.webp) |
| Material – Team inventory, issue, return and reconciliation | CR046, CR048, CR049, CR050, CR051, CR053, CR055, CR056 | [Open target](CR048/team-inventory-v1.webp) |
| Optional mobile inventory – QR scan and stock count | CR052, CR054, CR055, CR056 | [Open target](CR054/inventory-mobile-v1.webp) |
| Trainer self-service – Catalogue and one-cart request | CR047, CR057, CR058, CR059 | [Open target](CR057/trainer-order-v1.webp) |
| Finance – Seasonal team budgets and economic commitments | CR058, CR059, CR061, CR065 | [Open target](CR058/finance-budget-v1.webp) |
| Material – Stock-first fulfilment and supplier order queue | CR059, CR060, CR061, CR062, CR063, CR066 | [Open target](CR060/material-order-queue-v1.webp) |
| Finance – Supplier invoice and receipt matching | CR062, CR063, CR064, CR065, CR066 | [Open target](CR064/supplier-invoice-v1.webp) |
| Knowledge workspace – Dateien & Ordner | CR067, CR068, CR069, CR073, CR074 | [Open target](CR068/knowledge-files-v1.webp) |
| Knowledge workspace – Documentation authoring and publishing | CR067, CR070, CR071, CR072, CR074 | [Open target](CR071/knowledge-documentation-v1.webp) |
| Benachrichtigungen – Desktop bell and mobile inbox | CR080 | [Open target](CR080/notifications-v1.webp) |
| SCE Suche – Global command and authorised results | CR081 | [Open target](CR081/global-search-v1.webp) |
| Native Datenschutz – Pre-login and approved club notice | CR076 | [Open target](CR076/native-privacy-v1.webp) |
| Persistent adaptive navigation — desktop, tablet and mobile | CR084 (approved v2) | [Desktop](CR084/navigation-desktop-v2.webp) · [Expanded context](CR084/navigation-desktop-context-v2.webp) · [Collapsed rail](CR084/navigation-desktop-collapsed-v2.webp) · [Tablet](CR084/navigation-tablet-v2.webp) · [Mobile](CR084/navigation-mobile-v2.webp) · [Mehr](CR084/navigation-mobile-more-v2.webp) · [Expanded mobile group](CR084/navigation-mobile-expanded-v2.webp) |

## Per-CR traceability

| CR | Scope | Reference |
|---|---|---|
| CR001 | Global Copper Flow semantic vectors; sport-specific variants when appropriate | [Vereinsentwicklung – Strategie, Ziele und Aufgaben](CR002/development-tree-v1.webp); [Sitzungsmodus – Agenda, focus timer and results](CR013/meeting-focus-v1.webp); [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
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
| CR014 | Compact Teams directory with identity, roster, status and channels | [Teams – Directory and organisation analytics](CR014/teams-directory-v1.webp) |
| CR015 | Persistent unified team cockpit, minimal header, reduce duplicate navigation/cards | [Teams – Directory and organisation analytics](CR014/teams-directory-v1.webp); [Team-Cockpit – Unified sporting programme](CR016/team-programme-v1.webp) |
| CR016 | Unified programme, games, tournament, results and table views | [Team-Cockpit – Unified sporting programme](CR016/team-programme-v1.webp) |
| CR017 | Compact Kader & Staff management, access kept separate | [Kader & Staff – Roster planning and role separation](CR017/team-roster-plan-v1.webp) |
| CR018 | Simplified team communication and documents | [Team-Cockpit – Communication, audience and documents](CR018/team-communication-v1.webp) |
| CR019 | Sport programme capabilities per team/season | [Team-Cockpit – Unified sporting programme](CR016/team-programme-v1.webp); [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
| CR020 | Central Team-Einstellungen, effective options and private defaults | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp) |
| CR021 | Effective internal, website and Infoboard visibility | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp) |
| CR022 | Sport-aware profiles and configurable defaults | [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
| CR023 | One-page team creation with canonical TeamSeason, safe publication settings | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp) |
| CR024 | Mandatory canonical TeamSeasonOrgUnit, primary and secondary ordered links | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp) |
| CR025 | Computed communication Zielgruppen tied to team/organisation | [Team-Cockpit – Communication, audience and documents](CR018/team-communication-v1.webp) |
| CR026 | Person/player/staff/guardian relationships for the team context | [Kader & Staff – Roster planning and role separation](CR017/team-roster-plan-v1.webp) |
| CR027 | Reusable sport/organisation defaults, visible overrides | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp); [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
| CR028 | Safe visibility and publication preview in creation/settings | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp) |
| CR029 | Registration, waiting list and roster journey | [Warteliste & Saisonwechsel – enrolment and rollover](CR029/registration-rollover-v1.webp) |
| CR030 | Season rollover, source review and inactive team lifecycle | [Warteliste & Saisonwechsel – enrolment and rollover](CR029/registration-rollover-v1.webp) |
| CR031 | Team/membership/fee connection, not a duplicate fee ledger | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp); [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp) |
| CR032 | Multisport tenant configuration and sport-neutral profiles | [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
| CR033 | Tenant self-service sport/club onboarding | [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp) |
| CR034 | Team/organisation analytics using canonical scope | [Teams – Directory and organisation analytics](CR014/teams-directory-v1.webp); [Team-Cockpit – Unified sporting programme](CR016/team-programme-v1.webp) |
| CR035 | Preserve Kaderplanung: drafts, primary/secondary roles, explicit publish | [Kader & Staff – Roster planning and role separation](CR017/team-roster-plan-v1.webp); [Warteliste & Saisonwechsel – enrolment and rollover](CR029/registration-rollover-v1.webp) |
| CR036 | Tenant-managed membership types: add, rename, archive, restore; active, passive, honorary, supporting and custom | [Mitgliedschaft – Tenant category catalog](CR036/membership-catalog-v1.webp) |
| CR037 | Default membership suggestion from org and exact team-season, explicit override | [Team erstellen – Season, organisation and publication defaults](CR023/team-settings-creation-v1.webp); [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp) |
| CR038 | Person list/detail colour-coded roles, memberships and effective dates | [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp) |
| CR039 | Durable tariff linkage and contribution previews | [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp); [Family contributions – Preview and legacy review](CR041/family-reconciliation-v1.webp) |
| CR040 | Independent effective-dated categories and multi-membership | [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp); [Family contributions – Preview and legacy review](CR041/family-reconciliation-v1.webp) |
| CR041 | Family/multiple membership deduplication and contribution policy | [Family contributions – Preview and legacy review](CR041/family-reconciliation-v1.webp) |
| CR042 | Tenant self-service membership setup | [Mitgliedschaft – Tenant category catalog](CR036/membership-catalog-v1.webp) |
| CR043 | Legacy membership reconciliation and import review | [Family contributions – Preview and legacy review](CR041/family-reconciliation-v1.webp) |
| CR044 | Tenant-selectable accessible category colours | [Mitgliedschaft – Tenant category catalog](CR036/membership-catalog-v1.webp); [Person profile – Effective memberships, roles and tariff preview](CR038/person-membership-v1.webp) |
| CR045 | Article photo upload, thumbnail, replacement | [Material – Image-led catalogue and article details](CR047/material-catalog-v1.webp) |
| CR046 | Bidirectional inventory by article and team | [Material – Image-led catalogue and article details](CR047/material-catalog-v1.webp); [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR047 | Compact image-led Material catalog and article distribution | [Material – Image-led catalogue and article details](CR047/material-catalog-v1.webp); [Trainer self-service – Catalogue and one-cart request](CR057/trainer-order-v1.webp) |
| CR048 | Team cockpit Material view, correct team-scoped authority | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR049 | Exact season allocation, handover, reconciliation and rollover | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR050 | Multi-item issue, quantity and responsible holder | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR051 | Return, partial handover, damage, repair, remaining quantities | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR052 | Tenant-selectable quantity/serialized/consumable inventory | [Material – Image-led catalogue and article details](CR047/material-catalog-v1.webp); [Optional mobile inventory – QR scan and stock count](CR054/inventory-mobile-v1.webp) |
| CR053 | Team kits and configurable minimum/target quantities | [Material – Image-led catalogue and article details](CR047/material-catalog-v1.webp); [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp) |
| CR054 | Mobile QR/barcode and stock count | [Optional mobile inventory – QR scan and stock count](CR054/inventory-mobile-v1.webp) |
| CR055 | Stock reports, inventory and authorized export | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp); [Optional mobile inventory – QR scan and stock count](CR054/inventory-mobile-v1.webp) |
| CR056 | Material accessibility, rights, responsive and performance acceptance | [Material – Team inventory, issue, return and reconciliation](CR048/team-inventory-v1.webp); [Optional mobile inventory – QR scan and stock count](CR054/inventory-mobile-v1.webp) |
| CR057 | Trainer self-service catalog and one-cart material request | [Trainer self-service – Catalogue and one-cart request](CR057/trainer-order-v1.webp) |
| CR058 | Finance Teambudgets: canonical seasonal funding, trainer allocation/booked/committed/remaining | [Trainer self-service – Catalogue and one-cart request](CR057/trainer-order-v1.webp); [Finance – Seasonal team budgets and economic commitments](CR058/finance-budget-v1.webp) |
| CR059 | Reservations, commitments, price/tax variance and economic-obligation reconciliation | [Trainer self-service – Catalogue and one-cart request](CR057/trainer-order-v1.webp); [Finance – Seasonal team budgets and economic commitments](CR058/finance-budget-v1.webp); [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp) |
| CR060 | Material team order queue and stock-first shortage routing | [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp) |
| CR061 | Tenant-approved thresholds and exception policy | [Finance – Seasonal team budgets and economic commitments](CR058/finance-budget-v1.webp); [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp) |
| CR062 | Supplier identity/combined supplier draft and preview | [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp); [Finance – Supplier invoice and receipt matching](CR064/supplier-invoice-v1.webp) |
| CR063 | Partial receipt, backorder, team handoff and tracking | [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp); [Finance – Supplier invoice and receipt matching](CR064/supplier-invoice-v1.webp) |
| CR064 | Match approved supplier bill to receipt and attributable actuals | [Finance – Supplier invoice and receipt matching](CR064/supplier-invoice-v1.webp) |
| CR065 | Tenant setup for sport, purchasing rules, catalogs and team budgets | [Verein konfigurieren – Sport profiles and defaults](CR032/sport-tenant-setup-v1.webp); [Finance – Seasonal team budgets and economic commitments](CR058/finance-budget-v1.webp); [Finance – Supplier invoice and receipt matching](CR064/supplier-invoice-v1.webp) |
| CR066 | End-to-end procurement role workflow and independent 9.5 target | [Material – Stock-first fulfilment and supplier order queue](CR060/material-order-queue-v1.webp); [Finance – Supplier invoice and receipt matching](CR064/supplier-invoice-v1.webp) |
| CR067 | One permission-aware knowledge area: files/folders plus existing Documentation | [Knowledge workspace – Dateien & Ordner](CR068/knowledge-files-v1.webp); [Knowledge workspace – Documentation authoring and publishing](CR071/knowledge-documentation-v1.webp) |
| CR068 | Premium minimal file workspace: obvious create/upload, compact folder/file rows and meaningful empty state | [Knowledge workspace – Dateien & Ordner](CR068/knowledge-files-v1.webp) |
| CR069 | Unified authorized file/folder search, sort, filters, recent and favourites | [Knowledge workspace – Dateien & Ordner](CR068/knowledge-files-v1.webp) |
| CR070 | Read-only authorized documentation landing and explicit setup | [Knowledge workspace – Documentation authoring and publishing](CR071/knowledge-documentation-v1.webp) |
| CR071 | Minimal documentation page tree, direct draft authoring, autosave and clear publish/version controls | [Knowledge workspace – Documentation authoring and publishing](CR071/knowledge-documentation-v1.webp) |
| CR072 | Reusable page templates and contextual links: org, team, strategy, goal, task, meeting | [Knowledge workspace – Documentation authoring and publishing](CR071/knowledge-documentation-v1.webp) |
| CR073 | File operations: reliable upload, preview, version, drag/drop, selected details, batch move and share | [Knowledge workspace – Dateien & Ordner](CR068/knowledge-files-v1.webp) |
| CR074 | Knowledge/files security, migration parity, performance and independent 9.5 acceptance | [Knowledge workspace – Dateien & Ordner](CR068/knowledge-files-v1.webp); [Knowledge workspace – Documentation authoring and publishing](CR071/knowledge-documentation-v1.webp) |
| CR075 | **P0 release gate:** parent/guardian and trainer exact tenant, team-season and organisation isolation across web and native app | Governance / security release gate; use technical acceptance evidence, not an invented UI. See [native concept](../../mobile/checkpoints/2026-12-28/SCE-Mobile-Design-Concept.png) where relevant. |
| CR076 | Native Datenschutz/Datenschutzerklärung connected to existing SCE privacy/consent module | [Native Datenschutz – Pre-login and approved club notice](CR076/native-privacy-v1.webp) |
| CR077 | Unified ongoing webapp + native app product development lifecycle | Governance / security release gate; use technical acceptance evidence, not an invented UI. See [native concept](../../mobile/checkpoints/2026-12-28/SCE-Mobile-Design-Concept.png) where relevant. |
| CR078 | Vereinsentwicklung · Verantwortlich dialog in active and backlog rows | [Verantwortlich – Desktop und Smartphone](CR078/assignment-dialog-v1.webp) |
| CR079 | Inline Ziel description editor parity with Strategie | [Vereinsentwicklung – Inline Ziel / Aufgabe detail](CR006/development-details-v1.webp) |
| CR080 | Unified notification centre for web and mobile | [Benachrichtigungen – Desktop bell and mobile inbox](CR080/notifications-v1.webp) |
| CR081 | SCE Suche across permitted club content and actions | [SCE Suche – Global command and authorised results](CR081/global-search-v1.webp) |
| CR082 | Person card and target design | [Existing person preview](../CR082-person-preview.png) |
| CR083 | Meine Aufgaben — immediate assignment visibility and premium personal task overview | [Dashboard tasks target (PR #1208)](CR083/dashboard-desktop-v1.webp) |
| CR084 | Simplify disappearing navigation with persistent adaptive sidebar and stable mobile primary links | [Desktop](CR084/navigation-desktop-v2.webp); [Context](CR084/navigation-desktop-context-v2.webp); [Collapsed](CR084/navigation-desktop-collapsed-v2.webp); [Tablet](CR084/navigation-tablet-v2.webp); [Mobile](CR084/navigation-mobile-v2.webp); [Mehr](CR084/navigation-mobile-more-v2.webp); [Expanded group](CR084/navigation-mobile-expanded-v2.webp); [Research and acceptance](../../roadmap/SCE-CR084-ADAPTIVE-NAVIGATION.md) — v2 approved; implementation and signed-in QA pending |

## Workflow

- Create privacy-safe, versioned target image(s) for UI/UX CRs before implementation. Prefer a coherent journey over redundant one-image-per-CR duplicates; include mobile or alternate states when useful.
- Store images under `docs/design/targets/CRnnn/` and link them from the CR/design brief and this index. Keep superseded versions for meaningful revision history.
- Written criteria override illustrative text, counts, and icons. Treat target images as approved visual direction, not completed QA; validate actual desktop/mobile implementation, accessibility, roles and tenant isolation independently.
- For purely backend/security/release CRs, document technical test criteria; never invent a visual screen just to satisfy a checklist.

## Mandatory acceptance before STAGE

Each affected CR must use the versioned reference and complete the [design and QA evidence record](QA-EVIDENCE-TEMPLATE.md) for the exact integrated candidate before feature deployment to STAGE. Record actual signed-in desktop and mobile screenshots and functional checks, permissions, accessibility, performance and relevant regressions. Material deviations require owner approval; technical-only changes document a reasoned exemption. An unverified applicable result blocks deployment; repeat smoke checks after deployment. No release or implementation is implied by approval of the gallery.
