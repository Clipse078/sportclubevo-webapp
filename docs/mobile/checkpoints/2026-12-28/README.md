# Immutable SportClubEvo native engineering checkpoints — 28 Dec 2026

Preserved at the product owner's request in draft PR #1165. The files in this directory are exact, unmodified source snapshots, proposed Git patches, tests, roadmap, research, and design concepts from the former independent mobile-app workstream. They are for source recovery and review, not a deployment package. The PNG was renamed for portable paths; its bytes are unchanged. Verify integrity from this directory with `sha256sum -c SHA256SUMS`. Do not execute historical HTML or apply unreviewed patches in a deployment checkout.

## Current source recovery order

1. `SCE-Shared-Contract.patch` (10:36 CET): newest available full Git patch, including the proposed `apps/mobile` client source, test files, shared contract, delivery/impact tooling, and backend route proposals; source bytes preserved, not applied.
2. `SCE-Shared-Delivery.patch` (10:33 CET): previous full proposal, preserved for comparison.
3. `SCE-Mobile-Scoped-Review.zip` (10:24 CET; 10:25 handoff): previous verified standalone mobile source package. Independently retested with 58/58 simulated cases and all 3 proposed routes type-checked in a detached local checkout, not deployed.
4. Earlier `SCE-Mobile-Continuity.zip`, `SCE-Mobile-Readiness.zip`, `SCE-Native-Calendar.zip`, `SCE-Native-Datenschutz.zip`, `SCE-Native-Scoped.zip`, and `SCE-Native-Stage.zip` preserve prior work. Verify SHA before using a revision.

`ROADMAP.md`, the two HTML design studies, competitor research, and the mobile design concept are reference artifacts. The latter was originally “Elegante Sportclub-App für Fußball und Volleyball.png”. All were saved by the mobile workstream. The newest patch additionally existed in the Library root rather than the mobile folder and is included here.

The old chat scheduler was paused and owner requested its final stop/hand-off; a newer unsaved checkpoint or active goal is not yet ruled out. This is the latest *available* saved source, not a claim that every last working-tree modification was received. Never silently overwrite old work or activate the proposed backend routes. The current SCE source-of-truth, exact current team-season and permission rules take precedence. No mobile endpoint, app build, dependency installation, release, grants or external actions were performed by this preservation commit. To continue, inspect diffs against the actual webapp feature head and test the native source in an isolated local checkout; stage `apps/mobile` and backend change slices only after review, with independently enforced build/test gates. Do not patch the whole repository as one transaction.

See [consolidated handoff](../../../roadmap/SCE-WEB-NATIVE-HANDOFF-20261228.md) and [CR register](../../../roadmap/SCE-CHANGE-REQUEST-REGISTER.md). Add all subsequent verified app source development to Git, not only Library ZIPs; maintain explicit mobile compatibility and test evidence on each relevant CR.
