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

### Scoped STAGE release reconciliation — 01 January 06:59 CET

Reuse open draft PR #1238, not a duplicate train. Current STAGE 0c43f5a73b16ed4373040982f33907bdf0606dd1 already contains the approved registration workspace and latest dashboard changes. Reconcile the actual outstanding fresh authorization/publication review, atomic same-transaction audit and generic error, staff/roster review switches, rollover and registration-filter switches, with the broader draft’s evolved implementations and exact tests. Broad exact 59cdd2722d4033261d85d1b284450d643bc605c4 run 53093464099 passed team-registration focused (103), wider team/seasons 230 tests / 18 suites plus 11 offline, and signed-in registration and team/season/roster jobs (with isolated permission/audit/public-feed/rollback assertions). Those results are prior broad evidence, not acceptance of this new exact candidate. Broad release remains HOLD for separate workspace/navigation/finance performance failures.

This cohesive scoped candidate preserves the existing full repository strict lint and integrated build/typecheck, no-skip focused and isolated DB tests, real signed-in desktop/mobile functional workflows, and adds a paired exact candidate/base lab on the same guarded disposable database fixture: registration, staff, roster, registration inbox, season rollover. 255 authenticated route visits (five independent fresh and five uncached/warm repeats plus first observations at 1440/390/320), 450 actual reversible keyboard interactions through the same common controls, no submit or save in the lab, genuine warm-cache evidence, absolute LCP/useful 2500/1000ms, TTFB 800/300ms, CLS .05, review feedback 100ms p75, any unresolved >10% relative signal blocks. Screenshots of the actual candidate controls, 44px targets and no checkbox role; baseline uses its existing accessible role only for equivalent comparison. No new runner, paid service, external data, operational alias or PROD changes. Final independent hosted and 9.5 acceptance remains mandatory.


### 01 January 07:17 CET — exact paired target correction (HOLD)

Exact 7973d2ba9c4cfe81c410fd81bf498eb7f02f0478, run 53097651651: build/typecheck, 230 team + 11 offline + 103 registration executions without skips, signed-in registration with rollback, physical rollover and team role/roster functionality passed. Paired candidate lab failed on a staff rights switch's 44px hit-target assertion before completing document/application performance sampling; precise geometry was not logged. The touched review and selection switches opt into a canonical 48px comfortable target (the existing painted track and thumb remain 40×22px/16px), staff rights lay out in a one/two-column responsive grid, and early functional actual browser checks now measure staff/roster and publication review at 1440/390/320px without horizontal overflow. The paired lab retains the original 44px hard minimum, sample counts, budgets and exact baseline; logs actual computed geometry and keeps clearly incomplete diagnostic samples separately from the scoreable full report. No permission, save, tenant or audit semantics changed. No release, independent score or successful result claimed until exact checks complete.


### 10:04 CET — stable two-column phone subnavigation (HOLD)

The exact ab14ffa8 browser lab attributes 390px staff/roster CLS .059906/.061458 to the same 52px rewrap at ~2.3 seconds when the font arrives, moving the whole content section. Use an equal-width, fixed 56px mobile section grid plus a separate authorized planning row; desktop still uses the existing flexible tabs. No navigation destination or authority changed. Actual signed-in checks at 320/390/430 ensure both links remain on their fixed row, optional planning action is separate, minimum 44px hit target and geometry invariant across fallback fonts; existing keyboard toggles, save, role and tenant assertions are retained. All performance and independent acceptance gates remain HOLD. No deployment.
