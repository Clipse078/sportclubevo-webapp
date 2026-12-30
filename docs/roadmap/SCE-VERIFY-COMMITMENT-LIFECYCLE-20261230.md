# Commitment lifecycle candidate — 30 December 2026

Parent: `5897083c0315335bda72cdefb964b7161e5490c7`; [exact parent CI](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52684222901). 665 selected tests, seven groups, zero skips within those groups. Integrated build, typecheck, native-client and seven applicable safety workflows succeeded. Two branch-specific workflows skipped.

## Changes (CR059 / CR061, adjacent CR064)
- The seven commitment mutations now read, validate and write inside a serializable transaction. Create includes canonical evidence and audit; edit and submit include audit; approval retains its compare-and-set and append-only decision. Cancellation is idempotent, draft deletion atomic. Domain activation requires management and view rights; no new grant or route.
- Duplicate submission returns conflict instead of overwriting approval status and policy snapshot. Invalid date-only calendar values cannot roll into another month. Serialization failure is a conflict requiring reload; no automatic replay.
- Shared mock transaction delegates reuse their instance so test IDs remain unique. Five additional tests exercise transaction-only delegates, approval replay, read-only activation, conflict and invalid date. Finance 07B and 07C suites added to mandatory draft QA with fail-closed checks.

## Limits
Local checkout fails DNS; new tests are authored, not yet executed. Transaction-delegate mocks are not physical database rollback/concurrency proof. No receipt, supplier order, actual payment, seasonal stock reservation or schema change. CR060 partial evidence recorded from the prior material test group, not final acceptance. Full signed-in device, accessibility, performance and independent 9.5/10 gates remain HOLD. No deployment authorized.
