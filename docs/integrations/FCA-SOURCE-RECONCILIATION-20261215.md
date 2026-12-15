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

The current reviewed-graph builder rejects any unresolved player group. Optional missing contact data also contributes to review blockers. No reviewed partial-import/held-exception path has yet been implemented, so the 680 contact-bearing records are not a claim that 680 invitations are ready.

The two-file action still uses clubcornerAcceptancePolicy, which only enables an explicitly bound isolated Preview/test database. A separately verified live execution adapter is required; changing deployment or merging the branch does not enable production import. A distinct configured Clubcorner source namespace is also required; the SFV API club ID is not interchangeable with a Clubcorner club number.

## Next work

1. Create a private record-level exception review from the source exports, with the 22 unmatched player groups, 44 missing-contact records and 50 unnamed guardian-contact cases; include only necessary fields and no national-ID data.
2. Implement explicit reviewed treatment of held records/relationships and unmatched player groups, preserving source provenance and digest-bound confirmation. Do not silently drop them or import unrelated identities.
3. Complete canonical self-responder/guardian mapping and current-tenant team/role/membership review.
4. Implement and test the live import adapter, kept disabled until exact tenant/source/database bindings and remaining release gates are verified.
5. Complete live policy/provider read permissions, key lifecycle/purge and deployed workflow/performance acceptance before merge/promotion/invitations.

## Verification and execution status

All three workflows passed for c4874417: import verification (including PostgreSQL), design governance and route lifecycle governance. This documentation-only update does not claim new runtime verification.

The local workspace became unavailable after the aggregate source analysis completed. Record-level artifact generation and further local implementation/testing are blocked until it reconnects; no exception workbook has been created. GitHub work and the green integration revision remain available.

No real member import, email, live settings, shared migration, STAGE merge or production promotion was performed.
