# SCE-CD-02 — Meetings 2.0: Meeting Workspace

**Package ID:** SCE-CD-02 (maps to architecture baseline **CD-02** — meeting sub-entity UI)  
**Branch:** `cursor/sce-cd-02-meetings-workspace-52b1`  
**Target:** STAGE

## Organizer approval · 12 December 2026

Use the proposal filter in Teilnehmer, compare starts and confirm an exact proposal. Preserve club visibility and duration, reset replies after a move and notify previously invited accounts. See [calendar release checks](proposals/INVITATION-REPLIES.md). Local evidence includes 59 passing tests, scoped TypeScript, lint, design governance and responsive browser fixtures. Live provider verification remains open.

## Agenda and invitations · 12 December 2026

Create an item with a title, optional responsible person and optional minutes. Show photo or initials beside the owner and keep custom durations during edits. Display planned and remaining minutes, overruns and untimed items. Timer controls belong inside the expanded panel. Meeting organizers see replies and time suggestions on refresh separately from attendance. See [invitation decisions](proposals/INVITATION-REPLIES.md).

## Participant workflow · 12 December 2026

Open the add form above the list. Keep selections on failure and append the participant returned by the server on success. Show status totals and localized attendance text in both access modes. Only managers can change attendance. The invitation action requires a planned meeting in the future at workspace opening and at least one invited participant. The send endpoint rechecks eligibility. Adding a participant never sends mail. The invited status is distinct from a delivery receipt.

## Delivered

- Full-page **Meeting Workspace** on `/vereinsleitung/meetings/[slug]` for DB-backed meetings
- Inline CRUD for agenda, participants, decisions, and actions via existing REST APIs
- Meeting header with lifecycle status, logistics, and link to metadata edit
- Template preview hardening: strategic entity context respects VL workspace access + visibility queries

### SCE-CD-02R1 (UAT corrections)

- **Creation UX:** full-page workflow at `/vereinsleitung/meetings/new` (list CTA uses page flow, not modal)
- **People pickers:** tenant-scoped `PeoplePicker` for participants, agenda/decision/action owners (`personId` / `ownerPersonId`)
- **Agenda duration:** optional `durationMin` per item + meeting `plannedDurationMin` with non-blocking overrun hint
- **Initiative linking:** optional `initiativeId` on agenda items with visibility-gated API validation

### SCE-CD-02R9 (closure, optional approvals & historical records)

- **Lifecycle:** explicit conduct / close / reopen; past meetings stay open until closed (not date-driven).
- **Protocol approval:** optional approvers + ALL/ONE/MAJORITY rules; `reviewStage` mapped to Protokollentwurf / Zur Freigabe / Genehmigt (distinct from Abgeschlossen).
- **Beschluss approval:** per-decision optional approval with durable votes and material-change invalidation.
- **Overview:** grouped list (upcoming, past open, completed, cancelled); printable protocol at `/vereinsleitung/meetings/[slug]/protokoll`.
- **Migration:** `20261112100000_sce_cd_02r9_meeting_closure_approvals`

### SCE-CD-02R6 (STAGE migration recovery & unsaved UX)

- **STAGE schema:** `20261111220000_sce_cd_02r5_meeting_carry_forward` on shared FC Allschwil STAGE Neon (`SCE_DATA_DATABASE_FINGERPRINT=acd3b37682911890`) via guarded `db:migrate:deploy-if-enabled` — not `db push`.
- **Unsaved prompt:** `SceUnsavedChangesDialog` — compact DS 2.0 white dialog (theme inherited on portalled overlay), canonical copy, two actions only.

### SCE-CD-02R2 (UAT readiness)

- **Navigation:** Club-Betrieb header resolves to operational **Helfereinsätze** (`/dashboard/helfereinsaetze`), not Sitzungen/Meetings or Material demo
- **Create-flow metadata:** Meetings documented as full-page canonical create (`SCE-DS-EX-DOM-006`); unused `CreateMeetingComposerDialog` removed

## Meeting authority & invitations (Phase E)

SportClubEvo remains the system of record. No Google Calendar / Outlook sync is implemented in this package. Existing communication templates and audience infrastructure can be reused for future invitation dispatch; **no automatic outbound invitations** are sent from workspace mutations or tests.

**Follow-on dependency (documented, not built):** optional calendar notification channel (COMM / calendar programmes) for RSVP links referencing meeting slug URLs.

## Tests

- `lib/communication/__tests__/sce-cd-02-template-preview-context.test.ts`
- `lib/meetings/__tests__/meeting-workspace-access.test.ts`
- Existing meeting API + visibility guard tests remain authoritative for tenant isolation
