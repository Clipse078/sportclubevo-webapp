# SportClubEvo | Mobile product study
28 December 2026 · Phase 1 · Nine products · Swiss family and club workflows

## Decision

Design for the person who belongs to one club. A parent opening the app at the school gate should recognise the club, see which child needs an answer and spot a clash without opening a menu. A second membership should add one control in Profile. It should leave the first experience unchanged.

The working hypothesis comes from the product brief. Validate the proportion of single-club users from aggregate membership counts before designing more elaborate cross-club navigation.

## Evidence and method

This is a desk study of vendors’ public product pages and support instructions. The links below identify the evidence for each observation. Documentation describes supported paths, sometimes for a specific edition. It cannot establish actual speed, adoption, reliability or usability. I did not run paid accounts or independently benchmark competitor apps. Omitting a capability means it was outside the evidence reviewed. Recommendations and test targets are SCE proposals.

### 1. 360Player — strongest reference for club identity

[Branding](https://help.360player.com/en/articles/10201812-customize-your-splash-screen) · [Home](https://help.360player.com/en/articles/16655106-your-home-page) · [Calendar](https://help.360player.com/en/articles/10551304-calendar)

360Player documents a badge and colour driven splash-screen add-on, role-sensitive home content, and distinct personal and child calendars. Its calendar help explicitly mentions the case of someone looking at the wrong calendar. A branded launch creates recognition. The more consequential decision is whether that recognition survives a visit to a child’s event from a notification.

**SCE decision.** Resolve the club before drawing the authenticated home. Carry its identity into every detail view. Keep the family together by default and put a name on every reply. A parent should never need to impersonate a child to answer.

### 2. Spond — strongest reference for deciding what needs attention

[Home](https://help.spond.com/app/en/articles/765343-home-screen-spond-app) · [Events](https://help.spond.com/app/en/articles/273302-events)

Spond describes a week across groups and distinguishes events a member can see in a group from invitations on Home. That distinction matters when a coach is also a parent. Seeing a fixture does not imply permission to accept on someone’s behalf.

**SCE decision.** Prioritise unanswered invitations and retain confirmed events in the agenda. The prototype contains invited examples only. In production, derive the recipient from the invitation, show information-only fixtures without reply actions and explain the reason in plain language.

### 3. TeamLinkt — strongest warning about family side effects

[Availability](https://help.teamlinkt.com/en/articles/4938616-setting-availability) · [Calendar](https://help.teamlinkt.com/en/articles/18672505-calendar-view-in-the-teamlinkt-app)

TeamLinkt describes a flow in which a profile manager’s own response can also update the player. Its calendar shows response state and keeps cancelled events visible. Linking responses saves time for some households but can cause confusion when the parent plays on a separate team.

**SCE decision.** Change one named participant per action. Keep the confirmed card stationary until the user explicitly advances. Next, retain cancelled fixtures with a clear cancellation label so parents can reconcile earlier plans.

### 4. SportMember — strongest reference for parent identity

[Parent profiles](https://www.sportmember.co.uk/en/faq/member-parent/profile-settings/how-do-i-create-a-parent-profile)

SportMember describes one parent login managing several children and asymmetric parent/child access. The parent remains an identifiable recipient for club messages.

**SCE decision.** Separate signed-in person, selected club, child and team. Selecting Memphis in the calendar is a viewing preference. It must never grant authority over Memphis. The demo uses fixed family links. Production requires verified links, expiry and revocation, plus a record of who answered for whom.

### 5. TeamSnap — strongest reference for closing the reminder loop

[Classic reminders](https://helpme.teamsnap.com/article/258-send-availability-reminders) · [Availability](https://helpme.teamsnap.com/article/660-track-event-availability)

The Classic playbook connects a targeted notification to a response and an updated availability list. A reminder has value when the next action is immediate. The source applies to the documented Classic workflow.

**SCE decision.** Separate unread news from unresolved invitations. Reading a message should not constitute attendance. The demo links the inbox to the event and updates the count. Future push links should resolve the correct club and participant, then recheck whether another guardian already answered.

### 6. ClubDesk — Swiss reference for calendar interoperability

[ClubDesk](https://www.clubdesk.ch/de/startseite)

ClubDesk describes group invitations, recurring appointments, personal calendars and subscriptions in external calendars. A parent may plan in a private calendar and answer inside the club app.

**SCE decision.** Keep the club as the source of event changes. Add an optional revocable personal calendar subscription after validating cancellations, exceptions, venue changes and Europe/Zurich daylight-saving boundaries. No export is connected in this prototype.

### 7. SpielerPlus — reference for participation eligibility

[Participation restrictions](https://support.spielerplus.de/hc/de/articles/8261911199249-Warum-kann-ich-f%C3%BCr-einen-Termin-nicht-zu-absagen) · [Team organisation](https://www.spielerplus.de/)

SpielerPlus describes restricted participation for particular groups and supports many sports. Hidden permissions can become a support burden when the person cannot tell why an action is unavailable.

**SCE decision.** Use club-provided team names, sports terminology and places. In production, show a short reason such as “Nur für das Aufgebot” or “Anmeldefrist abgelaufen” alongside any blocked action. Never infer eligibility from a team name.

### 8. Heja — reference for scope discipline

[Feature tiers](https://heja.io/pricing)

Heja separates its everyday schedule, responses and automatic reminders from additional controls such as limits, alerts and calendar synchronisation. That distinction is useful when deciding what belongs in the first mobile session.

**SCE decision.** Reserve the four tabs for repeated member tasks. Put team information under Profile and inside the relevant event. Keep sponsor campaigns away from the reply controls. Test whether coaches eventually need a dedicated team shortcut before adding one.

### 9. Klubraum — reference for club boundaries

[Calendar](https://klubraum.com/de/support/calendar/what-is-calendar/)

Klubraum describes separate calendars for each community and alternative views. Distinct club contexts help users identify the organiser. Parents may still need to know that a second club occupies the same time.

**SCE decision.** Preserve separate club calendars. The prototype flags overlaps within one club only. A future opt-in cross-club warning could say “Bereits belegt” without exposing another club’s venue or roster in the current club.

## Design trade-offs

| Decision | Benefit | Cost or failure mode | Response |
|---|---|---|---|
| First unresolved invite on Home | Fast answer | Later event can displace today’s confirmed event | Keep upcoming list visible and show date on card |
| Inline yes/no | One tap | Accidental reply | Stable card, visible confirmation, change action |
| Family calendar | Easier logistics | Crowded for large households | Member filters and remembered default |
| Conflict warning | Earlier planning | Siblings may have different drivers | Inform without blocking |
| Last club restored | Familiar return | Wrong club on shared device | Persistent club header and explicit logout |
| Club colours | Recognition | Light colours may be illegible | Validate text contrast and use separate light/dark tokens |
| Fixed navigation | Predictability | Teams one level deeper | Direct links from event and Profile |

## Club identity contract for implementation

1. A club invitation should resolve the club before sign-in. Generic first installs need account discovery before showing a private club. The sample opens on a simulated club invitation.
2. Zero memberships need a join path. One active membership goes straight home. Multiple memberships restore the last authorised club. If that membership expires, re-evaluate the remaining list.
3. Load a club profile containing crest, display name, locale, timezone, accent colours, artwork, team labels, venues and enabled modules. Use a neutral fallback for missing images. Never borrow another club’s assets.
4. Keep navigation labels and reply semantics predictable. Respect club colours without repurposing red and green status meanings. Pair colour with text.
5. Validate membership on each request. Partition cached messages, agendas, notification destinations and responses by account and club. Clear stale screens on account changes. Client-side demo separation provides no server-side access control.
6. The installed app name, icon, operating-system notifications and store listing are separate from the in-app theme. This prototype covers in-app identity only.

## Validation plan for the 9.5/10 goal

Recruit single-club adults, guardians with two children, coach-parents and multi-club members. Run each task without hints on small Android and iPhone screens. Repeat with large text, dark mode and screen readers. Record first-tap accuracy, completion time, incorrect recipients, backtracks and spontaneous answers to “Which club are you in?”

| Task | Proposed acceptance threshold |
|---|---|
| Return as a single-club member | Zero club-selection taps |
| Identify the organiser and invited child | Correct on every tested reply |
| Answer the highlighted invite | One tap from Home, confirmation visible |
| Correct an accidental response | At most two taps after confirmation |
| Spot overlapping sibling events | At least 90% identify the clash before answering |
| Change club and return | No previous-club messages, theme or replies visible |
| Read an announcement | Outstanding invitations remain outstanding |
| Resume after a guardian replies elsewhere | No silent overwrite of newer response |

Suggested score weighting is 30% task success, 25% recipient and club clarity, 20% effort, 15% accessibility and 10% perceived quality. Collect scores on a ten-point scale. Any wrong-recipient write or cross-club data disclosure blocks release regardless of average. A measured 9.5 requires observed results.

## Prototype boundary

The two-week January 2027 scenario uses invented schedules, sample counts and illustrative crests. Family management covers viewing linked members and choosing a default calendar. The demo has no real authentication, guardian verification, enrolment, push delivery, calendar synchronisation, backend, or external messages. Local preferences depend on browser storage. No subscription is required.

