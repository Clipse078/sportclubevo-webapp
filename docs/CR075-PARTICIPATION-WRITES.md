# CR075 · Personal participation writes

Draft based on STAGE 37713ee. The participation endpoint and personal Aufgaben action derive the source from the signed-in actor. Both use the existing exact membership and canonical validation. No navigation change, new grant, policy change, schema migration or native activation.

## Transaction boundary

1. Lock the existing scope rows for the account, subject, team, roster, season, relevant guardian relationship and event. A configured safeguarding policy is locked separately.
2. Recheck the actor, current account, roster, time and publication through the same transaction. Match the original response tenant, person, team season, event kind and identifiers on update. Recheck in a fresh transaction on an insert conflict.
3. Emit the existing audit and dashboard effects after commit. A denied write must leave the response intact.

## Local evidence

Scoped production TypeScript and ESLint passed. Vitest passed 207 of 208 checks in the first combined run, including stale scope, insert and update rollback, side effects and wrong-team rejection. The failing Aufgaben test lacked a tenant timezone fixture. After adding that fixture and verifying that a submitted tenant ID cannot override the signed-in tenant, all four tests in the file passed. The executor disconnected during the broader rerun and timing measurement.

## Open checks

PGlite uses one session. Use two independent PostgreSQL sessions to verify membership, relationship and roster revocation, publication withdrawal, policy replacement and first policy creation. A missing policy has no row to lock. Verify independent guardian authority and trainer permissions separately. Measure warm response times against the 300 ms server and one-second end-to-end budgets on signed-in desktop and mobile. No rollout until these checks pass.
