# Sponsoring integration handoff

The integration combines organisations and contacts ([PR #1034](https://github.com/Clipse078/sportclubevo-webapp/pull/1034)), contracts ([PR #1035](https://github.com/Clipse078/sportclubevo-webapp/pull/1035)) and internal comments and mentions ([PR #1037](https://github.com/Clipse078/sportclubevo-webapp/pull/1037)). The source branch tips were f18c94bc, e01889ca and 9019e1b9, with STAGE at f9ab75c7. The two sibling branches combined cleanly in the isolated worktree.

Regenerated the route registry to include the two sponsor contract endpoints. Contract invoicing, benefits and automatic reminders remain future scope.

## Automated evidence

- Combined Prisma schema validation and client generation passed. Both sponsoring migrations applied to a disposable PostgreSQL instance created from the full STAGE schema.
- 61 tests passed across seven sponsor and communication suites. Focused strict TypeScript passed after adding the Vitest matcher type import. The two affected page tests and changed-file lint also passed.
- Design-system governance passed. The route inventory check and all 44 route-governance tests passed using LF worktree text and a longer local timeout. The first run encountered Windows line-ending comparisons and five-second timeouts.

## Release handoff

This integration branch is local. The original PRs and branch heads are unchanged. Before release, obtain an integrated Preview on its own revision, verify the intended STAGE migration plan and complete manual UAT for organisation/contact creation, contract save and reload, and internal comments and mentions. No shared migration, merge or deployment was performed.
