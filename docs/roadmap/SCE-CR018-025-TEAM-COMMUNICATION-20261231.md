# CR018 / CR025 — team communication workspace (STAGE candidate)

Target: `docs/design/targets/CR018/team-communication-v1.webp`.

- Team announcement/alert drafts are saved and reopened by the author, scoped to tenant, team, sender and exact revision. No dispatch or recipient snapshots are created by a save.
- Corrects the previously faulty player exclusion (which removed the entire team) and trainer/staff selection: both now resolve actual current-season trainer allocations, never a union of the team and a tenant-wide role. 
- Canonical audience presets show actual deduplicated eligible account counts, including guardian-substitution counts; no recipient IDs exposed. Local publishing requires the saved revision and confirmed count; canonical dispatch recalculates recipients.
- Private document metadata and deep links are shown only with the separate document permission. Existing document detail/download routes remain authoritative.
- STAGE acceptance stays draft-only; publication and external delivery remain blocked server-side. No new service, migration, paid integration or production change.
- Functional/security candidate verification: new exact tests and signed-in disposable PostgreSQL browser workflow across six viewport widths. Evidence pending CI.
- Known evaluation gaps: independent 9.5/10 and pixel-level target match not verified; no organizational target-group management, native composer, or attachment-sharing expansion in this increment. The existing group settings and delivery safety remain unchanged. No final acceptance or PROD release asserted.
