# Material & Inventar · Team → Finance → Material → Lieferant
Owner request 28 December 2026. Target: 9.5/10, pending evidence. This is a proposed product contract and incremental delivery plan, not release acceptance.

## Current assessment

The original screenshots show a working article table (quantity, available, repair, reorder, team/person issue, inventory count and revision log), but a coach or equipment manager cannot quickly answer the inverse question “what does my team have?”. No photo is shown. Screenshot-only provisional ratings: UI 7.5, UX 6.5, team overview 4, stock workflow 7.5, overall 6.4; performance not measured.

The current SQL-only ClubOperation stock ledger has quantity-based holders and dated lots, team IDs (not team-season IDs), append-only revision checks and partial returns/condition movements. Preserve this as the inventory source of truth. The existing FinanceBudget/FinanceBudgetVersion budget allocation JSON supports department envelopes and tenant Team IDs within a draft; approved budget baselines and financial-year/currency rules already exist. This is a planning allocation, not a procurement reservation ledger. FinanceCostCenter exists; ClubFinanceParty has a supplier marker and ClubSupplierBill has a tenant-bound party relation. Reuse these identities; do not create a second budget, supplier contact directory or invoice subsystem. Audit actual links before implementation; existing name-based department allocations are not canonical organisation IDs. Existing team ownership/season via TeamSeasonOrgUnit stays canonical. A team staff role, communication audience or default membership type must never imply financial authority.

## Research and implications

