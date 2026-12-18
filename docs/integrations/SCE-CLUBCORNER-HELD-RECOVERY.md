# Held import records and exact retry recovery

15 December 2026 · existing feature/clubcorner-consent / PR #1044. Parent 0c953671. No new schema or migration in this increment.

## Protected held-record view

Completed import history can now open a paginated held-record view under fresh import permission, active-tenant binding and people.audit.view. Each page returns at most 50 source PersonID/pass references and review reasons, together with original-file fingerprints. Names, addresses, birthdates, national IDs, emails and raw source rows are absent. Queries bind the exact tenant and completed graph run; malformed summaries fail closed. Loading happens only after staff requests it. Errors clear displayed rows and permit retry.

Staff must match these references to the retained original exports, correct contacts/relationships/teams/membership or source identities and reupload for a new preview and confirmation. The historical hold manifest stays unchanged: it describes what that particular import held. The view itself does not create, resolve or release people. Unmatched supplementary players are not silently assigned to a guessed member.

## Exact committed-request recovery

A successful import can create a guardian that changes subsequent canonical-name checks and therefore changes the automatically held subset on retry. The previous fingerprint could then fail to recognize an already committed operation.

New reviewed requests fingerprint both original byte arrays plus team, detail/guardian, role, contact-mode and hold choices. Read-only guardian search is excluded. Source bytes are bounded and policy-pinned after fresh tenant/import/organization authorization. On confirmation retry, recover a completed run only for the same actor, tenant, configured source namespace, confirmation digest and complete request fingerprint. This lookup precedes canonical re-inspection. Recovery returns persisted committed counts and performs no writes, guardian creation or import.

Changed files/choices, another reviewer/tenant/source, an unknown digest, malformed stored counts or ambiguous results cannot recover. They go through fresh review and existing stale-confirmation protection. New requests use graph-v5 fingerprints; internal callers omitting the new request field preserve graph-v3/v4 behavior. Old completed runs without the new metadata cannot use this new shortcut and require the existing legacy path or a fresh review. No live run needs retroactive metadata changes.

The existing completed import summary stores only the new request hash. No additional source/contact payload or token is retained. PostgreSQL coverage now retries a held-subset import after guardian creation and asserts unchanged people/run counts and retained held totals.

## Verification and budgets

Local: 71 unique Clubcorner UI/action/reader/recovery checks pass across the full 67-case suite plus two new UI and two new authorization cases; 18 native execution/policy checks pass. Focused TypeScript and changed-file lint pass. The new SQL replay assertions await CI. No shared database, real member data or email was changed.

Budget: denied reads perform zero protected lookups. Held details use one tenant/run lookup and return at most 50 rows; stored manifests are bounded to 2,000 people plus 12,000 player groups. Exact recovery uses one bounded completed-run lookup (at most two results), without canonical snapshot queries or mutations. Full server p95 <= 300 ms remains a target, not a measured result. Deployed responsive checks, baseline/final network/database timings and independent performance/quality scores remain Unverified.

Remaining: operator resolution of the private FCA exceptions, campaign approval lifecycle/recovery, exact live configuration/provider/key/purge, shared migration planning and deployed end-to-end acceptance. No actual held record was resolved/imported, no routing approval or mail sent, and no STAGE merge or production promotion performed.
