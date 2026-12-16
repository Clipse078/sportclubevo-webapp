# Spielbetrieb · One-day allocation with weekly context

16 December 2026 · Design recommendation and acceptance criteria

## Decision

Use one working day for allocation, with Monday–Sunday counts, one-tap day selection and a weekly exception queue. Keep a full-week list for cross-day decisions. A coordinator asking “what still needs a room this weekend?” needs the week. A coach checking the dressing room for tonight needs a single activity. The same authorised records serve both questions.

The current proposal keeps week as initial context until we test a day-first default. For the experiment, land on an explicit date when available, otherwise today if populated, then the next scheduled day. Never silently skip an explicitly chosen empty day. When searching the whole week, expose matches per day. Keep view, date and filters when returning from the editor. Keep alternative plan overrides separate from standard allocations.

## Evidence and tradeoffs

| Observed pattern | SCE decision |
| --- | --- |
| [4Planning occupancy](https://help.4planning.nl/en/a/bezetting-van-velden-en-kleedkamers-bekijken) combines bookings for a single day in vertically grouped schedules. Phones get chronological resource lists. The product permits some shared training bookings. | Show the activity once with pitch and changing rooms together. Offer a second reading by resource inside the same day. Use SCE capacity and conflict rules. Sharing a full pitch and booking two distinct halves require different checks. |
| [Microsoft Dynamics schedule board](https://learn.microsoft.com/en-us/dynamics365/common-scheduler/preview-schedule-board) supports several time scales and a queue of unscheduled requirements. | Keep a weekly list of unresolved items. For allocation show the exact missing resource with a direct, permission-checked action. Count activities once even when multiple assignments are missing. |
| [Dynamics requirement groups](https://learn.microsoft.com/en-us/dynamics365/common-scheduler/multi-resource-scheduling-requirement-groups) finds a combination of resources for a job. [Outlook Scheduling Assistant](https://support.microsoft.com/en-us/outlook/use-the-scheduling-assistant-and-room-finder-for-meetings-in-outlook) helps compare people and rooms. | Recommend combinations based on the whole booking. A free pitch alone cannot make a match feasible. A room can be occupied before kick-off or after the final whistle. Explain the rejected option and offer the nearest alternative. |
| [FullCalendar resource associations](https://fullcalendar.io/docs/resources-and-events) allow one event to reference several resources. [Timeline view](https://fullcalendar.io/docs/timeline-view) uses resource rows against time. | Keep one activity ID and several allocation references. Reuse the existing scheduling engine. On wider screens use aligned time axes for detailed occupancy when useful. Never duplicate the underlying event. |
| [W3C guidance on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements) describes equivalent operations using a single pointer without dragging. | Keep a visible Zuteilen action and keyboard operation. Dragging may accelerate a common action. Require the same permission, validation and confirmation paths. Verify focus return after cancel. |

These are product precedents and accessibility guidance. They do not prove that a particular default works better for SCE. Measure with realistic tasks.

## Allocation rules to verify

- Training · pitch or hall, partial occupancy, changing room and preparation buffers. Offer series scope only where supported.
- Match · logo and team identity for both sides, pitch, separate home and away rooms, unknown kick-off explicitly indicated. Preserve external scheduling restrictions.
- Tournament · multiple pitches, participant-level changing rooms, shared resources and buffer windows. Keep the participant list collapsed until requested.
- Club event · show the actual venue and all-day or overnight span. Make the required resources configurable before treating a meeting without a pitch as incomplete.
- Cross-day occupancy · include adjacent-day overlaps and maintenance in the authoritative availability check. Filtered bookings cannot establish availability. Always recheck conflicts and permissions when saving. Respect coordinator approval and show pending changes separately.

## Verification

First local slice covers filtered day selection on the standard list, both match sides, existing editor entry, conflict review and grouped booked times with buffers. Grouped rows show only the filtered activities. No claim of free capacity or automatic reservation. No new write path. The seven-day control is local state and the full list remains the initial default. The shared missing-allocation helper still assumes a pitch for club events. Confirm required resource policy before broadening this.

Compare week-first and day-first with coordinators, coaches and players at 320, 390, 1440 and 3440 px. Time locating an away room, assigning an open pitch and both rooms, spotting an overlap before a match, switching adjacent dates and recovering a missing assignment. Include two simultaneous editors, blocked resources, long team names and restricted users. Target no incorrect assignments, no unauthorised actions, 90% unaided completion, at least 25% faster median completion and responsive day switching without network requests. Record actual counts and timings before assigning a final score.
