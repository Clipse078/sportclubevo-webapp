# Club invoices · Swiss CHF release candidate · 13 December 2026

## Outcome

A club finance administrator can bill one person, a sponsor organisation or a group of active members. The club is the creditor. Platform subscriptions, platform issuer settings and platform collections stay separate. This adds Swiss receivables to the club workflow alongside the country-independent planning system. No revenue posting into budget actuals or statutory ledger is implied.

The Finance overview links to `/dashboard/finance/invoices`. The old `/vereinsleitung/finanzen/rechnungen` demo redirects there. The current interface and PDF are German. A finance administrator enters the club's legal bank details, checks a batch, issues one immutable original per debtor, reviews the PDFs and separately confirms mailing. No cron job sends reminders.

## Product catalogue · 13 December 2026

Under Neue Rechnung → Positionen → Produktkatalog, finance admins can manage up to 200 fixed-price products for their own club. Search by name or filter by category. Enter the gross unit price in CHF. The invoice-level VAT setting applies to all lines. A separate built-in Mitgliederbeitrag entry opens the club's membership tariff rules. It never has a fixed catalogue price.

- Add a product to an individual invoice or a batch. The first fixed product fills an empty title. Adding fills an untouched blank line or appends one unit. Name, quantity and price can be edited for this invoice run. The five-line limit remains. Tariff mode allows up to three additions alongside a contribution and possible discount.
- Prices are copied at insertion. Changes and confirmed removals apply only to future insertions. They cannot reprice a draft line, queued run, original PDF or reminder. Concurrent catalogue saves compare the previous list within the current tenant. A stale edit must reload. No sample prices are seeded.
- Apply 20261213030000_club_invoice_products after the earlier club billing migrations. Existing clubs start with an empty fixed-price list. The product list is independent of tariffs and receiving-account fields.

## Membership fees at 800 members

Use a consistent run name for the fee period. In Sammellauf, start with active members. Filter by membership type and current team (where permitted), then add all matches or remove selected matches. Repeat for another group. Actions cover all matching pages, even when the list shows only 25. Search and filters leave other selections intact. The last group change can be undone before another selection/edit. Clearing the whole selection is separate.

Review missing addresses, tariff conflicts, PDF-only contacts and previously billed recipients. To add just the remaining members to a run, start with an empty selection and filter to Ohne Rechnung in diesem Lauf. Counts reflect the loaded ledger and include cancelled records. The server checks duplicates again. A person on two teams counts once. Each recipient still receives an individual reference and any mailing is a separate action.

