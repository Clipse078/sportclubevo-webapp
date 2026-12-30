# Vereinsentwicklung & Sitzungen release candidate
Status: **draft, not deployed**. Parent: STAGE 295faa927c93cf62e6fd34af11fb91c1bcdb3461. CR080 remains live, PROD unchanged.

- CR002/007/008: scope-safe hierarchy and phase boards, task navigation retained, server counts and private stale row invalidation. Existing backlog and count verification remains necessary in the integrated candidate.
- CR010: allow direct parked-task status; validate canonical task identity, reject redirected or stale acknowledgements, keep notifications and dashboard invalidation after acknowledged writes only.
- CR011: meeting carry-forward applies the existing Copper Flow primary/secondary styles, aborts abandoned reads, suppresses duplicates and stale scope responses, reports actual created/linked/skipped counts.
- CR012: attendance update preserves participant role, checks previous status and validates the same participant's acknowledged status; no RSVP change.
- CR013: meeting timer state keyed by exact tenant/user/meeting, focus follows explicit topic navigation. Existing session recovery and dirty-note rules preserved.
- CR078: exact ID and version owner editing, narrow no-store assignment read, conflict or role loss blocks stale edits, tenant-specific active-person and exact acknowledgement. Legacy authoring contract retained.
- CR079: exact STAGE already has formatted goal description editor; verify same-goal persistence, cancellation, permissions, and desktop/mobile parity; not claiming new editor implementation in this patch.

Target references: existing versioned design gallery (CR002 unified tree, CR006 detail, CR013 meeting focus, CR078 assignment dialog). No new visual design invented. No migrations or new grants; no service or plan changes. Local isolated targeted checks: hierarchy 19, sprint 11, goal board 6, assignment dialog 3, strategy-owner DB 1, meeting focus and attendance DB 15 = 55 passed, across distinct suites. Local checkout dependencies overlaid from stage; not an exact full build. Signed-in real candidate tests, broader acceptance including parked/reopened count, assignment goal/task variants, formatted persistence and meeting workspace actions, independent baseline/performance, native impact and exact live STAGE evidence remain open. No QA ratings inferred. All remaining release gates apply.
