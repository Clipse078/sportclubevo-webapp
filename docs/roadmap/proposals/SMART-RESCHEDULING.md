# Spielbetrieb · Termin verschieben

13 December 2026 · Priority request · Design proposal, local simulation only. Baseline 66fe7afe8. No tenant changes or provider connection.

[Open the offline prototype in a browser](SMART-RESCHEDULING.html)

## The decision

Give an organiser a short answer to “When can we still do this with the same people and facilities?” Start in Kalender, Spielbetrieb or Matchcenter from the activity's existing actions. Open one shared panel with the original booking pinned above suggestions. Keep manual date entry with the same checks. No separate scheduling module.

Proposed defaults for testing with organisers

- Interpret ±2 as hours around the original local **start**, with a separate nearby-day window of two days on either side. For Wednesday 18:30–20:00 consider Monday through Friday, starts 16:30–20:30, ends 18:00–22:00. Exclude elapsed options, enforce notice and closing rules including preparation and cleanup. Preserve duration. Include the original clock minute even for unusual starts. Exclude the unchanged booking.
- Try the booked facilities first. Show up to three distinct days and reveal additional times for each day on demand. Give a manual choice of same time, ±30, ±60 or ±120 minutes. Expand to 7 or 14 days with one tap. Offer equivalent facilities separately. Never silently relax essentials.
- First show everyone without a known conflict. Keep incomplete coverage explicit on every card, e.g. “16 ohne Konflikt · 2 unbekannt · Gegner offen”. For required people with missing data show “Rückfrage nötig”. Never present unknowns as confirmed. Offer an explicit filter for essential roles and a minimum turnout. For large events check actual invitees, avoid treating the whole club as mandatory by default.
- Show a reason and the best actionable trade-off, only when supported by comparing two candidates under the same constraints. “Freitag 19:30 statt 19:00 · zwei Konflikte weniger.” “Platz 2 hält die Anspielzeit.” “Garderobe 2 bis 18:00 belegt · frühester Start 18:45.” If no shared slot exists, name the limiting constraint, offer one safe relaxation and allow a non-binding time poll. If a facility is closed, never offer voting as a way to override it.
- On mobile use a list then a full-width detail view with back and preserved selection. Desktop uses list and evidence side by side. Optional expandable timeline grouped by people, pitch and rooms with buffers visible. Keep readable text labels, crest pairs, permission-safe avatars and keyboard controls. Announce refreshed result counts, keep focus stable and use no colour-only status.

## What changes for each activity

| Activity | Preserve and check | Action |
| --- | --- | --- |
| Training | Instance key, staff coverage, pitch share, rooms, adjacent training, youth time limits where configured | Move this occurrence only. Show next unchanged occurrence. |
| Club-managed match | Both teams, warm-up, setup, match, teardown, separate changing rooms, officials and travel | Coordinate guests first. Show home/away and both crests. Confirm change with existing authority. |
| Imported association match | Identical checks plus external authority | Prepare a proposal with alternatives. Keep official record read-only until authoritative update. No presumed association deadlines or submission API. |
| Tournament | Shift the whole programme and every relative sub-booking together, validate multiple pitches and rooms, no overlaps within the candidate | Block partial moves. Show failing sub-booking. Start with suggestions only where full validation is missing. |
| Club event | Organiser, required attendees, room capacity, equipment, setup and cleanup | Add a dedicated authorised club-event adapter before enabling save. |

## Research translated into product decisions

