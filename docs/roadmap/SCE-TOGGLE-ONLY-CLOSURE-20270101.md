# Release train — toggle-only product control closure (2027-01-01)

Product-owner instruction: every user-facing Boolean, including independent row selection, visibility, consent and explicit review, uses a canonical switch. No checkbox exception for multi-select. Authored checklist content is not application control. NativeSwitch renders a switch and retains native input names, checked/defaultChecked, disabled, required, submission and keyboard semantics.

## Implemented in the local successor

- Workspace view settings: nonmodal focus-managed dialog for independent column switches and exclusive density buttons; existing local preferences retained, keyboard and focus return checked.
- Registration: legacy season/organization choices and publication use switches; inbox local filters retain independent state. Step wizard components are not currently routed; mounted checks only for those two steps.
- Matchcenter: match row batch and squad selection; selection remains separate from persistence, existing disabled/shift behavior retained.
- Club development: backlog, phase assignment and sprint filters; selection count stays explicit and partial all-selection is off, without a third checkbox state; range selection retained.
- Sponsoring: reminder lead-time and engagement selection. Nothing sends, publishes or approves on a switch alone.
- Finance invoices: group, tariff, fee desk/grid, party/customer/supplier, draft family confirmation and invoice row selection. Native form field names and values are unchanged. Blanket invoice button styles no longer override the switch thumb. Explicit downstream actions preserved.
- Internal icon specimen also uses the canonical switch.
- Canonical master/style guide and executable governance now reject raw checkbox attributes, explicit checkbox roles and direct legacy SceCheckbox consumption in production TSX across app/components/lib. One private native implementation remains; old historical DS package snapshots are not active policy. New fixture validates rejection, valid switch composition still passes.
- Release-gate corrections: exact 128-test/16-suite finance evidence requirement (previous count stale after adding a suite), updated platform-shell source assertion, explicit accessible roster select labels and exact browser control queries. Funding jump-link checks resolve the current streamed DOM at each viewport; keyboard, focus, scroll and overflow assertions remain mandatory.

## Evidence and limitations

Local static governance PASS (7,331 files scanned). Changed production-source typecheck and path lint also passed. Six focused design/navigation/roster suites passed 61/61; ten additional mounted/functional suites passed 49, with one separate database test skipped because no local guarded database was configured. That skip is **not** acceptance; exact CI and actual browser tests are mandatory. The existing actual authenticated knowledge job is expanded for workspace switches at 1440/390. Existing design browser tests are updated for selection switches; real hosted STAGE smoke and independent 9.5/10 are not verified. The shared context tabs now use existing IntentLink instead of eager visible-link prefetch, with 21/21 local context-tab/intent/network-policy tests. Exact performance gains are unverified. This is a release candidate, not a deployment or per-CR final acceptance. No migrations, extra systems, operational data writes, paid resources or PROD action introduced.

