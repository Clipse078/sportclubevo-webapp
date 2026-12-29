# Vereinsentwicklung archive

Deploy the SQL migration before enabling the code. Never apply this draft directly to production. Rehearse on an isolated database with the actual schema, validate trigger coverage, and take a recovery point before rollout.

Closed strategies, goals and target tasks retain their identity, progress, links and dates. Closure is explicit. Resolve open children first. To reopen, start with the highest closed parent and supply a reason on each record. The action requires the matching management permission and record visibility. It checks for a journal entry before commit. Existing closed records have no fabricated historical events.

The database rejects edits to locked rows and related records. Lifecycle entries store field names, status and reason rather than document or comment contents. Operations without actor context or a matching transaction audit show Ohne Benutzerangabe. Confirm actor coverage and retention policy, including user deletion, before rollout. Verify rank initialisation with existing closed siblings.

Run node scripts/archive-test.cjs against the bundled PGlite dependency. This fixture tests triggers in isolation. Also verify tenant isolation, permissions, concurrent edits, active and backlog ordering, archive search, summary counts and reopening on desktop and mobile in STAGE. Check protected and unauthorised links. Include goals with cancelled children, nested tasks and legacy records. Confirm no change to unrelated tasks. Use the previous release with a reviewed trigger rollback if necessary, retaining all audit entries.

A draft or paused goal blocks strategy closure. A cancelled goal can remain cancelled, but its unfinished target tasks still block closure. After closure, reopen the strategy before reactivating the goal or adding work. No existing status is rewritten by this migration.

## Task comments and document links

Target task comments, mentions and reference mutations set the authenticated user inside the same transaction as the change. Exact and legacy unlink operations use the strict audit writer before commit. A repeated link or unlink with no changed row creates no new history. Only existing document versions can be linked through this service.

Local checks on the draft service files using an isolated SCE checkout and test fixtures:

- `node scripts/archive-test.cjs` exercises the migration in PGlite. It checks attribution, actor reset, omission of comment text, duplicate reference insertion and rollback on a rejected unlink audit.
- `npx vitest run lib/tasks/__tests__/aufgaben-06{a,b,d}-*.test.ts` covers comments, mentions and document references. All 194 checks passed across 11 suites. Service tests mock the transaction client.
- Separately, the 06C comment notification suite flagged two preference assertions. Track those with CR080. This evidence covers neither a full application build nor authenticated STAGE verification.

## Goal and strategy history, 29 December 2026

Strategy and goal changes, including existing document references, bind the signed-in actor inside the write transaction. A skipped relation insert creates no history. A partial goal edit retains omitted fields. Deletion requires an open goal and successful audit. Closed goal tasks reject ordinary editing and require explicit reopening with a reason.

On the local draft, the migration rehearsal and 246 focused Vitest checks in 16 suites passed. Another 31 tests passed in four integration suites using synthetic data and a local PGlite database initialized from the repository migrations. These covered the connected development workflow, goal references, goal PUT metrics and live strategic API permissions. The reopen test checks the actor, reason, replay, impersonation and denial of ordinary edits. The PostgreSQL driver warned about concurrent queries on one client during the run.

TypeScript passed for the changed production modules and their imports. Two full type-check attempts exited 137 in this environment. Full build, a separate PostgreSQL concurrency check, migration review and authenticated STAGE desktop and mobile verification remain release gates. No hosted migration was run. Direct uploads remain disabled.

## Closed ancestors and accurate history · 29 December 2026

The migration now checks the parent task chain, goal and strategy for relation edits and ordering. An otherwise editable cancelled child must stay read-only until its enclosing record is reopened. Existing document links survive the lock. Task moves cannot introduce a self-reference or a cycle. Relation history runs after a successful row change so ignored duplicates leave no entry and an upsert records one action.

- In `node scripts/archive-test.cjs`, all 24 previously permitted writes under closed ancestors are now rejected. Eight checks per ancestor cover comments, mentions, linking, unlinking, assignment, followers, backlog and sorting. Reopening restores edits and records the actor and reason. Ordinary tasks remain outside the archive. Duplicate insert and upsert tests cover assignees, followers, metrics and organisation assignments.
- The connected workflow, goal references, goal PUT metrics and live strategic API permissions suites passed again (31 tests, 372 local migrations).
- A local integration copy with #1183 at fa2497f applied 373 migrations. All 24 tests passed across the goal PUT, recipient resolution, notification producer and local combined fixture suites. The combined fixture used real Prisma writes with synthetic users and mocked access boundaries. A new assignment raised the persisted unread count from two to three, stale or closed edits added nothing, and a delivery write failure rolled back assignment and history. A cancelled task accepted comments only after its goal was reopened. No external channel was used.

