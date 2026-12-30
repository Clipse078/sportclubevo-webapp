# Shared delivery for existing and new SCE modules

Each request has one owner, a single entry in docs/roadmap/SCE-BACKLOG.md and one acceptance record for web and native. Keep the authoritative rules in the web application. A mobile screen may hide a button, but server access checks must decide each read and command.

| Capability | Shared source | Native responsibility |
| --- | --- | --- |
| Login, club identity | Auth.js, live tenant membership, /api/mobile/club | Verify session and show brand |
| Team, family and staff actions | /api/mobile/work, roster, guardian, role and task services | Display eligible cards, collect confirmation, refresh |
| Datenschutz | /api/mobile/privacy, approved member policy and template | Show verified wording separately from app information |
| Inventory | Assigned equipment tasks only | Stock ledger awaits a real shared inventory module |
| Finance, communications and future modules | Existing module owner and its permission model | Review mobile journeys before implementation. Never expose an unrestricted management feed |

## Every proposed change

1. List mobile users, relevant roles and team or unit restrictions. Decide whether the change is shared data, a native change, web-only or a tracked follow-up. New or unfamiliar source folders under app and lib trigger review.
2. Add a small JSON record under docs/mobile/changes using SCE-MOBILE-SHARED-01.json as the format. Use the area names reported by node scripts/mobile-impact.cjs --staged. Use shared-data, native-change, web-only or follow-up for impact. Include a backlog reference for follow-up work. Document the old-client migration path for versioned endpoints.
3. Check the staged change locally and compare the complete branch with node scripts/mobile-impact.cjs origin/STAGE. The tool reads Git objects, not uncommitted working copies. Run the tests in apps/mobile. This is a local review check. No new hosted workflow, branch protection or billing change is installed.
4. Verify positive and negative access cases for member, guardian, coach, material staff and coordinator. Test removal of access mid-session and a user with two roles. Check the approved privacy version and retention expectations for sensitive fields.
5. Deploy additive server changes first. Preserve existing fields for installed clients. Test the old app and current app against STAGE. Release native changes through separate build and device checks. Do not remove a field until the oldest supported client has migrated. For a rollback disable the new capability and preserve old reads.

## What updates automatically

Supported data and settings appear on a successful refresh, sign-in or foreground revalidation. Approved privacy wording reloads when opened. New screens, navigation, OS permissions and incompatible contracts need mobile engineering and a compatible release. No background push or remote update channel is assumed.

## Consolidated source integration (CR077, 28 December)

`apps/mobile` is now the editable native package. Existing feature full-build CI runs the client/contract + simulated screen checks and scoped lint, in its existing no-hosted-credentials environment. The required full TypeScript and Next build steps remain unchanged. This is **source acceptance only**: `test:server` and `verify:expo` are independent blocked gates, not reported as passed or implicitly skipped by the client check. The three proposed API routes remain in the preserved handoff patch, not activated. Work/privacy endpoints must first be reconciled with the current canonical team/season, verified guardian authority, explicit trainer permission, and approved policy sources. No route, grant or deployment is added by source integration.

The mobile-impact review is required for each staged feature batch, and the PR template records the explicit paired platform evidence. Existing branch history predates this convention; the new CI step tests the impact classifier rather than retroactively treating a single record as coverage for all previous changes. Add per-commit enforcement only after defining a reviewed historical baseline and compatibility policy.

## CR076 privacy read candidate · 29 December 2026

An additive `GET /api/mobile/privacy` is now present in the draft source, explicitly disabled by default. It requires a separately approved `SCE_MOBILE_PRIVACY_READ_ENABLED=true`, explicit STAGE/PROD classification, matching canonical data environment and database fingerprint, and the exact club's independently approved entries in `SCE_CONSENT_LIVE_TENANTS`. Version pins and approval reference are read-only; this does not require signing credentials or any consent/invitation delivery switch. Never copy a different tenant's pins or create synthetic approvals in STAGE/PROD. Disable the read switch to roll back without deleting any policy, consent or membership data. `npm run test:privacy-server` checks the actual route and client using schema adversarial tests and a replay of the real migration history in a disposable database; no server credentials. The full `test:server` remains blocked by the unintegrated club/work routes, and real device and approved legal text checks remain distinct. Do not turn the switch on without the independent release approval and IT/legal review.

## CR075 native club/work read candidate · 29 December 2026
The integrated source now includes additive, GET-only club branding and the actor's own current player/trainer programme. This is intentionally an incomplete native work contract: no unverified proxy guardian data, task or move commands, participation writes, or broader staff access. Explicit SCE_MOBILE_WORK_READ_ENABLED and matching deployment/data fingerprint required; not activated. npm run test:work-read exercises the actual source and offline client. test:server continues to block until commands are safely integrated; device acceptance remains a separate gate. See [checkpoint](../roadmap/SCE-CR075-NATIVE-WORK-READ-20261229.md).

## CR075 confirmed own-player RSVP follow-up · 29 December 2026
The canonical participation service now has a separate confirmed own-account write path for the existing native v1 YES/NO/MAYBE contract. It is independently disabled via SCE_MOBILE_WORK_REPLY_ENABLED unless the existing read/runtime gate is also enabled. Existing installed client confirmation and refresh are preserved; no unverified guardian, coach, task or move actions. The complete server checkpoint intentionally remains blocked, rather than falling back to prototype mocks. [Technical evidence](../roadmap/SCE-CR075-NATIVE-WORK-READ-20261229.md).

## CR075/077 confirmed assigned task follow-up · 29 December 2026
Existing native work detail now consumes the additive, separately default-off `SCE_MOBILE_WORK_TASK_ENABLED` path for confirmed own assigned context-free root tasks. No new role or client release, comments or move, proxy guardian or other commands; canonical task transition, audit and web dashboard invalidation are shared. 21/21 local native route/database/client contract tests green. Complete server/device acceptance remains HOLD. [Technical evidence](../roadmap/SCE-CR075-NATIVE-WORK-READ-20261229.md).
