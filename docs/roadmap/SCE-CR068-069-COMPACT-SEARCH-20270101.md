# CR068/069 — compact global workspace search on narrow screens

Reviewed actual synthetic signed-in artifacts from exact candidate 32261e3f, artifact 18365741423: 1440px workspace keeps the existing two-column folder/file layout; at 390px, global search occupied three rows before folder and local file search. The target CR068 knowledge-files-v1 layout prioritizes file browsing with a compact toolbar. The new two-row mobile/tablet form keeps all GET fields and query parameters, labels, sorting, permissions and explicit submission. At 320–379px the 44px search icon has a localized accessible name; visible search text returns at 380px. Desktop keeps the prior flexible single row. Clear remains explicit in results. No additional network call or mutation.

Two mounted tests confirm native field order, exact query values, required and maxlength, accessible submit and clear. Existing actual signed-in workspace job is expanded at 1440/390/320 for grid geometry, no horizontal overflow, touch targets, search and saved screenshots; unchanged ACL and batch move assertions still run. Exact browser evidence and independent 9.5/10 remain HOLD. The earlier actual screenshots used restricted synthetic readers, not real club data. The title, navigation layout and target content differ from the older mock; no overall visual parity claim.

This is local follow-up preparation while the prior exact candidate is in CI, not a deployment. No new paid services, migration, operational data or PROD changes.

### Actual authenticated portal review

Artifact 18367225974 (exact cc494967, 1440/390) exposed a dark root popover inside the white Workspace with low-contrast selected density. Preserve the anchor’s nearest theme on the shared floating portal; use semantic selected-surface/accent tokens and 44px density controls. Extend the existing signed-in QA with theme inheritance, computed selected-label WCAG AA contrast and touch geometry. Retain all switches, preference persistence, Escape/focus and access tests; no final visual or runtime acceptance claimed.
