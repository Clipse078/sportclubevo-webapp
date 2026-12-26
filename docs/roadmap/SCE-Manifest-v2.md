# SportClubEvo · Product appendix to the Tulip Digital standard

The [Tulip Digital Product, Design & Development Manifest](../TULIP-DIGITAL-MANIFEST.md) supersedes the universal text previously at this path. This stable link preserves existing references. Follow the parent standard and these additional SCE requirements together.

## Product identity and permissions

For SCE use shared Copper White tokens, Sunrise vector icons and labelled accessible toggles for binary settings across desktop and mobile. Preserve tenant branding. Keep consequential approvals explicit. Test keyboard focus, screen reader labels, zoom, contrast and reduced motion.

Keep the [webapp guide](../design/SCE-WEBAPP-STYLE-GUIDE.md), [access inventory](MODULE-ACCESS-REVIEW.md) and [performance checks](PERFORMANCE-MANIFEST.md) in scope. Preserve stricter gates. Review guests, members, guardians, staff, coaches, module managers, club and platform administrators, custom roles and service identities. Test club, team, season and case-level access separately. Membership alone never grants confidential case access.

## Example · moving a player

- Preview the effective season, old and new team and primary or secondary assignment. Preserve unrelated assignments and existing club membership. A draft must have no effect on active teams.
- Test the player profile, both squads, coach access, attendance, match eligibility, guardian audiences, scheduled messages, counts, website preview, forms, equipment and fees. Remove obsolete rights at the effective time without removing legitimate independent grants.
- Refresh affected views and invalidate old cached access. Require separate decisions for billing, public display and marketing. Verify the old team loses unauthorised access and the new team gains only intended access. Check rollback and history.

## Environment separation · mandatory for SCE

| Control | STAGE | PROD |
| --- | --- | --- |
| Purpose | Integration, synthetic testing and UAT | Real club operations |
| SCE domain | stage.sportclubevo.com | fcallschwil.sportclubevo.com and separately verified live aliases |
| Data | Isolated STAGE database and fictional fixtures only | Production tenant data under live access policy |
| Credentials | STAGE-only identities, secrets and signing keys | Production-only identities, secrets and signing keys |
| Side effects | Capture or simulate outbound actions in isolation | Only explicitly authorised operational behaviour |
| Decision | Authorised test deployment and UAT | Separate explicit approval by Michael for the identified release |

- STAGE and PROD are the two persistent environments. Neither a branch name nor a provider label proves isolation. The legacy internal acceptance label may identify STAGE only after checking the current binding. Never restore a separate acceptance site or reuse the retired hostname as a workaround.
- Before any hosted operation verify account, project, environment ID, domain and aliases, deployment target, commit, database branch and database identity, tenant, storage, queues, caches, auth callbacks, cookies, webhooks, scheduled jobs and feature flags. Require positive identification of the intended target. Fail closed on ambiguity. If a STAGE action could affect a live alias, stop that action and continue offline. [7, 8]
- Never use live credentials, personal data copies or a shared writable production database for testing. Use schema-only or disposable local fixtures where authorised. STAGE must block real email, SMS, payment, banking, advertising, sponsor delivery and website publication at the service boundary, including retries and background workers. Verify the blocks with synthetic tests. Use separate sessions and a visible environment marker.
- Compare settings by key and purpose without revealing values. Document intentional differences and test missing settings. Do not silently fall back to PROD. No new paid services, general build overrides or permissions changes without authorisation.
- Record the live alias and build before and after a STAGE deployment using authorised metadata. No PROD traffic or writes solely to test STAGE. A successful STAGE release, merge, elapsed deadline or UAT approval never authorises PROD.

Michael is the release owner for SCE. A documentation change grants no deployment permission.
