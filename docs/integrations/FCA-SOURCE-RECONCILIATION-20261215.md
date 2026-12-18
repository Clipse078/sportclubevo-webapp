# FCA source reconciliation — 15 December 2026

Read-only verification of the two supplied 14 December 2026 exports using the exact application parser and reconciler at c4874417e08313ed32b789b75f9a531283f4d87e. Both files parse successfully, including their Windows-1252 encoding. No raw records or contact details are included here.

## Verified counts

| Measure | Count |
|---|---:|
| Directory rows / distinct source PersonIDs | 724 / 724 |
| Player rows | 609 |
| Distinct player pass numbers | 582 |
| Pass numbers matched to directory records | 560 |
| Player rows covered by those matches | 587 |
| Unresolved player pass groups | 22 |
| Directory records with at least one usable email after both sources | 680 |
| Directory records without any usable email after both sources | 44 |
| Directory records with a guardian email | 429 |
| Records with guardian email but no matching guardian name in the same source slot | 50 |
| Records with at least one active source-role flag | 654 |
| Records with no active source-role flag | 70 |

The 609 player rows are not 609 additional people. They contain 582 distinct pass numbers; 27 extra rows are covered by repeated assignments for matched players. The union of human identities is not established by summing the files.

## Reconciliation exceptions

All 22 unresolved pass groups are unmatched under the current exact normalized first-name/surname/birthdate rule. Additional read-only checks found no exact-name candidate and no unique same-birthdate plus surname/first-name candidate. This does not prove they are new FCA members or authorize creating profiles, memberships or rights. Keep them separate until their source/membership is reviewed.

All 44 records lacking email have at least one active source-role flag. The player export recovers no email for these 44. They should not receive an invitation until a usable contact is supplied. This does not mean every imported address needs recollection: supplied valid addresses remain the intended parent/guardian contacts per Michael's instruction.

Fifty directory records have a guardian email without a name available in the same source slot after reconciliation; 44 of those have active source-role flags. Do not invent a guardian name or merge identities solely by shared mailbox. Targeted relationship/name review is required.

No invalid nonblank email values were found in the inspected fields. No conflicting primary/business/same-slot guardian emails were found across matched source records. These source-level results do not establish canonical SCE identity, guardian authority or invitation eligibility.

Source-role flags describe export roles; they are not a canonical person/account active-status decision. Do not deactivate the 70 records or infer membership type from those flags.

## Source fingerprints

- Directory SHA-256: 9686ec30b94604ad964f4706d810f693fd032b4d33c4a3034a9ad467ac03763d
- Player SHA-256: 31200b58fa804229d031797f1d339e63a5c8ecd4fdd8c3c59d21adbde502d59a

## Confirmed import blockers

Without explicit holding, the reviewed-graph builder rejects any unresolved player group. Optional missing contact data also contributes to review blockers. An explicitly reviewed partial-import path now holds whole unresolved people and unmatched player groups, stores source references/reasons and fingerprints with the completed import, and imports only the remaining reviewed records. This code is unactivated and awaits new PostgreSQL/deployed acceptance. The 680 contact-bearing records are not a claim that 680 invitations are ready.

The two-file action now uses clubcornerExecutionPolicy. It preserves the isolated Preview/test adapter and adds a separately disabled live adapter with exact tenant/database/source fingerprints and an explicit approval reference. Changing deployment or merging does not enable import. A distinct configured Clubcorner source namespace is required; the SFV API club ID is not interchangeable with a Clubcorner club number. See SCE-CLUBCORNER-LIVE-EXECUTION.md.

## Next work

1. Completed: private record-level HTML review saved to the user's Library, containing the 22 unmatched player groups, 44 missing-contact records and 50 unnamed guardian-contact cases. Necessary fields only; no national-ID data. No decisions have been applied.
2. Implemented explicit whole-record holds with source provenance and digest-bound confirmation. New SQL/deployed checks, dedicated resolution UI and changed-subset replay recovery remain open. Do not silently drop records or import unrelated identities.
3. Complete canonical self-responder/guardian mapping and current-tenant team/role/membership review.
4. Implemented and tested: live import adapter. Keep disabled until exact tenant/source/database bindings and remaining release gates are verified.
5. Complete live policy/provider read permissions, key lifecycle/purge and deployed workflow/performance acceptance before merge/promotion/invitations.

## Verification and execution status

All three workflows passed for c4874417: import verification (including PostgreSQL), design governance and route lifecycle governance. This documentation-only update does not claim new runtime verification.

The workspace reconnected. A private HTML exception review was generated and saved, with counts validated against the original parser output. The live execution adapter passes 18 focused native policy/execution checks; 10 action checks and focused ESLint pass. Current-head CI and deployed acceptance remain pending. No exception decisions were applied.

No real member import, email, live settings, shared migration, STAGE merge or production promotion was performed.
