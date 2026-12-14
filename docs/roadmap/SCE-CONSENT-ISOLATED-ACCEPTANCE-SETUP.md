# Isolated consent acceptance — approval package

Status: 15 December 2026.

## Prepared and verified

- Repository: Clipse078/sportclubevo-webapp; draft PR #1044; existing feature/clubcorner-consent branch.
- The 12 GB TypeScript heap correction deployed successfully. Full type checking remains enabled.
- CI validated the pinned STAGE baseline d3f334363561fef85a876c890fbef88d6c648eae and all nine feature migrations together, producing 337 tables in a disposable transaction that was rolled back.
- Validated baseline DDL SHA-256: 8a9d38f988ecc791069d7ef42fe9b6342a1085cc1b254d074b2576cebb6cdbb1. The exported content was independently checked against this hash.
- Existing acceptance project: sportclubevo-acceptance, crimson-wave-79566060.
- New branch: sce-consent-acceptance-20261215, br-silent-truth-b21et4s2.
- New database: sce_consent_acceptance_20261215. Read-only verification after the rejected schema operation confirmed zero public tables.
- Restricted runtime role: sce_consent_runtime_20261215. Verified no superuser, role-creation, database-creation, replication or neon_superuser membership.
- Dedicated SCE_CONSENT_DATABASE_URL and client isolate public tests from the signed-in application's existing DATABASE_URL.
- Two fictional fixture identities are prepared: Sam Beispiel and Alex Beispiel. The responder address uses the reserved .invalid suffix. Demo wording explicitly states no consent is created for a real person.
- Private connection and test keys are prepared outside source control. They are not included in this document.

## Exact approval requested

1. Install the validated 337-table schema/migration chain in the new empty database on the branch above, then create the two fictional fixtures, demo-only template/policy and a test invitation.
2. Store seven branch-scoped environment variables in Vercel project sportclubevo-webapp-stage, Preview only, feature/clubcorner-consent only:
   SCE_CONSENT_SYNTHETIC_ENABLED, SCE_CONSENT_DATABASE_URL, SCE_CONSENT_SYNTHETIC_TARGET, SCE_CONSENT_CODE_SECRET, SCE_CONSENT_SYNTHETIC_INBOX_KEY, SCE_CONSENT_SIGNING_PRIVATE_KEY and SCE_CONSENT_VERIFICATION_KEYS.
   This transmits the restricted test connection and generated test code/inbox/signing keys to Vercel so that the preview can access the isolated database and seal test receipts.
3. Run synthetic deployed acceptance: private encrypted inbox, email code/session, declaration and review holds, separate choices, verifiable receipt and exact retry. Record actual results.

The setup does not enable live-member collection, outbound email or production rollout. It does not replace the main application database setting. Existing databases and real member records are outside this approval.

## Why approval is pending

Automatic approval review rejected the hosted schema installation because the user had not explicitly authorised that exact persistent database mutation. It was not retried by another tool or split into smaller calls. The database remains empty. The remaining hosted installation and Vercel secret transmission await explicit user approval.

## Browser evidence

The deployed public entry removed the synthetic invitation fragment and returned Link nicht verfügbar while collection was disabled. The declaration preview showed nine initially unselected purposes. Browser geometry exposed a 19.5 px name input; the field update applies the canonical fca-input/fca-label foundation, a 48 px control minimum and clear field/group spacing to name and code inputs. Its new deployment still needs responsive verification. No 9.5/10 quality or performance score is claimed.