PGlite socket reuse initially desynchronised after intentional database errors. The passing integration runs used fresh single-use connections in the local harness. The driver also warned about concurrent queries. Recheck with independent PostgreSQL connections before release. This changes no roles or permissions. Test existing records, tenant and role boundaries, and signed-in web and native clients on STAGE. No hosted migration or release.

## Reopening after an access change · 29 December 2026

A successful page or task workspace check may be stale by the time someone confirms reopening. The write now checks the effective account, exact active membership, current management permission and Vereinsleitung access again inside the serializable transaction. A platform-only administrator must still hold the permission on an active club. A restricted goal must still be visible, and a scoped task still requires management of a current unit. Rejected attempts leave the item closed and produce no false REOPENED event. An authorised retry must produce exactly one event with the actor and reason.

- Six account, membership, role and denial cases failed before the first fix. Revoking a restricted goal audience exposed a separate failure. Tests now also withdraw the scoped task role between the workspace check and the mutation, then restore it and verify the audit entry.
- Node 24.24.0, local PGlite with 372 migrations and single-use connections. The connected workflow, target documents, goal metrics and strategic API suites passed 49 tests across five files. The metrics rollback test intentionally provokes a foreign-key error. The driver warned about concurrent queries on one connection.
- Nine unit suites passed 80 tests. Updated two stale task fixtures to model active responsible accounts and the transaction actor, with an assertion for actor propagation. Scoped TypeScript and ESLint passed. The archive requires independent PostgreSQL concurrency testing and signed-in role, hierarchy, document and device checks before release.
- Local timing compared the old and new task action on equivalent completed tasks. Alternating order, two warmups and 12 measured actions per version per run, with exactly one event verified per action. Median times were 437 and 433.5 ms during a concurrent check, then 314.5 and 331 ms in isolation. The slowest revised action was 904 ms in the first run and 413 ms in isolation. This measures server calls on a small disposable fixture. Production latency, UI feedback and performance acceptance remain unverified.

## Archived goal documents · 29 December 2026

The link picker and link requests now return a private HTTP 409 for a closed goal or a goal in a closed strategy. The write transaction repeats the check. A duplicate request used to return success because an existing reference skipped insertion and its trigger. Authorised reads continue using the exact linked version and the existing scan and access gates. No direct upload or reference migration.

Three new assertions failed on cd8cb95. With the fix, 43 route and integration tests passed across three suites after 372 disposable migrations. This covers closure, a cancelled child of a closed strategy, a second document and retrying a duplicate link. Stored references and audit counts stayed intact on refusal.

The combined local fixture with #1179 at 96314f7, #1188 at e6c219e and #1200 at 1fd28e6 passed 41 tests across six suites. It closed the goal after linking and verified private delivery, redaction during rescanning and denial after removal of the last personal grant. The stored reference survived. Strategic context and storage were simulated. Totals overlap. Signed-in clients, real storage and independent PostgreSQL remain open.

## Read-only detail pages · 29 December 2026

A closed strategy also locks its goals, including cancelled goals. A task becomes read-only if its strategy, goal or parent task closes. Reopening the parent restores normal permission checks and leaves child statuses intact. Direct goal edit bookmarks return to the detail page while locked. Only a visible, independently closed item can show the reopening form. A reason consisting only of spaces cannot be submitted.

The task read checks the chain in one tenant-scoped query after task authorization. It returns one boolean and no parent identity or title. Missing, cyclic or unresolved task ancestry is treated as read-only. The goal read selects at most one closed link and returns a boolean. The database triggers remain authoritative for writes.

If closure happens while a user searches for or links a document, the picker closes and explains the read-only state. Previously linked documents remain available through existing checks. A successful link now leaves its confirmation visible after the picker closes. A change of goal or management rights resets the panel and cancels its outstanding reads. No upload controls or new grants.

- All three inherited-lock cases failed on 3d655d8. The revised connected workflow and goal document suites passed 35 tests with 372 migrations on disposable PGlite. Each case checked blocked edits, denied child reopening, restoration after parent reopening and no false child history.
- Nine route, component and workspace suites passed 102 tests. This includes direct edit bookmarks, whitespace-only reasons, lost permissions, cancellation of pending searches, exact version linking and lock responses during both search and save. The task registry fixture now checks every schema context and models the current workspace lookups.
- Alternating 14 local reads per version after two warmups, the goal median went from 10 to 9.5 ms and the task workspace median from 138.5 to 124.5 ms. Maximum revised times were 19 and 165 ms. These small synthetic fixtures do not establish live latency. Verify signed-in roles, themes, devices, and independent PostgreSQL concurrency before release.
