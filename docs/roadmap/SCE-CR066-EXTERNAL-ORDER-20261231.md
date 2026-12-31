# CR066 — external order and physical backorder evaluation candidate
- Existing reviewed-shortage supplier preview, existing approved Finance commitment, exact net/tax minor-unit allocation and explicit toggle confirmation.
- Records an already externally placed order. No supplier message, purchase initiation, budget approval, payment or physical movement.
- Immutable tenant-scoped order and receipt history. Claim only existing cart/stock receipt with exact revision; don't reuse stock allocation across orders. An open stock pool and a previously ordered review cannot be reordered. Concurrent requests use serializable transactions, unique constraints and order locks.
- Canonical supplier-bill documentary references remain the sole source of invoice history. A void, stale, different-supplier or currency-mismatched reference is shown as requiring review. Physical completion is not finance acceptance.
- Reuse CR060/061/064 responsive supplier and receipt workspaces. SwitchToggle for every binary control. No UI checkboxes.
- Intended evaluation scope: bounded register of 100 orders and 500 candidate commitments, strict fail-closed. Production-scale archival/pagination, explicit independent 9.5/10, exact green build/typecheck/lint, migration guard, signed-in role and tenant checks, and actual STAGE SHA/health are still required before final acceptance. No deployment or migration is implied by this candidate.

Target wireframes: [desktop](../design/targets/CR066/external-order-desktop-v1.svg), [mobile](../design/targets/CR066/external-order-mobile-v1.svg). These are candidate target designs, not screenshots or independent acceptance evidence.

### 31 December — delivery reference and responsive review

Block an already recorded delivery reference or surrounding whitespace before confirmation. Link the error to the input, require fresh confirmation after any edit and verify that all selected physical receipt identities are still available. Server-side validation, serializable writes, scope checks and audit remain authoritative. No grants, tenant or team boundary, schema, payments, native API or inventory posting change. The same synthetic signed-in workflow now checks 1280/1440/1920 and 360/390/430 with final font layout and exercises correction before saving. Pending exact CI, independent visual/performance review and authenticated STAGE acceptance. HOLD.

### 31 December — paged orders and Finance choices

Supersedes the 100-order and 500-commitment register ceilings. Read ten orders and fifty Finance candidates per page. Recheck tenant, membership and existing order authority before, inside and after each Finance read. Exclude obligations used on any register page. Changing Finance pages clears selection, amounts and confirmation. Capture replays all tenant orders in batches of 25 within the same serializable transaction. Invalid histories and duplicate or overlapping allocations remain blocking. No changed grant, native API, schema or hosted data operation. Full-history capture still scales with tenant history and needs volume testing. Disposable signed-in coverage includes 501 commitments, 101 orders and invoice warnings on the final page. Exact CI and independent acceptance pending.
