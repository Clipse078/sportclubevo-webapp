# CR017 · Kader & Staff switch interaction and explicit review

## Scope and impact

Existing team cockpit Kader and Staff routes, not a new access surface. Reference [CR017 roster target](../design/targets/CR017/team-roster-plan-v1.webp) and the [toggle-only guide](../design/SCE-WEBAPP-STYLE-GUIDE.md#toggle-only-interaction-standard--31-december-2026). The approved image predates the owner’s 31 December toggle-only standard, which governs all binary controls. No further layout or IA deviation is intended.

- Staff: current-season team document and attendance rights are independent canonical labelled switches (44px target). No command is sent on toggle or cancellation; explicit Save persists the current role revision and separate rights together through the existing staff API.
- Player profile: note sharing and transfer/copy review use labelled switches, with separate Save/Wechseln/Übernehmen. Target, action, note, share state and shirt-number edits invalidate an earlier transfer review. Transfer note and share state remain private and default off in a changed target; no auto-publication.
- Role/tenant: no API, permission, membership, storage or database schema changes. Existing staff manager fresh membership and permission checks, no self-escalation, scope, revision and transaction audit remain authoritative. Existing roster source/version, target and primary assignment review checks are unchanged. Read-only users cannot edit. Native management UI/contract unchanged; see mobile assessment.
- No additional service, runner, cost, migration, operational tenant write, alias or PROD change. Recovery is a normal source revert in a subsequent reviewed release, never an operational DB rollback.

## QA and release record · HOLD

| Field | Evidence |
| --- | --- |
| Candidate | Local preparation on exact consolidated parent b2bcb276aa351886156af15ef7fafb381715d0d1; not published or deployed yet. |
| Focused | 34/34 in four suites: mounted editor, existing navigation, staff service and 16 disposable database authority cases; no skips. |
| Desktop / mobile | Added to existing signed-in teams/seasons lab at 1440/390: real staff rights revision before and after explicit Save, keyboard Space/Enter, per-width screenshot, no checkbox role, exact audit count; roster sheet transfer confirmation, shirt and note-sharing invalidation and cancellation; restricted and foreign-tenant checks. Browser execution/screenshots pending. |
| Responsive/a11y | Canonical 44px switch buttons, visible wrapping labels, accessible names, separate commit and disabled during writes. Exact responsive, keyboard/focus and screenshot review pending. |
| Performance | Same local-toggle state behavior; no extra read or network call before Save. Existing measured gates remain unchanged. Exact device/route timing and baseline comparison pending; no independent score. |
| Access/rights | Local mounted read-only/cancel tests and 16 guarded disposable DB authority tests PASS. Intended existing staff rights, no new grants; exact signed-in route evidence pending. |
| Native | Web-only management controls, unchanged member-only API contract. Native device acceptance remains separate. |
| Quality | UI, UX, workflow, overall and performance 9.5/10 not independently verified. |
| STAGE | No new deployment or waiver; exact integrated green and per-CR evidence required. Hosted signed-in smoke and independent acceptance pending. |
| PROD | Not approved; no changes. |

Remaining whole-workflow visual and scope review stays open. This increment does not turn the already deployed CR017 evaluation into final acceptance.
