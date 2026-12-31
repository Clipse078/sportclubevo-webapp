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

## CR075/076/077 connected read candidate · 31 December 2026

The earlier missing club/work endpoints are implemented in this candidate using the canonical membership and publication helpers. The native client now receives a minimal current-team calendar and standalone own assigned task list. The API advertises explicit read-only capabilities and rejects commands. Family relationship records alone never authorize access to children; scoped trainer permissions are not broadened. The privacy notice switch remains disabled and independent legal approval/pins remain necessary. The legacy draft work simulation is superseded for this contract by the signed-in disposable PostgreSQL test in scripts/stage/mobile-member-work-authenticated.ts; client-mounted screen tests are separate from actual mobile device and Expo export checks. No native binary/store release, live legal approval, guardian feature completion or write capability is claimed.

## Canonical source checkpoint reconciliation · 31 December 2026

The original writable-proposal source harness remains available unchanged through `--legacy-proposal` and requires its explicit isolated source checkout. It is not a current command-acceptance gate: the integrated server deliberately returns 405 for all legacy actions, with no guardian inference or write capability. `test:server` now directly exercises the actual work HTTP handlers and snapshot logic (simulated Auth.js/permission/transaction fixtures), alongside the existing disposable branding and privacy suites. Missing routes, tests or dependencies fail without fallback. The separate real Auth.js/physical PostgreSQL browser gate remains mandatory, and device/export/approved privacy wording and independent acceptance are not inferred from simulation. No runtime API, client capability, permission, schema, legal policy or deployment change.