| Evidence | Decision for SCE |
| --- | --- |
| [Outlook Scheduling Assistant](https://support.microsoft.com/en-us/outlook/use-the-scheduling-assistant-and-room-finder-for-meetings-in-outlook?ad=us&rs=en-us&ui=en-us) and [Google Calendar](https://support.google.com/calendar/answer/16690875?hl=en) | Combine people and room availability. Display tentative, optional and required separately. Give an organiser exact evidence behind a recommendation. |
| [Graph findMeetingTimes](https://learn.microsoft.com/en-us/graph/api/user-findmeetingtimes?view=graph-rest-1.0) | Adopt constraints, reasons and explanations of empty results. A high average attendance score can hide the absence of the only qualified coach. Check non-substitutable roles first. |
| [Exchange room policies](https://learn.microsoft.com/exchange/recipients-in-exchange-online/manage-resource-mailboxes) and [Google room declines](https://support.google.com/calendar/answer/16107253?hl=en-US-u-mu-fahrenhe) | A free room may still require permission. Separate available, requested and booked. Recheck the room after a move. |
| [Spond availability](https://help.spond.com/app/en/articles/158923-availability-requests), [Spond poll](https://help.spond.com/app/en/articles/112748-poll-in-groups), [Outlook voting](https://support.microsoft.com/en-us/outlook/scheduling-poll-voting) and [Doodle](https://help.doodle.com/en/articles/9457343-how-does-the-if-need-be-group-poll-response-work) | Resolve uncertainty with two or three options and a deadline. Responses “Bevorzugt / Möglich / Nur wenn nötig / Nein”. Deduplicate voters. Never auto-book a winning poll. |
| [Google free/busy](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) and [Graph getSchedule](https://learn.microsoft.com/en-us/graph/outlook-get-free-busy-schedule) | Later opt-in read-only availability. Request minimal access, discard private event details and treat missing scopes, errors and stale responses as unknown. A calendar add link gives no read access. |
| [Recurring events](https://developers.google.com/workspace/calendar/api/guides/recurringevents) and [iTIP](https://datatracker.ietf.org/doc/html/rfc5546) | Preserve original occurrence identity. For organiser-managed invitations use the same UID, advance SEQUENCE and target RECURRENCE-ID as appropriate. Test clients separately. Standalone calendar copies can remain stale. |
| [WCAG 2.2](https://www.w3.org/TR/wcag/) | Provide a keyboard alternative to drag-and-drop, accessible status updates, focus visibility and reflow. Test with long club names and zoom. |

## Engineering plan

1. Add read-only suggestions beside [the current workflow](../../planning/SCE-PLANNER-UX-08-03-ACTIVITY-RESCHEDULING.md). Resolve authority in lib/planning-hub/planning-activity-rescheduling.ts and derive tenant, occurrence, invitees and resource scope server-side. Reuse PlanningHubActivityScheduleEditDialog and PlanningHubManipulationConfirm. First release covers single training and club-managed games. Keep imported records protected and add proposal storage separately.
2. Load busy intervals in bounded batches once per search, including prior-day overlaps, setup and travel. Avoid looping the single-person day query in lib/match-squad/person-activity-conflict-hints.ts or calling the validation route per slot. Deduplicate people holding several roles. Exclude only this occurrence's reservations. Apply lib/facilities/availability-service.ts semantics for closures, subdivisions, shares, capacity and simultaneous use. Enforce tenant isolation. Expose aggregate counts unless authorised. Never reveal private event titles or other clubs' participants.
3. Generate local 15-minute offsets in the tenant time zone, Europe/Zurich for this pilot. Skip nonexistent DST times, disambiguate repeated hours, compare half-open UTC intervals. For each candidate shift every linked interval by the actual time delta. Test required availability, substitutes, minimum turnout, resource combinations, opening hours and configured notice. Sort feasible options by coverage, optional clashes, original site, clock difference, day distance and then later day on ties. Return stable IDs, reasons, source freshness and schedule version. No hidden machine-learning score.
4. On review show before/after, who must reconfirm, any deadline changes and affected bookings. Re-authorise, check version, lock affected records consistently, revalidate conflicts and commit all changes atomically via the existing mutation layer. Retry safely with an idempotency key. On stale availability keep the original intact, explain what changed and refresh. Avoid temporary holds while browsing.
5. Preserve RSVP history, request fresh attendance for the new time and enforce deadlines before start. Cancel superseded reminders. Queue one deduplicated update after commit per intended recipient, including prior and new time, venue and response link. Track delivery retries independently. Follow [invitation replies](INVITATION-REPLIES.md). Keep poll, external approval, room confirmation and attendance as distinct states.

## Acceptance and rollout

- Synthetic demo covers five variants, fixed December dates, simulated conflicts and review only. Browser checks at widths 320, 390, 1440 and 3440 cover switching types, narrowing time, optional attendance, alternate site, expansion, selecting and closing review. No API, real availability, poll, save or dispatch in demo.
- Before Preview test exclusions at ±120 and ±135 minutes, midnight, DST, deadlines, role substitution, shared pitches, guest changing-room collision, tournament rollback, revoked access, stale data, two simultaneous organisers, duplicate sends and calendar update identity. Verify training series unaffected and imported match cannot be changed.
- Proposed performance targets for warm Preview, measured separately from cold start. First five-day result p95 under 1 s with 30 people, under 2 s with 1,000. Local filter p95 under 100 ms. Record query count, payload, p50/p95, provider timeouts and first useful paint. No measurements yet. Cancel stale requests and keep external checks asynchronous with visible incomplete coverage.
- Pilot single training first, then club-managed games and external proposals, then club events and multi-resource tournaments. Add polls and calendar connections after the internal schedule proves reliable. Owner decisions before live rollout include permissions by activity, mandatory roles, age-specific limits and reconfirmation policy. No autonomous rescheduling.
