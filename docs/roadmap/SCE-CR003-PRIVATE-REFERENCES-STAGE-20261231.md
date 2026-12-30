# CR003 — Private references across strategy, goals and tasks

Status as of 31 Dec 2026 00:53 CET: **merged, deployment verification pending; not counted as live**.

- [PR #1236](https://github.com/Clipse078/sportclubevo-webapp/pull/1236), exact candidate `5858138729f216f77897fbd312e804d2b7623b91`, integrated base `2d61d65db37ba263f303ddefb27e89dca74106ac`, STAGE merge `adc2bd1a69d8a23dea74f30128b32e6d0430b8ee`.
- [Exact integrated QA 52864417286](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52864417286): typecheck, build, 77/77 focused (including eight migrated PGlite cases), 3/3 additional guarded real PostgreSQL cases, actual login and three-level pinned private download, scan/ACL revocation and relationship-only unlink in desktop 1440 and mobile 390. [Screenshot evidence 18288795855](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52864417286/artifacts/18288795855). All route lifecycle, migration, design-system and performance safeguards succeeded.
- Real functionality: positive clean pinned version references; exact own-account membership at access, mutation and before stream disclosure; parent-bound download endpoints; goal-level unlink with audit and closure protection; private UI metadata masking. File bytes exercised via existing S3 adapter against an isolated loopback TLS fixture, not hosted storage.
- Automatic [STAGE deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/tnkCSYwjs5wVZTDMfK1sifYFyF2X) triggered by STAGE merge. Stable alias/runtime proof pending; Vercel connector team authorization returned 403 and user reauthorization requested. Public read-only fallback on a separate probe branch does not modify STAGE or PROD. No PROD promotion, FCA operational alias change, hosted storage, new service or direct uploads.

## Residual acceptance gates

STAGE evaluation only after exact functional/security and runtime gates. Independent 9.5/10 quality and target visual assessment, hosted signed-in performance, exhaustive role/device matrix and the separate direct upload release gate remain open. Concurrent ACL/scan changes after storage has already begun are not asserted to be completely race-free. No user-data or PROD testing.
