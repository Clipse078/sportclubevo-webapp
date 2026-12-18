# Explicit holds during reviewed member import

15 December 2026. Existing feature/clubcorner-consent, PR #1044. Parent revision 1cc2f438 passed all three workflows including disposable PostgreSQL. No shared migration or real import is included.

## Staff workflow

Holding is off by default. Choose “Offene Datensätze für später zurückstellen”, then recheck the preview. The server recomputes all open review reasons against the freshly authorized tenant snapshot. Whole directory people with any open reason are held; unresolved supplementary player groups are held separately. They do not become canonical profiles, memberships, relationships, assignments, logins or invitations. Ready records still require the existing explicit final confirmation and current transactional validation.

The preview and confirmation show separate included/held counts across the complete upload, not just the current 50-row page. File changes reset the choice; changing it invalidates confirmation. No included records means execution is blocked. Malformed choices, revoked permissions, foreign targets or canonical transaction issues remain blockers, not reasons to bypass validation.

## Provenance and recovery

The server creates a closed, bounded manifest containing both original-byte SHA-256 values, total source-person count, held source PersonIDs with computed reasons and unresolved pass references/reasons. It contains no names, contacts, birthdates, national IDs or source rows. Included and held directory IDs must be disjoint and account for the entire directory. Duplicate or malformed references are rejected.

The new manifest participates in the graph-v4 fingerprint and existing fresh review digest. Editing even a held source record invalidates confirmation. Legacy imports without a manifest retain graph-v3 fingerprints and replay behavior. Only guardian drafts used by included records reach persistence.

The completed transaction stores the manifest in the existing protected ClubcornerImportRun.summaryJson with actor/time and confirmation digest. No schema change is needed. The history projection returns hold counts only under existing import/audit permissions. Keep the original exports: later resolve the relevant source, person, membership, team or guardian choices and reupload for a fresh review. This is not automatic release of held records. The protected held-reference viewer and exact original-request recovery are now implemented; see SCE-CLUBCORNER-HELD-RECOVERY.md. Operator decisions and fresh reviewed reupload remain required; historical holds are never automatically released.

## Verification

Local: full Clubcorner suite 60/60 passed; additional history privacy case passed; 18 native execution/policy checks pass. Focused import/consent TypeScript (8 GB Node heap) and changed-file ESLint pass. Added a real PostgreSQL pipeline case asserting stale held-source rejection, no held canonical identity/profile, and durable manifest; this new SQL case awaits CI. UI automation verifies explicit opt-in, mandatory recheck, count feedback and reset on source replacement. These are local fixture checks; deployed responsive/visual acceptance is pending.

Performance budget for new manifest assembly/validation: at most 100 ms for 1,000 synthetic people and the full 750 KB upload bound; zero additional database reads. Local Windows / Node 26.13.0 micro-check: cold 18.49 ms, 30 warm repeats median 0.94 ms, p75 1.04 ms, worst 2.63 ms; 200 held people. This measures only the new CPU step, excludes authentication, parsing, database, network and browser work and has no before/after full-workflow baseline. Overall performance remains Unverified; no 9.5/10 or deployed quality claim.

Live settings remain disabled. No actual records were held/imported, no mail sent, no shared migration, STAGE merge or production promotion performed.
