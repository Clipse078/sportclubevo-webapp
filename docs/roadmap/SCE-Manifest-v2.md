# SportClubEvo · Product appendix to the Tulip Digital standard

The [Tulip Digital Product, Design & Development Manifest](../TULIP-DIGITAL-MANIFEST.md) supersedes the universal text previously at this path. This stable link preserves existing references. Follow the parent standard and these additional SCE requirements together.

## Product identity and permissions

For SCE use shared Copper White tokens, Sunrise vector icons and labelled accessible toggles across desktop and mobile for **every independent Boolean selection and setting**, including multi-selection, row selection and explicit confirmations. Product-owner decision (31 December 2026): no user-facing checkboxes; migrate legacy checkbox surfaces when touched. Use canonical SwitchToggle, SwitchThumb or NativeSwitch with switch semantics. Preserve bulk selection, required/native form validation, keyboard and disabled state; consequential actions still require a separate commit. Preserve tenant branding. Keep consequential approvals explicit. Test keyboard focus, screen reader labels, zoom, contrast and reduced motion.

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


## Release cadence and evidence · 27 December 2026

Apply parent §11.1.1. The [release learning](../design/SCE-RELEASE-LEARNING-20261227.md) records the incident, research and operating proposal now incorporated into the manifest. Use existing free GitHub standard runners for strict complete build and wider affected-domain regression; do not treat the local compiler memory limit as a reason to weaken gates. Aim one or two coherent verified isolated STAGE releases per working day, not one per commit. Verify actual alias SHA and authenticated desktop/mobile, synthetic tenant and negative access cases. Separate PROD approval remains mandatory. No automatic hosted grants, messages or releases.

At each cycle verify running jobs / branch head / alias, record source, migration/cost evidence, exact candidate and actual acceptance status; include gaps and excluded dependencies (such as a scanner with no real clean-scan evidence). A rejected operation is not permission to retry indirectly. Use the approved isolated environment and explicit scope only; no newly paid capacity or live routing. Record evidence in the existing handoff and PR; no personal records or credentials.

## Mandatory CR target design and QA release gate

Owner approval: 29 December 2026. The [versioned target gallery](../design/targets/README.md) is the visual reference for all outstanding and new UI/UX CR implementations. Shared references may serve multiple CRs; record each applicable CR and exact image version. Preserve the written acceptance criteria, access policy, SCE style guide, accessibility and performance gates. Material deviations require Michael's approval. A diagram or mock-up is not runtime QA.

Before any feature candidate is deployed to STAGE, complete a [per-CR design and QA evidence record](../design/targets/QA-EVIDENCE-TEMPLATE.md) against the exact integrated candidate revision using a local or isolated preview with synthetic authorized and unauthorized roles. Record actual desktop and mobile screenshots, viewport/state, workflow outcomes, layout and accessibility, tenant/role checks, targeted regressions and relevant performance measurements. Native checks remain separate. A technical-only CR or documentation-only change must explicitly document why UI checks do not apply and show appropriate technical evidence. Missing or failed applicable checks, unresolved design deviations, or failed release gates block the STAGE deployment. After authorized STAGE deployment, verify the exact isolated alias/revision and repeat signed-in desktop/mobile smoke, scope and access checks. PROD remains separately approved.
