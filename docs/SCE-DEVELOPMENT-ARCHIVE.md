# Vereinsentwicklung archive

Deploy the SQL migration before enabling the code. Never apply this draft directly to production. Rehearse on an isolated database with the actual schema, validate trigger coverage, and take a recovery point before rollout.

Closed strategies, goals and target tasks retain their identity, progress, links and dates. Closure is explicit. Resolve open children first. To reopen, start with the highest closed parent and supply a reason on each record. The action requires the matching management permission and record visibility. It checks for a journal entry before commit. Existing closed records have no fabricated historical events.

The database rejects edits to locked rows and related records. Lifecycle entries store field names, status and reason rather than document or comment contents. Operations without actor context or a matching transaction audit show Ohne Benutzerangabe. Confirm actor coverage and retention policy, including user deletion, before rollout. Verify rank initialisation with existing closed siblings.

Run node scripts/archive-test.cjs against the bundled PGlite dependency. This fixture tests triggers in isolation. Also verify tenant isolation, permissions, concurrent edits, active and backlog ordering, archive search, summary counts and reopening on desktop and mobile in STAGE. Check protected and unauthorised links. Include goals with cancelled children, nested tasks and legacy records. Confirm no change to unrelated tasks. Use the previous release with a reviewed trigger rollback if necessary, retaining all audit entries.

A draft or paused goal blocks strategy closure. A cancelled goal can remain cancelled, but its unfinished target tasks still block closure. After closure, reopen the strategy before reactivating the goal or adding work. No existing status is rewritten by this migration.
