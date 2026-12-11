# Sponsoring integration handoff

The integration combines organisations and contacts ([PR #1034](https://github.com/Clipse078/sportclubevo-webapp/pull/1034)), contracts ([PR #1035](https://github.com/Clipse078/sportclubevo-webapp/pull/1035)) and internal comments and mentions ([PR #1037](https://github.com/Clipse078/sportclubevo-webapp/pull/1037)). The source branch tips were f18c94bc, e01889ca and 9019e1b9, with STAGE at f9ab75c7. The two sibling branches combined cleanly in the isolated worktree.

Regenerated the route registry to include the two sponsor contract endpoints. Contract invoicing, benefits and automatic reminders remain future scope.

## Automated evidence

- Combined Prisma schema validation and client generation passed. Both sponsoring migrations applied to a disposable PostgreSQL instance created from the full STAGE schema.
- 61 tests passed across seven sponsor and communication suites. Focused strict TypeScript passed after adding the Vitest matcher type import. The two affected page tests and changed-file lint also passed.
- Design-system governance passed. The route inventory check and all 44 route-governance tests passed using LF worktree text and a longer local timeout. The first run encountered Windows line-ending comparisons and five-second timeouts.

## Release handoff

The initial integration was verified locally. The original PRs and branch heads are unchanged. Before release, verify the integrated Preview on its own revision, verify the intended STAGE migration plan and complete manual UAT for organisation/contact creation, contract save and reload, and internal comments and mentions. No shared migration, merge or deployment was performed.

## Sponsor logos

Managers can drop one PNG, JPEG or WebP file up to 2 MB on the organisation detail page or choose it via the file picker. Sponsor viewers can see the saved logo. The upload checks active tenant ownership and sponsoring manage access before writing to the existing public logo storage. A failed concurrent replacement discards the losing upload and leaves the saved logo intact.

The additional migration 20261211210000 adds a nullable logoUrl to existing sponsor organisations. It passed against disposable PostgreSQL with an existing sponsor row. The upload and drag-and-drop suites passed seven tests. The route registry includes the new endpoint. A shared STAGE migration and live Blob validation are pending before manual upload UAT.

The combined logo revision passed 68 focused tests, strict TypeScript for affected files, Prisma validation and generation, route inventory and design-system governance.
