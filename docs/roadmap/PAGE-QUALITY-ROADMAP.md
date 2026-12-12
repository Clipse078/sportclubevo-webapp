# SCE page quality roadmap · 12 December 2026

This is the current page-by-page work plan alongside the [v1 product roadmap](01-roadmap.md). The order below is a recommendation for the quality review. It does not change the agreed product milestones.

## Released to STAGE

[Personal account](PERSONAL-ACCOUNT.md) · [STAGE page](https://fcallschwil.sportclubevo.com/dashboard/account) · [commit d4eae0cfc](https://github.com/Clipse078/sportclubevo-webapp/commit/d4eae0cfc7990f956023edb6b2acc0d8378a77cc) · [Vercel deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/DhUpgEyoCA1mzLZxCPEngYY6Xq4c)

- Account-only release based on STAGE f1e342dc8. Profile photo, shared portrait, login email, password and preference changes shipped. Separate icon, invoice, branding and dashboard work remains on codex/sce-personal-dashboard.
- Prisma applied only 20261212140000_login_email_challenge to the verified STAGE endpoint. Status returned up to date. The five-column table was empty after creation. Historical database-only migrations were left untouched.
- 72 focused tests passed on the release. Design and route checks passed. A local PGlite test used the migration, real Prisma and account routes with a synthetic session and captured email. It checked wrong codes, confirmation, replay, password rotation, old credentials, reset cleanup and two audit records.
- Vercel Ready. The assigned domain returned a healthy database check. GET on the three account mutation endpoints returned 405. Signed-out Chromium redirected to login at 390 and 1280 px with no horizontal overflow.
- Live verification stays read-only. No test sign-in, delivery to real inboxes, credential changes or photo writes were performed. No owner sign-off recorded.

## Next review sequence

| Order | Scope | Exit criteria |
| --- | --- | --- |
| 1 | Account acceptance | Inspect the signed-in profile, avatar, security forms and notification controls without saving. Track real delivery, session renewal, club switching and persistence separately until a dedicated test is authorized. |
| 2 | Personal dashboard | Compare the actual STAGE page against DASH-01. Resolve nine pre-existing dashboard and sidebar test failures. Check day navigation, priorities, tasks and shortcuts with limited permissions, empty data and long names. |
| 3 | Shared design and branding | Reconcile the outstanding feature branch against the account release. Check icons, sign-in and recovery, branded emails, invoices and blue favicon independently. Preserve accessibility and existing sign-in behavior. |
| 4 | Calendar and tasks | Review daily planning and task completion from the dashboard through detail and back. Verify filtering, date context and keyboard use. |
| 5 | Remaining modules | Work through planning, people and teams, communication, documents, finance, sponsoring, club development, website, InfoBoard and administration against the route inventory. Follow the v1 roadmap for feature delivery. |

## Definition of done

Record each route, role, environment and revision. Inspect desktop and mobile, loading, empty, error and permission states. Score usability, visual hierarchy, accessibility and workflow completion before and after each change. Aim for at least 9.5/10 with evidence. Separate local ratings, automated tests, deployment status and owner approval. A successful build alone leaves acceptance open.