- [Leihwart](https://leihwart.de/): sports-equipment allocation, team/season turnover, condition and history. Reuse a team-first view and return journey.
- [Medalyst](https://medalyst.io/equipment-inventory): gear inventory accountability to teams and athletes. Track accountable holder, not necessarily an individual account.
- [Clubify](https://clubify.so/de/features/materiel): club inventory patterns; catalogue identification, stock and allocation. Validate relevance per sport rather than copy proprietary design.
- [Snipe-IT](https://snipe-it.readme.io/docs/overview): distinguish unique assets, quantity-managed accessories, consumables and acknowledgement; only enable complexity if needed.
- [Sortly](https://www.sortly.com/features/photos/): photo-led inventory identification. Photos and barcode can reduce lookup effort.
- [Football Canada equipment handbook, purchasing chapter](https://footballcanada.com/wp-content/uploads/2025/09/Football-Canada-Equipment-Managers-Handbook-2025-EN.pdf#page=10): budget, sourcing, standardized approval, ordering and recordkeeping in equipment management.
- [Royal Wootton Bassett Town FC purchasing policy](https://rwbtfc.co.uk/assets/pdf/about/cpp001.pdf#page=2): check existing stock before buying; different thresholds. Adopt stock-first routing and configurable rules, not their specific monetary thresholds.
- [B2B Sport club ordering](https://b2bsport.dk/en/for-clubs): coach sees relevant products/team, role-based access. Borrow the concept of a filtered catalogue from the trainer perspective.
- [Odoo RFQ](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/purchase/manage_deals/rfq.html) and [vendor bill control](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/purchase/manage_deals/control_bills.html): separate internal demand, supplier quotation, purchase commitment, delivery and invoice matching. SCE should expose one role-appropriate journey instead of ERP navigation.
- [Football Supporters' Association financial controls](https://thefsa.org.uk/wp-content/uploads/2020/10/Financial-Management-Controls.pdf#page=17): separate ordering, receiving, invoice authorization and payment; size-appropriate controls; tenant-specific process.
- [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html): restrict types and signatures and size, authorize upload/view, isolate storage, re-encode validated images; fail closed for scanning policy. Existing sponsor-logo UI is a useful interaction pattern but public logo blob URLs are not safe for private material images.

## Target experience: one system, three role-specific workspaces

Trainer → Team / Material. One screen with current equipment, team budget and requests. Team and season automatically selected from a *currently permitted* team context (explicit switch for multiple teams and a season selector). Owner explicitly requires the entire selected season’s approved team allowance, posted spend, outstanding committed/reserved amount, and still available amount to be visible to scoped trainers. Never expose other teams or full club budget. Historical seasons are read-only; for upcoming seasons no implied budget before approved funding. Unallocated shows “Noch kein Budget freigegeben”, not CHF 0. Catalogue has photo/variant, available-to-issue, indicative price if eligible, quantity stepper, optional need-by date. Search, recommended kit and repeat previous request are optional. Single cart; show eligible stock, estimated purchase total, budget impact and remaining funds, submit with one button. Free-text “Anderen Artikel anfragen” when not catalogued; no price visibility if not authorized; unknown costs explicitly estimated/pending. No external orders, grants or fees by trainer. Only their scoped team(s), not other teams' budgets or personal loans. Within configured limits, normal requests go directly to Material without redundant finance clicks; mandatory policy checks are not removed. Exceeding limit, unknown price or restricted article routes to designated reviewer. No automatic purchasing.

Material → central Artikel | Teams | Bestellungen (queue) | Inventur; filter by team/season, location, status and supplier, compact thumbnails and actionable totals. Open queue row in a detail panel; fulfil from available existing stock, partially fulfil and request missing quantity, propose substitution with confirmation, or prepare a supplier order draft. Group approved shortages by supplier across teams while preserving line-level allocation and budget source; no manual re-entry. Record received quantity, split/partial/backorder/damage, assign to team from actual stock only. Handover/return confirmed with history. Internal states and supplier states share one readable timeline without conflating them. Draft preview/export is not sending or placing a purchase. Only explicit later authorized supplier submission work, validated recipients and existing channels, no auto email/purchase.

Finance → Budget / Team budgets: reuse approved annual baselines and planning envelopes, display and manage team allowances by sports season. A season may cross financial years: explicit locked funding slices link the season allowance to one or more approved annual budget versions/lines and funding periods, cost centre and currency; enforce no overlapping/double funding and each slice’s own cap. Display full season totals from authorized linked slices, irrespective of current calendar year, and show upcoming approved slices separately if not yet spendable. A revised baseline or date boundary triggers reconciliation, never an inferred carryover or duplicated allowance. Historical seasons preserve their original ledger/report. Set allocation for team-season/financial period with canonical team and org references, optional cost-centre/category or pooled material allowance, currency, thresholds, approver and start/end. Show allocated, requested, reserved/committed, posted actuals and free amount explicitly. Finance reviews exceptions and price increases, approves/rejects/reassigns with trace and no implicit grants. Forecast, spend and commitments are separate. Actuals only via explicit, existing Finance supplier bill/accounting workflow and matching, never created automatically by ordering.

Illustrative design (synthetic CHF, not an actual budget):

Trainer / F2 · Saison 2026/27
- Budget CHF 1'000 | Gebucht 350 | Offen gebunden 150 | Frei 500.
- Photo Trainingball Gr. 4 · Lager 10 · + / − select 5; internal fulfilment no new purchase budget effect by default.
- Photo Markierweste · Lager 0 · CHF 12 geschätzt · quantity 10.
- Basket: 15 units, 10 to procure, CHF 120 estimated budget impact; remaining CHF 380 if reserved; [Anfrage senden].
- Existing requests: In Prüfung / In Bearbeitung / Bereit / Erledigt, delivery details on demand.

Material manager: requests by urgency; name, team, quantity in stock / missing, budget coverage, due date. Row action [Aus Lager] or [Bestellung vorbereiten]. A draft consolidates requests, not reservations. Supplier view only required product/variant/quantity, price, reference and approved shipping destination; no children/coach contact details or private notes. Review preview before any future authorized external send.

Finance: one compact table per financial year, expandable by org unit: team | budget | requested | reserved/committed | actual | available | exceptions. User sees only permitted financial detail. In multi-membership/season overlap, use explicit period and stable IDs, not a team name or guessed season.

## Budget and stock contract

Use integer minor units in approved baseline currency. Illustrative formula: available = approved spend envelope − posted actuals for this envelope − remaining open commitments/reservations; avoid counting matched actuals twice, and distinguish pending demand/estimate. Block unknown/mismatched currency or stale baseline, price/tax/freight changes and duplicate submissions. If policy prices internal stock separately, record an explicit internal cost allocation but never create another supplier expense; default issue from existing stock has no new purchase cost. For mixed stock/buy, only planned shortage has new purchase reservation. On submit/authorization use idempotent request key, fresh authority, transactional stock holds and budget reservation separate from physical issues. Maintain available-to-promise separately from physical on hand. On decline/cancel release precisely once. Approval changes/reallocation and price variance must not silently overspend. On receipt partial quantities reconcile open commitment; on matched actual posting replace the matching commitment amount, do not debit twice. Return/correction/credit is a separate audited event. Receipts never automatically post or pay bills. Expired/reduced budgets and team rollover require review, never copy holds, remaining allowance or auto-approve. Reconcile source totals, immutable event history, version/concurrency guards, disallow negative stock, prevent cross-tenant/cross-team access and stale scope. Actual supplier bill accounting links require a separate approved release and acceptance. Model reservation as a distinct state and linked ledger, not a mutation of approved FinanceBudgetVersion or inferred calculation from an article price.

## Stock and photo contract

Keep quantity, unit, item photo and variant, separate serialized assets (optional later) and consumable vs returnable. For season-specific loans add explicit TeamSeason reference and responsible role, preserve legacy records without known season in visible reconciliation (“saisonübergreifend / Zuordnung prüfen”). Central catalogue one canonical article ID, multiple locations/holders as needed; inventory read model derived, not duplicated. Team list includes zero allocations and inactive teams with outstanding items. Return/handover, condition, counts and variance with audit. Optional standard kits/minimum targets, seasonal handover and actual count; not mandatory for a small club.

Photo: reuse logo picker/crop affordance, not public logo storage. Private tenant-bound material image, opt-in, alt/title, thumb & full via authorized no-store/private route; raster jpg/png/webp allowlist, magic validation, bounded decode/pixels, strip metadata and re-encode, no SVG/HTML, originals not published; existing secure private storage only. Require explicit fresh write/view authority, no personal photos; safe handling/scanning requirement not bypassed. Scanner #1160 deferred; no new service, public blob or unscanned private upload activation without a separately validated policy and infrastructure. Show assets with safe neutral placeholder until feature release. Reject foreign IDs, stale edits, oversized/invalid/active content; remove or replace without exposing orphan content with retention policy reviewed separately.

## Change requests and sequence

| CR | Scope | State |
| --- | --- | --- |
| CR045 | Private article photo upload, thumbnail and replacement | requested; security/storage gate |
| CR046 | Bidirectional stock overview by team and article | first team-first local slice |
| CR047 | Compact photo-led catalogue and article distribution | queued |
| CR048 | Team cockpit Material view, scoped team rights | queued |
| CR049 | Explicit season allocations and rollover/reconciliation | queued |
| CR050 | Multi-article issue and responsible holder | queued |
| CR051 | Return, handover, damage, repair, remaining quantity | extend existing workflow |
| CR052 | Tenant-configurable quantity/serialized/consumable model | later, optional |
| CR053 | Team kits, configurable min/target quantity | later, optional |
| CR054 | Mobile QR/barcode and count | later, optional |
| CR055 | Stock reports, inventory and authorized export | queued |
| CR056 | Rights, accessibility, responsive and performance acceptance | all slices |
| CR057 | Team Material ordering catalogue and one-cart trainer UX | requested |
| CR058 | Canonical team-season/period budget and trainer’s own seasonal allocation, booked, committed and available amounts | requested |
| CR059 | Reservation/commitment, price/tax variance, transaction and reconciliation | requested |
| CR060 | Material order queue: stock-first and shortage routing | requested |
| CR061 | Configurable approval thresholds and exceptions, no new auto-grants | requested |
| CR062 | Reuse Finance supplier identity; group supplier draft and preview | requested |
| CR063 | Partial receipts/backorder, team handoff and tracking | requested |
| CR064 | Link supplier bill match and actuals, no auto posting/payment | future gate |
| CR065 | Tenant onboarding/settings for own sport, order rules, catalogue and budgets | requested |
| CR066 | Synthetic end-to-end roles, audit and race/deny/retry tests; independent 9.5 rating | all slices |

Recommended delivery: 1 read-only inverse stock and visual prototypes; 2 private photos after security approval and team cockpit; 3 order drafts+budget preview without commitment; 4 tested reservations+stock fulfilment and exception handling; 5 supplier draft/receipt and Finance match preview; later optional QR/kits or authorized external integrations. No live messages, purchases, bills, payments, new paid services, grants or hosted SQL in current run. Scope and acceptance gates must be per exact candidate.

## Acceptance targets, not achieved ratings

Trainer can request known item in at most 3 decision steps (team context, quantity, submit) after login; median task under 30s in usability trial; normal request no redundant re-entry. Material can allocate stocked item from queue in 2 clicks after review; supplier draft grouping retains exact amounts and line provenance. Finance can identify free/reserved/actual balance in one view. 44px touch targets, keyboard/focus/status text + icon and accessible tenant colour, phone 320–430px, desktop 768–5120px without horizontal overflow, real loaded/empty/error/permission/unknown-price states. Maintain performance manifest: LCP <=2.5s, INP <=200ms, CLS <=0.05 (aim), local synthetic and hosted p95 route data <=300ms target where applicable, feedback <=100ms for optimistic UI (never fake saved). Test 28 teams realistic fixture then up to 500 teams, 1000 articles and 20k lots; existing first slice fails explicitly above limits, never partial. Use paginated batched readers, indexes/EXPLAIN, no N+1 or full per-row photo data; lazy thumbnails with reserved dimensions, no unnecessary module JS.

Require exact full strict TypeScript/Next build, isolated STAGE approval and multi-role/mobile acceptance, tenant isolation, budget and inventory races, idempotency, stale/revoked rights, partial/price-change/refund/reconciliation tests, no live alias changes. Independent UI, UX, workflow, overall and measured performance 9.5/10 goal, not a score until observed. No production mutation or external purchase authorized.

## CR058 owner clarification · Finance Teambudgets and lifecycle (03:52 CET)

Dedicated Finance → Teambudgets module, one compact season-filtered allocation table and on-demand detail, with club/department envelope, assigned/remaining budget, outstanding commitments, posted actuals, unallocated teams and lifecycle review queue. Finance can assign an amount to a new team-season from approved unallocated funds (or request an explicit envelope revision), optionally copy a template as a non-binding suggestion, redistribute available balances with a trace, and review transferred or ended teams; preview the allocation impact before explicit save. No automatic transfer, grant, approval, overspend or duplicate ledger.

- New team-season: team creation retains canonical Kaderplanung and TeamSeasonOrgUnit flow. Create a derived “Budget zuweisen” review item from new eligible TeamSeason without modifying Finance until an authorized operator confirms. Trainer sees “Noch kein Budget freigegeben”; stock-only requests according to policy or unpriced requests may be submitted for review, but not committed against non-existent funding.
- Mid-season deactivation: stop new requests/commitments by default, retain immutable historical allocations, actuals, stock obligations and open orders. Finance shows “Abschluss prüfen”, sees blocked/remaining balances and resolves each open reservation/order (cancel, fulfil, or expressly transfer to eligible team with approval). Only the released non-committed remainder is eligible for reallocation, and approved funding is never automatically reclaimed; archive/close once reconciled. Existing receipt and return paths stay available to authorized staff even while new requests are blocked.
- Reactivation or replacement: do not silently reactivate an old allowance or clone another team's spending authority. Review team-season identity, remaining funding, effective date, authority and original outstanding obligations. New seasonal allocations use explicit annual funding links; split/merge reallocations preserve original audit lineage.
- Acceptance: synthetic new/deactivated/reactivated teams across seasons and financial years, no missing/ambiguous budget represented as zero, correct totals when commitments/actuals overlap, blocked stale authorization and double submission, explicit reallocation and preserved stock/financial history. No live invoices, purchase or payment.
