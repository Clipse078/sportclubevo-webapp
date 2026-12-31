# CR080 · Benachrichtigungen

Requested 28 December 2026. Proposed product defaults below. No external sends or new provider enabled by this change.

## First journey

A colleague assigns an active Ziel to Michael via list or detail. The assignment and notification intent commit together. With two unread items, Michael now has three. Opening the bell leaves three. Opening the new entry opens the authorised goal and marks that entry read, leaving two. Reading does not imply acceptance or completion.

Example in the signed-in inbox

> **Dir wurde ein Ziel zugewiesen**
>
> SportClubEvo Webapp | VL einführen · SCE-000047
>
> Vereinsentwicklung · Vor wenigen Sekunden

Show the assigning person only when authorised. Provide Alle, Ungelesen, Mir zugewiesen, Erwähnungen, Später and Alle als gelesen markieren. Support keyboard operation, accessible exact count, mobile full-screen inbox and an unobtrusive live count. Keep manual unread, snooze and follow controls separate from record status.

## Delivery rules

| Event | In app | Email | Push |
|---|---|---|---|
| New active strategy, goal, task or approval assignment | Immediate | If unread after 30 min | Optional |
| Mention or direct reply | Immediate | Unread digest | Optional |
| Deadline or overdue | Once per threshold | Daily digest | Opt in |
| Same-day cancellation, venue or time change | Immediate | Fallback if push unavailable | Immediate if opted in |
| Followed updates and closures | Group by item | Optional digest | Off |
| Reorder, formatting, own changes | History only | Off | Off |

No standard active-work reminder for a parked item until activation. Do not backfill legacy assignments. Default quiet hours 21:00–07:00 in the recipient zone. Allow opt-in exceptions for urgent same-day schedule changes. Preserve existing explicit choices and separate mandatory security or consent messages. Configure per club, event and channel. No new paid dependency assumed.

## Implementation sequence

1. Extend existing NotificationType and NotificationEntityType for goals and strategies, category maps, preferences, icons and safe routes. Reuse task producers. Cover creation, inline assignment, edit form, bulk changes, backlog activation and reassignment. Resolve a person to one active linked user in this tenant. Never guess by name or email. Explain missing account or access to the assigner without auto-granting access.
2. Record an immutable transition ID inside the assignment transaction. Deduplicate by tenant, recipient, transition and event across all roles. Same owner, retry or failed transaction adds nothing. A to B to A is a new transition. Reassignment retires obsolete pending alerts. Keep Verlauf independent from read status.
3. Recheck membership, role, organisation, team-season, guardian relation and entity access where applicable before listing, counting, opening and delivering. Revocation removes stale visibility and stops queued sends. Use minimal external previews, never names of children, medical, disciplinary or financial details. Links require authentication. Separate devices and subscriptions per user and club.
4. Refresh the existing summary endpoint on focus, reconnect and notification events. Synchronise read changes across same-origin tabs without personal data. For a different user's active session use a server event or bounded visible-tab refresh. Measure delivery latency and Vercel/Neon load before selecting transport. Target 30 seconds or less in a visible tab. No background polling or per-tab duplicate loops.
5. Add delayed email and grouped digests with a final unread, assignment and permission check. Use retry limits, delivery logs and deduplication. Validate provider configuration and Web Push subscriptions separately. Native delivery requires device registration, token retirement, permission prompts in context and real-device checks. No automatic outbound test traffic.
6. Expand to approvals, team changes, participation, membership, document reviews, invoices and sponsor expiries. Reuse existing producers where available. Measure missed assignments, duplicate sends, stale deliveries and notification volume.

## Release evidence required

Test two sessions, desktop and mobile, duplicate and concurrent saves, self-assignment, reassignments, missing accounts, tenant switching, revoked access, read while queued, retry, offline recovery, multiple tabs and quiet hours across clock changes. Start in STAGE with synthetic records. Prove 2 → 3 → 2 against persisted counts and verify no outbound traffic during in-app tests.

