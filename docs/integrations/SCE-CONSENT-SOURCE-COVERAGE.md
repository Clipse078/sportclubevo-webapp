# Offline contact coverage before a consent campaign

Run in the repository with Node 24.24+ and the installed application dependencies.

```sh
node scripts/consent/inspect-clubcorner-source.mjs members.csv players.csv 2027-01-01
node --test scripts/consent/inspect-clubcorner-source.node-check.mjs
```

Supply a matching pair of original Clubcorner exports and the planned review date. Keep member files outside the repository. Use synthetic examples in tests. The command reads the files locally and returns counts only. It does not open a database connection, submit an import or contact a provider. Exit code zero means the report was computed. It grants no approval.

## Reading the report

- `byAge` uses date of birth on the supplied day. Before 18, only the two guardian email slots count for the age check. From 18, only the member’s private and business slots count. Unknown or future birth dates need review. This is a contact coverage heuristic. Verify authority and current associations independently.
- `allMemberMailboxes` includes the four member fields. `combinedSourceMailboxes` also includes emails from uniquely reconciled player rows. `ageRelevantMailboxes` uses the member fields only. Additional player-only contacts are exceptions to investigate before any use.
- `personAddressPairs` counts each mailbox once per person. `shared` counts distinct addresses occurring for multiple people. Siblings need separate decisions. Do not infer a relationship from a shared address.
- Consent delivery normalises the domain casing but preserves the exact local part, including Unicode composition. Local-part case or canonically equivalent Unicode variants therefore remain distinct destination identities. `caseVariantSubjects` and `unicodeVariantSubjects` flag possible source aliases without merging them; the age-relevant variants are reported separately.
- `unresolved` counts distinct pass numbers by reason. Review ambiguous, missing or unmatched identities at source. These counts can overlap with contact exceptions. Do not add them to the number of people missing an email.

Owner decision, 22 December 2026: the already-supplied CSV pair is the authoritative snapshot. No fresh ClubCorner export, external login/API check or independent verification of source facts is a prerequisite for the software release. The existing aggregate check may be re-run on the accepted files if necessary to verify SCE import integrity; compare accepted source provenance, the authorised import and reviewed recipient bindings before any future queue preparation. Individual unmatched, ambiguous, missing or ineligible routes remain held, not silently corrected or granted authority. Request a new CSV only for actual membership/contact changes or a separately authorized update. Keep preparation and all member sending disabled until the approved template, authority policy, provider access, retention decisions and applicable release/activation checks are in place.
