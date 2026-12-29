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