## Engineering checkpoint · 29 December 2026

Runtime implementation is tracked in [#1183](https://github.com/Clipse078/sportclubevo-webapp/pull/1183), checkpoint [`d3314e1`](https://github.com/Clipse078/sportclubevo-webapp/commit/d3314e1408678ccdf71d789b7c4b7e4eecfcc407). STAGE and PROD have not been changed. The first journey is now exercised on the disposable database: the same producer handles the detail and list assignment, 2 → 3 → 2 is verified against persisted notification deliveries, retries and no-ops do not duplicate, and a failed delivery rolls back the business action and history. The exact active club membership is checked at inbox access, preferences and device routes; an identity/membership change resets the persistent navigation state. The notification stays generic until the authorised record is opened.

**Release status:** in-app only for new goal assignments. Keep email and push disabled for this new event, preserve existing channel preferences for existing events, and keep the optional focused-tab refresh disabled by default pending cost measurements. The broader strategy assignment producer, event-by-event canonical access revalidation after ownership or role changes, inbox filters/grouping/snooze/recent items, native notification delivery, delayed mail and push remain open. Never infer that the broader delivery matrix is implemented from the goal-assignment verification. No paid services or production changes authorised by this design record.

**Evidence:** 9 real Prisma integration cases replayed against the full migration chain; 135 focused unit/UI/access tests and scoped strict TypeScript/ESLint/mobile impact passed. Initial regression failures and the local socket-emulator limitation are documented in #1183. Local repeated assignment p75 13.17 ms before (no notification) and 39.81 ms after (transactional delivery), n=20 each after warm-ups; signed-in device verification and hosted latency/cost remain pending.

## Product references

- [Jira schemes and permissions](https://support.atlassian.com/jira-cloud-administration/docs/configure-notification-schemes/)
- [Jira mobile schedules](https://support.atlassian.com/jira-cloud-android/docs/manage-your-notifications/)
- [Linear unread email delivery](https://linear.app/docs/notifications)
- [Asana assignment filters](https://help.asana.com/s/article/collaborating-in-asana)
- [GitHub inbox](https://docs.github.com/en/subscriptions-and-notifications/how-tos/viewing-and-triaging-notifications/managing-notifications-from-your-inbox)
- [Slack mobile timing](https://slack.com/help/articles/360025446073-Guide-to-Slack-notifications-Guide-to-mobile-notifications)
- [Apple permission prompts](https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications)
- [Android channel controls](https://developer.android.com/design/ui/mobile/guides/home-screen/notifications)
- [WebKit Home Screen support](https://webkit.org/blog/13966/)

## 29 December 08:56 CET — strategy and goal implementation checkpoint

Draft [#1183](https://github.com/Clipse078/sportclubevo-webapp/pull/1183), commit [4817352](https://github.com/Clipse078/sportclubevo-webapp/commit/4817352324cff4f9aa11ffbe47ba96dea7fa3e52), now implements persisted in-app-only strategy and goal assignment, immutable audit event IDs, exact linked active club recipient and live board/target visibility checks before badge, inbox pagination and read-state mutation. Disposable PostgreSQL migration replay: 17 cases passed; final eight-case replay with the compound probe index passed; 144 focused unit/UI cases, scoped TypeScript, lint, mobile impact and whitespace passed. Warm synthetic ordinary badge median 7.37 ms/max 9.65 and strategic median 77.08/max 108.98 (n=10 each, not production). New source relations are additive; no rows deleted, no hosted migration or sending. Polling remains optional and disabled by default: focus/reconnect/local mutations can refresh; automatic background assignment badge needs a measured transport decision. Independent full build, cross-device authenticated QA, all remaining producer events, grouping/digest, email and opt-in native push remain open. No new grants, costs or release approval.

## 30 December — inbox triage development increment

Base STAGE commit `7a80c3dced2c2305df4cb23db5886fd5e249c20e`. Target: [desktop bell and mobile inbox](../design/targets/CR080/notifications-v1.webp). The existing inbox now supports the persisted **Mir zugewiesen** and **Erwähnungen** views alongside Alle and Ungelesen, preserves the chosen filter through pagination, and uses an appropriate empty state. Assignment/mention types are explicit, with the SQL predicate combined with tenant, recipient, successful in-app channel and existing live strategic visibility checks before the count and page query. The existing global mark-all-read action remains global. No delivery preferences, native API contract, permissions, background activity, new service or outbound delivery changed. Filter links do not prefetch.

Local focused filter and React interaction tests passed (9 cases, initial checkout needed the exact STAGE refresh helper). No claim of complete CR080 or STAGE release: persisted snooze, event-specific access/producer gaps, delayed delivery and native workflows remain open. Next acceptance requires actual authenticated desktop/mobile workflows, exact integrated CI and measured performance. Performance budgets: useful filtered content within 1 second at p75, visible interaction feedback within 100ms, no new query for category selection beyond existing scoped count/page/probe, and no additional polling. Record baseline and candidate on comparable synthetic data; no score assigned yet.

### Snooze increment (draft)

Add the existing approved target's **Später** view with one-hour and 24-hour deferral, persistent server time, explicit restoration and expiry on next normal inbox/badge refresh. Keep the original read flag and underlying business state untouched. Snoozed alerts are omitted from active views/badge until expiry; the explicit global read-all command continues to apply to all readable notices, including deferred ones. The existing focus/online and optional visible-tab refresh can observe expiry; no extra timer, cron, provider or paid service. Additive nullable column and composite index; existing notification rows retain active visibility. No production or STAGE migration executed. Local 17 focused tests passed (filter/service, mounted UI, route/summary); full migration replay, integrated build, actual signed-in device QA, measured performance, and remaining CR080 scope stay HOLD. Native inbox is a tracked follow-up; existing API clients receive additive optional metadata only. Deferral does not alter outbound delivery behavior; new event delivery is not enabled.

### Exact integration and design refinement

Candidate `c5de154aaf18dc6243c7cbb825e547e27789af13`, [run 52743053581](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52743053581): 18 focused tests and full migrated database case passed, isolated real PostgreSQL/Next/Chromium desktop and mobile flow passed (3→2→3, second account denied); typecheck, build, migration safety, route and performance governance green. Design system governance identified two existing pagination contract regressions (explicit page=1). Preserve the existing link contract without weakening tests.

The follow-up displays the exact per-view unread count using the same existing aggregate query, no per-list extra request, and ordinary opening of an unread item applies the existing read-state mutation independently of the record. Modified clicks retain link semantics. All-read remains globally available even when the current filtered view is empty. Candidate and exact STAGE base run the same isolated 1001-record lab, five fresh authenticated browser contexts and 30 warm samples per common operation per desktop/constrained phone, with new snooze/restore/filter operations measured on the candidate. Lab includes TTFB, LCP/CLS where available, transfer, interaction/event timing proxy, scroll frames, API round trip and actual read saves. No claim of field INP, cold-server starts or successful score without results. New browser screenshot logs contain synthetic fixtures only and are for independent visual review. No paid service, outgoing delivery or hosted migration authorized by this change.

### Read-state responsiveness refinement

Exact candidate `6c4f9180a3df96c467f803beb11f16a48e1bf021`, [run 52745128605](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52745128605): integrated typecheck/build, route and design system governance, migration safety, performance safeguards and the focused migrated-database tests green; actual authenticated desktop/mobile inbox flow passed including read-on-open, 3→2→3 and foreign recipient write denial. Candidate filter smoke p75 53.36ms across 10 lab samples, not a performance score. Comparable 1001-notice lab timed out waiting for the explicit read action's updated control in both base and candidate. No score inferred from that failure.

New code returns the persisted read timestamp and row update version from the existing authenticated PATCH. The page uses that confirmation for immediate read-state/counter feedback; newer authoritative rows override it, and failed writes do not change the state. No extra API, polling, or grants. Local mounted interaction tests (7) passed including stale refresh and newer row reconciliation. The performance harness now observes the actual PATCH, checks persisted state separately, and records any baseline feedback timeout without claiming a passing measurement. Exact release and benchmark results remain pending; no STAGE migration/deploy or PROD change.

### Task visibility hardening

Historical task notices can contain task titles or excerpts; the stored recipient alone is insufficient when task access is revoked. Add a nullable indexed task relation, backfill only matching same-tenant task IDs, and retain orphan history without exposing it. In-app list/count, badge, read, read-all and snooze now enforce current canonical task visibility and the destination permission before querying/paginating or writing. New task notices persist the relation; non-task notices retain existing policy. This does not change outgoing channel semantics or claim other notification entity families are fully audited. Local disposable schema test passed real permission/assignment/grant revocation, malformed, deleted and cross-tenant relations. Exact migration replay, signed-in device validation, and performance gate remain pending; no hosted DB or PROD mutation.

### Explicit read/unread action correction

The exact candidate diagnostic [run 52747496861](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52747496861) observed an OK PATCH but the expected read state was not persisted. Code inspection confirmed the button was sending the inverse of its label (read: !item.unread). Correct it to send read: item.unread. Mounted tests require actual payloads and server-derived state in both directions; real browser fixture now verifies persisted read and unread explicitly before the other workflows. Prior candidate remained undeployed.

### Existing task subscriptions in the inbox (next increment)

Task notifications expose an explicit follow/unfollow button using the existing TaskFollower and comment producer. The server action authenticates the current active club recipient, resolves only the notice's canonical same-club task, and delegates to the existing task authorization/membership and subscription service. A follow never grants task access or changes the notification's read state, and no new outbound traffic or provider is enabled. Existing per-event channel choices remain unchanged. A single bounded lookup for visible task IDs supplies the full inbox control state; the bell is untouched. Existing comments delivered to followers use the original preferences and producers. Strategy/goal follow and other delivery events remain separate; no complete CR080 claim. Mounted tests verify both directions and failure, and disposable schema tests exercise persisted subscriptions, private/cross-tenant/deleted tasks and unassignment. Full migration replay, authenticated browser evidence and measured performance are required on the exact candidate.

The earlier exact candidate's full TypeScript check identified an overly broad string type in the synthetic benchmark's task relation; corrected the enum literal type without changing the production schema or behavior. The next candidate samples actual follow/unfollow persistence and completion for both devices as part of the existing comparable lab.

Local strict TypeScript for the affected production/UI/benchmark dependency closure passed after correcting the fixture and loading the project's auth/test type declarations. The 11 focused mounted and disposable-schema tests passed. The new exact CI and browser evidence replace, rather than repeat, the invalidated candidate.

### Existing task email safety (development follow-up)

The existing task-email worker now resolves the recipient's active club membership and current address, canonical task ACL and task destination permission just before provider send. It cancels obsolete assignments (including A→B→A via the existing assignment timestamp key), unfollowed comments, deleted/removed mentions, outdated due/reminder events, already-read notifications and disabled current email preferences. Database errors leave the existing bounded retry path intact. The outbound task subject/body is generic, with the existing authenticated link; no task titles, actor names, comment bodies or deadline labels are sent. Existing non-task email behavior is unchanged. No new channel, new scheduled invocation or paid service is introduced; task Web Push is not eligible under the existing push policy. This change does not implement the full delayed email/digest, quiet-hours or native delivery matrix. Real disposable schema tests and an actual worker invocation with a fake provider passed. Full migrated database CI and review of other notification families remain pending. No hosted sends or migrations were triggered.

The expanded measurement harness uses five fresh loopback Node server processes per device, measuring process readiness separately from first authenticated route usability/LCP and 30 same-context warm reopens. The database itself remains warm; this is not hosted Vercel cold-function or field INP evidence. The 320 and 3440 CSS-pixel layout smoke is added in the exact authenticated fixture. Local executor denies listening sockets, so the cold-process path must be verified in isolated CI before it is scored. No external benchmark service is introduced.

Exact baseline run 52749521023 independently reproduced the previous inverse read payload (OK response, no intended persisted state) and continued the navigation samples, then failed the browser scroll probe because TSX injected a Node-only __name helper into Playwright's serialized callback. The scroll probe now uses fixed browser-side source rather than a transpiled nested named function. The baseline remains explicitly incomplete for read/unread; no score is inferred until comparable metrics are available.

Exact candidate `90d0f674bb614f0136fee9350d8b85cd6eb8fb00` [run 52749521023](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52749521023) passed integrated build/typecheck, migration safety, route, design system, performance safeguards, Clubcorner checks, and focused test job. Actual authenticated browser fixture passed explicit persisted read/unread, follow/unfollow, desktop/mobile filters, snooze 3→2→3, open-to-read, foreign-recipient denial and live task unassignment; small filter smoke p75 69.93ms (10 samples, not a release score). Candidate desktop warm loops completed through the scroll probe, which failed with the same `__name` browser serialization error as baseline. The corrected fixed-source scroll function completed 300 simulated frames in isolated JavaScript; actual Chromium verification is pending because the local installed wrapper has no executable. Local strict TypeScript dependency closure passed against the exact updated defaults and 4 focused email tests (including real worker with mocked provider and malformed delivery tenant) passed; no hosted sends. CR080 stays on HOLD until the next exact lab and release gates pass.


### Assignment delivery delay and concurrent inboxes

Task/subtask assignment email remains pending until its existing delivery row is at least 30 minutes old. Other email types retain their existing schedule, and the due cutoff is applied before the queue limit so fresh assignments cannot starve other emails. Already read, closed or obsolete assignments are suppressed at send time. Existing provider, scheduler and in-app delivery are unchanged. Disposable worker tests passed at the exact cutoff and for queue ordering/closed tasks.

Same-browser inbox tabs now exchange recipient-agnostic invalidation signals, not notification content. Other tabs refresh once per burst, defer while hidden/offline, resume on visibility/online, and do not echo their own changes. Follow/unfollow invalidates inboxes without refreshing the badge. No polling or new provider. Legacy string signals are still accepted; already-open older code may wait until focus. Thirteen focused UI/helper tests passed locally; exact signed-in two-tab read/unread and follow/unfollow coverage added to CI.

Exact f8fd893 run 52751225125 passed integrated build/typecheck, migrated database notification tests and authenticated functional workflow (filter smoke p75 67.17ms). Baseline and candidate failed the measurement harness during repeated credential callback requests (not an inbox request), consistent with login rate limiting. The new harness signs in once per isolated run and copies that authenticated session into fresh browser contexts without altering or bypassing production authentication rate limits. Cold server probes still use independently started fresh processes. Performance remains unscored until comparable complete measurements are available.


### Missing requirement change case

Implemented producer for the registered REQUIREMENT_CHANGED type: a normalized material ACTIVE edit (title, description or due date) triggers a generic notification for each current affected recipient/responder. Draft edits, unchanged values, reminder-only edits, removed recipients and the editor's own notices are excluded. Prior recipient acknowledgements/resolutions are preserved. An optimistic status/version compare-and-set and transactional notification creation prevent partial commits and duplicate concurrent edit transitions. The existing recipient relation is attached via an additive nullable FK; no historical data is reconstructed. Read/list/count/snooze and queued email recheck current active canonical responder scope, including guardian relationship revocation; outbound content is generic and deep links are rebuilt from the canonical recipient. Closed requirements retain accessible history, cancelled requirements are hidden for this type, and queued email is sent only while active/unread with the current preference and address. No new delivery service, cron, or push eligibility. Existing other requirement notification families are not retroactively converted. Exact migrated-database verification is pending; no hosted notifications or deployment were triggered.

Large audiences are written in chunks of 200 using the common notification/delivery channel row builders, with replay deduplication on the existing tenant+event key. This avoids per-recipient write roundtrips inside the active requirement edit transaction.


Exact 23e7ab6 run 52753142946 passed integrated build/typecheck, notification focused tests and all governance jobs; the two-tab browser fixture stopped at Playwright's explicit context ownership restriction (browser.newPage() creates a single-page implicit context). The fixture now explicitly creates the reader context before opening the two pages, without changing application auth. Baseline performance job continues separately.

Local disposable PostgreSQL-compatible schema verification with the regenerated client passed the material/no-op/guardian revocation/queued email scenario and 205-recipient chunk/replay case (2 tests). The existing inbox filter and delivery processor unit checks passed (8 tests); exact migrated schema, browser and governance checks still required.


### Measured baseline and next performance/UX increment

Exact STAGE baseline 7a80c3d measured by the 23e7ab6 harness, run [52753142946](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52753142946), completed with 5 cold server, 5 fresh browser and 30 warm reopen samples/device. Browser route interception disabled HTTP caching: desktop fresh/reopen/cold-server LCP p75 516/420/2756ms; constrained phone 2728/2376/5376ms. Warm transfer p75 desktop 453426 bytes, phone 444546 bytes; phone round-trip badge p75 15.70ms, filter-unread 214.67ms, filter-all 196.77ms; CLS 0 and scripted frame p95 16.7ms. Baseline explicit read failed persisted state on both devices, so its write comparison is incomplete. These are local synthetic CI lab observations, not a passing score or Vercel/field evidence.

Performance implementation: full bell count and list now run in parallel with one identical live scope; badge remains one count and no preview list. List and bell select only display fields plus canonical relation needed for access-safe links, not raw dedup keys or recipient/tenant details. Assignment/change ACL probes skip when an explicit category filter excludes the family. The notification center uses the already-loaded canonical CopperGlyph artwork, avoiding its direct dependency on the complete master icon registry. Cross-tab inbox invalidations now coalesce with the existing shell focus/access refresh; no added polling or cross-tenant payload. The inbox has the approved design's direct Settings control to the existing own-account Mitteilungen area and notification preference region, with no new permission or delivery channel changes.

Exact b0f787c run [52754894461](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52754894461) integrated build/typecheck passed; focused QA 32/34 passed, including migrated requirement-change DB tests, with two stale header query-shape expectations after adding live requirement access. Corrected the expectations to explicitly require the new guard and minimal selection, and tested actual concurrent count/list start. Local four scoped UI/shell/header test files 23/23, five scoped DB/filter/header files 13/13 after query changes, two direct account settings UI cases passed. Reuse actual signed-in browser fixture for settings navigation and mobile layout; still no hosted deployment.

The next comparable performance harness retains cold contexts and five independent fresh server processes, 30 warm reopens and interactions/device, but allows normal browser HTTP caching instead of interception (which made every reload transfer cold assets). An explicit closed-loopback proxy and host resolver rule block non-loopback provider traffic; the fixture itself retains the existing strict per-request routes. Record cache hits, actual network requests, script/css/font bytes separately. Old cache-disabled timings remain preserved as stress evidence; new baseline/candidate must use the identical revised harness, and all cold and warm budgets still apply. Missing exact measurements remain pending, not a score waiver.

Isolated local esbuild diagnostic (same two dynamic notification glyph names, React external, minified): master registry import 117565 bytes/28054 gzip/23256 Brotli, direct CopperGlyph 40923 bytes/14242 gzip/12071 Brotli. Both actual rendered SVG markup strings are identical. This is import-closure evidence only, not a measured route transfer reduction; final chunk sharing and browser metrics are measured separately. The b0f787c repeat cache-disabled baseline on a different runner showed cold-server LCP p75 3516ms desktop / 6084ms phone, warm reopen 448ms / 2720ms and near-identical transfer 453408 / 444533 bytes; runner variance is retained, not discarded.
