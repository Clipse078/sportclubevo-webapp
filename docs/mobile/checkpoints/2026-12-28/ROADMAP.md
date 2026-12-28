# SportClubEvo Mobile | Development plan
28 December 2026 · Europe/Zurich · No new paid services

## Immediate work
The manual run began at 10:09. The time windows below are planning targets, not proof of continuous execution. Work can finish early or move forward while another item is blocked.

| Target | Deliverable | Evidence |
| --- | --- | --- |
| 10:09–10:15 | Resolve native dependencies | Official Expo SDK 55 version map checked. npm cannot resolve registry.npmjs.org. No cached Expo installation found. |
| 10:15–10:30 | Test startup and navigation | React 19.2 screen tests using local DOM host doubles cover login, calendar, actions and profile. |
| 10:30–10:45 | Test isolation and privacy | Simulate guardian removal, club switching, stale foreground data and a delayed response after revocation. |
| 10:45–11:00 | Release readiness | Repeat automated checks, verify the companion patch and save a source checkpoint. Native export stays blocked until dependencies install. |

## Engineering sequence
| Priority | Work | Exit condition |
| --- | --- | --- |
| P0 | Restore package access | Successful install with a reviewed lockfile. Verify Expo packages and export Android and iOS bundles locally. |
| P0 | Integrate webapp patch in isolated review branch | Check current STAGE changes for collisions. Run server type checks, migrations check and database tests with synthetic accounts. |
| P0 | Authorisation and privacy | Verify team and unit access on reads and writes. Test expired assignments, simultaneous replies, rotated sessions, privacy wording and server approval states. No private data visible on shared devices after logout. |
| P0 | Sign-in on iOS and Android | Verify cookie persistence, cold restart, foreground, tenant branding, failed login and logout on devices. Confirm STAGE does not expose production data. |
| P1 | Family and member experience | Validate linked people, RSVP state, deadlines, double bookings and day boundaries in the club timezone. |
| P1 | Staff actions | Trainers request participation. Equipment managers record task handovers. Coordinators review assigned moves. Confirm no sibling-team access. |
| P1 | Design acceptance | Test narrow screens, large type, dark mode, VoiceOver and TalkBack. Measure task success, wrong-recipient errors and perceived quality. 9.5/10 is a target. |
| P2 | Scoped inbox and push | Provide permission-aware content and revocation-safe deep links. Evaluate cost before any registration or external service. |
| P2 | Later club features | Inventory integration when the webapp has a real ledger, polls, campaigns, coach feedback and consent-aware media uploads. |
| Release | Pilot before production | Club-specific legal review, device QA and explicit release decision. No automatic production rollout. |

## Reporting
Report trigger and engineering start separately. A scheduled cycle does not establish continuous engineering. Report current blockers with evidence. The hourly trigger is separate from the webapp run.