| Research | Implementation decision |
| --- | --- |
| [Webling recurring membership fees](https://support.webling.ch/hc/de/articles/30853199449501-Mitgliederechnungen-j%C3%A4hrlich-halbj%C3%A4hrlich-und-Quartalsweise) and [Hello Club multi-member transactions](https://help.helloclub.com/en/articles/2039745-creating-transactions-for-multiple-members) | Use group filters plus individual exceptions. Avoid treating all members as a single tariff. |
| [PatternFly bulk selection](https://v4-archive.patternfly.org/v4/design-guidelines/usage-and-behavior/bulk-selection/) and [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) | Show match, selected and outside-filter counts. Keep actions beside the filter. Paginate independently from selection. |
| [Stripe idempotent requests](https://docs.stripe.com/api/idempotent_requests) | Retain the existing SCE tenant, run and recipient uniqueness constraint and compare original invoice details on retry. No Stripe dependency. |

## One membership fee with club-specific tariffs

Select Mitgliedertarife to prefill an empty invoice title with Mitgliederbeitrag. Existing custom titles remain. Kinderfussball, Junioren and Senioren are optional starting names. Administrators set CHF prices and eligibility. No amounts or age boundaries are preconfigured. Add more tariff names as needed.

A tariff can include multiple active teams. Matching any one of those teams is sufficient for the team criterion. Membership type and age criteria are additional constraints. A person in two teams on the same tariff pays once. Missing or ambiguous matches block review. Billing rechecks current data against the reviewed lines. The review breakdown groups recipient counts and invoice totals by tariff, including extras and confirmed discounts. The invoice title stays common and the first line identifies the tariff.

## Background issuance

One to ten recipients issue directly. For 11–1,000 recipients, wait for the queue acknowledgement before closing the browser. One active or paused run per club and normalized run name. The invoice list shows all outstanding runs and five recent outcomes. Counters separate newly issued, previously matching and unprocessed recipients. No emails are sent by this worker.

- Apply migration 20261213020000_club_invoice_runs before deploying. Regenerate Prisma and configure CRON_SECRET. The protected GET /api/cron/club-invoice-runs runs every minute where scheduling is enabled. Without cron configuration, new background submissions are rejected. Check actual scheduler delivery after deployment.
- Keep a frozen copy of the reviewed inputs and server-resolved appearance while the run is queued or paused. Each chunk checks current authority, contact availability, issuer and pricing. Checkpoint, version and invoice writes commit together. An interrupted transaction rolls back. The next invocation continues from the last committed checkpoint. The payload is cleared at completion or explicit stop.
- Retry a paused run after resolving a temporary failure or restoring permissions for the initiating admin. If the reviewed details must change, stop the paused run and review only remaining recipients under the same run name. Existing invoices remain unchanged. Do not start a different run to recover a partial one.
- Local scale test: set SCE_TEST_LARGE_RUN=1 for the club-invoicing Vitest suite. Use the isolated database only. The regular suite exercises the same boundary with 11 recipients.

## Single invoices and batches · 13 December 2026

Choose Einzelrechnung for one recipient or Sammellauf for independent invoices per recipient. Select members, sponsors or a manual contact. Batch selection applies to filtered results. Review remains separate from issuing and mailing. The run name and recipient protect against duplicate issuance on retry.

- Eigene Positionen supports one to five editable rows. Add or delete a row, set a description, positive CHF unit price and integer quantity. The title is descriptive and never creates another charge. Rows are shared across a batch. Member tariffs remain a separate mode with up to three additions and a possible discount.
- Before issue, review the club identity, account, due date, unit prices, line totals and overall amount. Stored originals remain unchanged. Longer invoices need a separate pagination design to preserve the payment section.
- Keep the header warm beige with a small unboxed crest. Tenant colours control the invoice label and fine divider. Pale colours darken for legibility without modifying saved values. Align amounts on the right.
- Local evidence includes a four-contact browser fixture with mocked issuance and a disposable two-recipient database batch with distinct references, CHF 220 per invoice and zero duplicates on retry. Synthetic PDFs with and without crests, two account types and a five-line VAT case decoded locally. See the shared QR validation evidence below. Authenticated Preview is pending.

## Shared QR validation · 13 December 2026

A tenant enters a receiving account once. No SIX login, upload or external validation request occurs at onboarding, on a bank change or per invoice. SCE validates CH/LI format and check digits on save and issue, derives the reference type from the account and validates the generated bill locally. The administrator checks account ownership against bank documents. Never upload tenant details to the portal.

SCE maintainers use synthetic regression samples for the shared engine under [QR governance](../billing/QR-04A-SIX-COMPLIANCE-GOVERNANCE.md). Rerun external checks for relevant engine, payment layout and standard changes. No automatic changes to stored accounts. An existing invalid issuer must be corrected before new issuance.

SIX portal QR;2.3;CH returned ValidatedOk on both current club fixtures, each CHF 190.00. [SCOR text](https://validation.iso-payments.ch/qrrechnung/validation/viewresult/14293196), [SCOR image](https://validation.iso-payments.ch/qrrechnung/validation/viewresult/14293197), [QRR text](https://validation.iso-payments.ch/qrrechnung/validation/viewresult/14293200), [QRR image](https://validation.iso-payments.ch/qrrechnung/validation/viewresult/14293201). Initial QRR reports 14293198 and 14293199 rejected check digits 00. The shared validator now also requires check digits in the range 02–98. Only synthetic fixtures were corrected. No certification, print, bank-app or production readiness claim follows from these portal checks.

## Bankdaten & Design · 13 December 2026

Finance administrators can set one receiving account per club at /dashboard/finance/settings or from the invoice workspace. Review the account holder, address, optional bank label, optional VAT ID and CH/LI payment account before saving. The bank label is for administrators. A valid checksum does not confirm account ownership. Stale saves must reload. The issuer JSON supports legacy profiles without new fields and does not replace tariff rules.

The header preview uses the club crest and club colours. Override either colour by picker or six-digit HEX, or restore inheritance. Only the upper invoice design changes. The server resolves the current crest when issuing and embeds it in the stored PDF. No crest means a text header. A configured crest that cannot be loaded from a trusted source blocks issuance until corrected. Original downloads, mail attachments and reminders keep the stored PDF. Changes apply to future invoices only.

## Phase 2 · Member pricing and itemised invoices · 13 December 2026

Under **Rechnung erstellen**, choose a uniform price for mixed recipients or **Mitgliedertarife** for a members-only run. Finance admins can save up to 40 named tariffs per club. Saving compares the previously loaded list with the current stored list to avoid overwriting another administrator's edits. Tariff changes never rewrite issued documents.

- A rule may restrict membership category, inclusive age range and team. All populated conditions must match. Age is calculated from the calendar birthday on the Zurich issue date. Active memberships qualify. Team matching uses active player squads in the active season for the same tenant. Team pricing requires team view permission beyond member access.
- Each selected member needs exactly one match. Missing required ages, overlapping rules, no match or an invalid total block issue. Resolve the source data, change rules or separate the run. No fallback price is inferred.
- Configure a fixed CHF family discount below the contribution. Explicitly confirm eligibility by opening the selected person for this run. This remains one invoice per member. The system does not infer household membership, financial responsibility or permission to send to a guardian from relationship data. Household caps, combined family bills and shared payer routing remain deferred.
- In tariff mode add up to three run-wide positions with integer quantities, unit prices in CHF and one shared tax treatment per invoice. A tariff plus a discount and three additions yields at most five rows. If rates differ, use separate runs. Check names, addresses, line totals and tax before issue.
- At issuance the server loads permitted contacts, locks the profile, prices each debtor again and checks the lines against review. Changed amounts or labels block the affected chunk. Stored lines drive the PDF, invoice total, register and QR amount. The first release's existing PDFs remain intact.

Apply the separate migration `prisma/migrations/20261213003000_club_tariffs/migration.sql` after the original invoice migration. The test fixture uses disposable PostgreSQL. Before release verify concurrent tariff edits, a real season rollover, pricing permissions and both invoice styles on STAGE.

## Research and design decisions

| Evidence | Product decision |
| --- | --- |
| [ClubDesk invoicing for members, contacts and groups](https://support.clubdesk.com/support/solutions/articles/13000119539) | Offer one workflow for individuals and groups. Select every matching member independently of the 25-row display window. Keep the selection when switching categories. Use uniform amounts or individual member tariffs. |
| [Webling invoices](https://support.webling.ch/hc/de/articles/360036001052-Rechnungen) | Support email and PDF-only recipients together. Provide a visible invoice list with payment state, history and reminder eligibility. Household consolidation remains deferred. |
| [Webling reconciliation](https://support.webling.ch/hc/de/articles/37343886532893-Bankkonten-manuell-verwalten-Kontoausz%C3%BCge-einlesen-und-verbuchen) | Preserve a unique structured reference per invoice. Manual full settlement first. A later bank statement importer must match the club, account, reference, currency and amount before posting. |
| [Invoice lifecycle](https://docs.stripe.com/invoicing/overview) | Keep preparation editable before issue. Store the issued PDF, address and account snapshot. Record voiding separately. Keep provider acceptance separate from payment. |
| [GOV.UK review pattern](https://design-system.service.gov.uk/patterns/check-answers/) and [WCAG financial error prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html) | Review identity, amounts, due date, address and email before issue. Require a second explicit step for sending, reminding, settling and cancellation. No bulk payment marking. |
| [SIX standards and transition dates](https://www.six-group.com/en/products-services/banking-services/payment-standardization/standards/qr-bill.html) and [IG 2.4 sections 3.5.3 and 3.8](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-de.pdf) | Retain SCE's 2.3 engine for CHF. SIX lists the 2.3 transition through November 2027 and no CHF technical changes under 2.4. Review the version before that deadline. Structured addresses, QR-IBAN with QRR, ordinary IBAN with SCOR. No EUR. Use the existing A4 payment zone and cross. Correct the duplicate currency text in the shared amount fields. Show the separation instruction above the line. |
| [Swiss VAT administration](https://www.estv.admin.ch/de/mehrwertsteuer) | No automatic tax classification. The treasurer chooses no VAT disclosure or the included Swiss rate and supplies the VAT identifier. Calculate included tax on the gross line in integer minor units. Confirm each club's membership and sponsor treatment with its accountant. |
| [Swiss Code of Obligations art. 102](https://www.fedlex.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/27/317_321_377/20230901/de/pdf-a/fedlex-data-admin-ch-eli-cc-27-317_321_377-20230901-de-pdf-a-9.pdf#page=28) | Display overdue as an operational filter only. The user explicitly confirms a courtesy reminder. Do not assert legal default or charge interest or penalties. |

## Operational contract

- Resolve the active club and require finance view and admin on every page, action and PDF read. Bind the displayed club ID to writes and reject a switched context. Directory access additionally needs people or sponsoring view. The club's finance register contains previously issued debtor snapshots.
- Active people need a currently active membership in the same club. Multiple qualifying memberships still yield one person. Exclude inactive and out-of-period records. Review payer identity, particularly for juniors. Missing country defaults to CH for review. No guardian inference. Sponsors use a single active primary contact if unambiguous. Enter the organisation's missing postal address explicitly. Edits apply to the invoice snapshot only.
- Amounts are positive integer rappen up to CHF 999,999.99 per invoice. The CH/LI IBAN checksum is validated. Account ownership and any bank-specific reference requirements need independent confirmation. Quote the explicit service period. Validate address fit on the receipt. Verify the embedded QR data before storing the PDF.
- The worker processes queued recipients in chunks of ten. Each chunk locks the club profile for annual numbering and commits as one database transaction. Confirmed chunks survive interruption. Repeat the exact same run to skip identical items. The combination of club, normalized run name and target is unique. For manual contacts the normalized name is the target key. Changed data under the same key is rejected. Review the register before starting a new run.
- Mail uses SCE's resolved tenant sender and branded header. Each request contains one address, a stored PDF and a provider idempotency key. Record actor, time, action, recipient and provider acceptance ID in the event history. Verify actual delivery separately. If a provider result is uncertain the invoice stays locked for manual reconciliation. Check the provider and database audit events before any repair. There is no automatic retry or self-service unlock yet.
- The Zurich calendar determines the issue date and reminder cutoff. Only previously sent, open invoices past the due date qualify. At most one confirmed reminder per calendar day. Reattach the original with no added fees. Paid and void invoices are terminal. Monitor bank receipts before reminding. PDF-only delivery is manual and currently does not enable reminders.

## Release checks

1. Review and apply the club_receivables, club_tariffs, club_invoice_runs and club_invoice_products migrations in order in an approved environment before exposing the page. Regenerate Prisma. The local run used disposable PostgreSQL only.
2. Check two signed-in clubs, a restricted role, a second browser tab after club switching, an inaccessible PDF ID and actual account and address data. Validate bookkeeping, data retention, backup/restore and access policy before processing live records.
3. The shared numeric formatting change affects future platform PDFs too and changes the QR compliance fingerprint. Revalidate both account types and both invoice products through the [SIX QR-bill validation resources](https://www.six-group.com/de/products-services/banking-services/payment-standardization/standards/qr-bill.html). Verify a printed copy and independent bank scanner. Internal payload decoding alone cannot validate every print or bank rule.
4. Test only approved inboxes for sender authentication, crest, PDF readability and provider events. Check failed sends and duplicate prevention. No live verification or publication has been performed.
5. Before large rollouts benchmark full-directory and register reads and long batches. Consider a durable queue, staged retries and pagination. Follow with partial payments, credit notes, direct bank feeds, saved drafts, guardian policies and configurable reminder schedules.

## Receivables and payment review · 2026-12-13

Open includes overdue balances. The reminder filter is the eligible subset of overdue invoices. Selecting a card clears prior selection and search. Review recipients before confirming the existing reminder action. Payment history shows the bank booking day or the Swiss local recording day for manual payments.

Finance administrators upload a UTF-8 XML file (4 MiB, 2,500 positions maximum). Supported inputs are default-namespace camt.053 statements and camt.054 notifications with structured references. See [SIX Swiss Payment Standards](https://www.six-group.com/dam/download/banking-services/standardization/sps/business-rules-sps-2026-en.pdf#page=20). This importer handles a subset and does not certify bank files. Use trusted bank downloads only.

Review matches and exceptions before posting. Require booked CHF credit, bank transaction identifier, consistent entry total, exact invoice account, reference and full amount. Ambiguous, duplicate, reversed or incomplete positions stay unposted. A different settlement IBAN for QR payments needs manual review. Recheck the file and current matches on confirmation. Record paid status and a tenant/account/transaction keyed event atomically. Do not persist raw statements. No direct polling, automatic email, partial allocations or automatic reversal handling.

Pilot checklist: use anonymised samples from each target bank, including collective entries, QR-IBAN differences and overlapping files. Compare balances and history, verify duplicate rejection, then verify reminder exclusions in an isolated tenant. No live bank connection or mail delivery tested.

## Optional bank connections

See [Club banking](./CLUB-BANKING.md) for the disabled-by-default SIX adapter, separate automatic matching policy and pilot gates. Existing uploads keep manual confirmation.

## Shared receivables roadmap

13 December 2026 · Potential future consumer: Tulip Digital Admin. The choice between a versioned library and an independent copy is open. Keep the implementation in SCE until Tulip needs it. Evaluate reuse for customer invoices, Swiss QR PDFs, email delivery, bank reconciliation, payment history and reminders. [Two-bank pilot](BLINK-PILOT.md). These are evaluation criteria. No Tulip Admin runtime or live bank connection is included here.

- Keep club members, team tariffs and sponsor selection in SCE. Tulip Admin supplies business customers and services. Platform subscription billing remains independent.
- Extract product-independent logic from lib/finance/invoicing incrementally. Start with bank-statement.ts and reconcile.ts behind tests. Resolve product and issuer from authenticated access before loading accounts or invoices. Keep credentials, consents, numbering, branding, senders, files, payment records and audit history separate per issuer.
- Both manual files and connected accounts feed the same booked-credit checks. Verify account ownership, reference, currency and outstanding amount. Record exact unique matches once. Route ambiguous, partial, reversed and excess credits to review. Never infer payment from balance changes.
- Show outstanding, overdue, paid and review states with dated bank status. Preview reminders with the issuer's branding, confirm sending and log delivery. Recheck outstanding amounts and unresolved payments immediately before dispatch. Suppress paid, cancelled, disputed and duplicate sends. Hold unattended reminders on stale sync. Scheduling is deferred.
- Acceptance fixture: two issuers share a reference and amount. A UBS payment clears only the Tulip invoice, survives reimport and cancels its queued reminder. A Raiffeisen credit repeated across camt.053 and camt.054 posts once only to the club. Verify separate customer histories and sender identities with a test mail sink.

First extraction: receivables.ts now owns CHF matching decisions and reminder eligibility. SCE retains parsing, authenticated tenant queries, transactional posting and dispatch. Local Vitest passed 12 tests including disposable Postgres with two simulated issuers, identical references, amount and bank ID, different accounts, cross-format replay and blocked reminder after settlement. This does not test Tulip Admin, live bank feeds or scheduled cancellation.

## Open proposal · supplier and customer records · 13 December 2026

FC Allschwil receives monthly invoices from Tulip Digital. Record Tulip once as an organisation with a supplier role scoped to the club. Reuse existing members and sponsor organisations for customers. A party can have both roles. Keep payables and receivables separate with stable IDs, historical invoice snapshots and no automatic netting. Do not create a duplicate simply because a new invoice arrives.

Proposed workflow: Ausgaben → Lieferanten and Eingangsrechnungen. Each monthly invoice records supplier, invoice number, issue and due dates, currency, amount, supporting document, approval and settlement history. A recurring commitment predicts the cost. Link each bill and payment to the corresponding period and obligation to avoid counting the same expense twice. Flag duplicate supplier invoice numbers for review. Extend Rechnungen with the customer ledger. Incoming QR credits already support customer reconciliation. Outgoing statement matching, a supplier ledger and payment initiation are outside this change.

The existing commitment stores partyName and allows external bill evidence only. See [supplier bill evidence](SCE-FINANCE-07E-SUPPLIER-BILL-EVIDENCE-PROPOSAL.md). No supplier data was created.

## Implemented locally · 13 December 2026

Supersedes the supplier register proposal above. Finance → Rechnungen or Verpflichtungen → Debitoren / Kreditoren uses /dashboard/finance/invoices?register=customers or ?register=suppliers. Both require invoice administration. Apply 20261213201000_club_finance_parties before rollout. Reuse member/sponsor keys or create an independent billing contact. Archiving blocks new recipient selection. A contact may have both roles. Manual historical invoices remain separate. Search by name, email or invoice number. Filter by open, overdue or awaiting approval.

Record each CHF/EUR supplier invoice once per supplier and number, with optional evidence reference. A different invoice administrator with commitment approval rights must approve before a full external payment can be documented. Voids require a reason. This records no bank transfer or budget posting. No automatic recurrence, uploaded documents, outgoing statement matching or obligation linkage yet. Test with two staff identities on an isolated Preview before release.
