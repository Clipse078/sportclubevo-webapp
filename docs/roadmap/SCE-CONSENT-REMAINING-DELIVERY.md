# Remaining delivery roadmap — all-member consent and member import

Status snapshot: 14 December 2026. Existing work is on feature/clubcorner-consent, draft PR #1044. Latest retry fix 1da4612 is in CI. Vercel connector still returns zero teams. The original CSV downloads last failed with DNS and their source totals remain unverified.

## Scope and delivery rules

- Applies to all member types, with one canonical tenant/person consent profile across roles.
- Self or authorised representative workflow; mailbox verification is distinct from authority and optional media choices.
- Privacy notice acknowledgment is separate from optional consent and cannot condition membership.
- No annual reset of completed choices. New members/responders, changed purposes/wording, conflicts and withdrawals have explicit lifecycles.
- Source/country neutrality is permanent. Clubcorner remains an optional import adapter.
- Do not enable real imports, shared/production migrations or real campaigns without the appropriate explicit release approval. Use disposable/synthetic acceptance until then.
- No new visual/UX/performance score is verified from source code or DOM tests alone.

## Delivery sequence and completion criteria

| Package | Remaining delivery | Completion evidence |
|---|---|---|
| R0 — Close current CI | Verify nested adapter-pg abort handling and concurrent one-use code verification. Keep unrelated SQL failures non-retryable. Run the existing native, Prisma/DDL, DOM, type/lint and governance checks. | All required checks green on the same feature SHA; no known concurrency/type defect outstanding. |
| R1 — Acceptance access and original files | Restore Vercel team scope; configure a strictly isolated Neon acceptance target with synthetic users. Retrieve both original CSVs privately, independently verify counts/encoding/identity/team/member/guardian/contact reconciliation and document unresolved rows. | Tested deployment/DB binding recorded; original-source report verified without committing records, applying a real import or touching production. This can proceed alongside R2–R6. |
| R2 — Complete the public member journey | Wire invitation entry, email code, Secure/HttpOnly/SameSite mailbox session, versioned authority/privacy information, typed-name/intent declaration, review step, purpose choices, save and confirmation. Derive identity/child scope on the server. Add automated-policy provenance rather than attributing automated verification to a manual staff reviewer. | Adult self, representative and guardian journeys work end to end without an SCE account; exact retries, expiry, resend and changed-recipient cases pass. |
| R3 — Staff policies and exceptional cases | Build policy/template draft-review-approval UI and the staff review queue. Resolve uncertain identity, authority, member capacity/own rights, mismatched names, known objections and rejected cases. Require explicit authority, objection and subject-rights resolution. | A new declaration cannot bypass a hold; waiting submissions do not create review loops; only appropriately authorised staff can resolve cases. Policies remain tenant/jurisdiction-specific, without country or age shortcuts. |
| R4 — Verifiable consent evidence | Preserve server UTC submission/verification time, signer/member binding, exact declaration/notice/wording snapshots and individual choices. Add validated trusted-edge IP evidence with disclosure, encryption, audit permissions and justified retention; add integrity sealing, receipt verification and downloadable receipt/history. | Receipt matches stored events and detects alteration; restricted metadata stays restricted; withdrawal/change history remains reconstructable. Ordinary evidence is not labelled a qualified responder signature. |
| R5 — One-parent/multiple-member household journey | Deduplicate by canonical responder and support several children or represented members in one visit. Reuse verified mailbox identity only with separate per-subject authority and purpose decisions. | No duplicated campaign mail from several roles/children, no cross-child authority leak, and distinct receipts/choices for every subject. |
| R6 — Standard onboarding and change hooks | Connect registration, manual creation and import to the planner/outbox. Add missing-contact tasks, new-responder verification, incomplete-only reminders, version/purpose renewal and relationship-change review. Preserve completed denials/withdrawals and historical consent when code sessions expire. | Repeated source imports or season rollover alone produce no duplicate invitation or reset. Membership does not depend on optional media consent. |
| R7 — Delivery lifecycle | Wire the existing outbound infrastructure/Resend with tenant branding, previews and test-only delivery. Implement invitation/code/reminder/confirmation/withdrawal templates, outbox idempotency, rate limits, retries, suppression/bounce handling and delivery reporting. | Controlled synthetic recipient tests pass; opted-out/completed cases are not nagged; actual campaign recipient list and final content are reviewable before approval. |
| R8 — Medienfreigaben and publication safety | Build person/team/category/status filters and minimal staff/media projections. Apply current versions, withdrawals and unresolved holds; prevent one representative's response from silently overriding another's objection. Provide rights/withdrawal access after departure from the club. Preserve asset/context checks for individual publication. | Pending/denied/withdrawn/disputed subjects cannot appear eligible; media users cannot see email, birth date, address or private evidence; updates propagate reliably. |
| R9 — Deployed acceptance and release | Apply prepared migrations only to the authorised isolated target. Run complete automated synthetic journeys, import/replay/rollback, concurrency, tenant isolation, expiry/review/withdrawal, household and lifecycle cases. Clean up synthetic records. Measure actual phone/desktop/ultrawide UI and performance against the four independent gates. Prepare release/rollback/runbook and remaining policy/retention decisions. | Required checks and independently evidenced visual/UX/performance/overall gates meet the agreed target; concrete release package is ready for owner approval. No real campaign or production release before that approval. |

## Public-request security included in R2

Strict configured origin, POST/JSON validation, bounded streamed bodies, no token in server-visible invitation URLs where feasible, no-referrer/no-store responses, mandatory shared throttling, safe errors and secret/key rotation. Resolve tenant from trusted routing and identity from verified records; never accept subject/authority IDs from the answer body.

## Existing foundation

Reviewable member import, private contact provenance and completed history; nine-purpose decision/template cores; immutable storage/migrations; explicit permissions; email-code primitives; versioned authority declarations and staff review records; atomic submission and invitation rechecks; a verified-only form and synthetic /sce-preview/consent. These are implemented primitives and test coverage, not a completed public release.

## Immediate next checkpoint

Close R0, then complete one real synthetic R2 journey from invitation to verified receipt. Work on R1 access/file blockers in parallel. Avoid additional detached primitives where an existing service can be connected to complete that journey.
