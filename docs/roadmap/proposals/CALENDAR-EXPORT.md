# Add to calendar in SCE

Research and product proposal · 12 December 2026 · Event action agreed. Local implementation, pending live acceptance.

## Agreed event action

Use **Zum Kalender hinzufügen** (English **Add to calendar**) as the only calendar action on individual events. Do not show **Export**, **Exportieren** or a separate file download option. Name destinations by provider. If a file is needed, explain how to open it after the user selects the destination. Keep subscriptions outside this menu.

Place the action in the detail actions for each scheduled training occurrence, match, tournament, club event and meeting. Use one accessible menu with a calendar-plus icon and text. On phones, use the existing actions sheet. Do not crowd month cells with another control. Keep attendance and cancellations in SCE.

| Choice | Behaviour | Reason |
| --- | --- | --- |
| Microsoft Outlook | Provide one calendar file and explain how to open it in Outlook. | No account connection required. |
| Apple Kalender | Provide the same file with Apple-specific guidance. | Use the native calendar workflow where supported. |
| Andere Kalender | Provide the same file with general opening instructions. | Covers other compatible apps. |
| Google Kalender | Open a prefilled event after the user's click, then let them save. | Easier on mobile than importing a file. Only offer this when approved fields may be sent through a URL. |

Show **Einmalige Kopie. Änderungen und Absagen bitte in SCE prüfen.** After a download say **Kalenderdatei heruntergeladen** only if confirmed, otherwise **Download gestartet**. A provider window opening does not confirm a save. Adding a calendar copy must never change attendance or send invitations. A second import can create a duplicate. Offer the same authenticated event link in notifications without embedding private data or automatically attaching files.

## Event invitations

Meeting managers use Teilnehmer → Einladungen senden → Jetzt per E-Mail einladen for saved invitees with status Eingeladen. Saving the roster is silent. For training, matches, tournaments and club events the participation editor targets people without a response and may include authorized parents. Only upcoming scheduled occurrences visible in the recipient's own programme qualify. Respect active tenant membership and the participation reminder email preference. Skip missing accounts and unavailable events.

Preview counts before sending. Recheck permissions and the recipient list on confirmation. Send individually with a receipt per tenant, occurrence, start time and account. Report accepted, already sent, skipped and failed counts. Retrying skips recorded successes. Acceptance by the mail service does not prove inbox delivery.

Show the sending person's name and SCE profile photo or initials in the invitation body. Place the SCE wordmark on the left and club name and crest on the right of the shared header. Resolve identity from the sending account within the active tenant. Keep names readable with images disabled. Include SCE branding, tenant crest and available opponent artwork for matches. Microsoft Outlook, Google Kalender, Apple Kalender and Andere Kalender each open a preselected signed-in SCE confirmation. Google opens a draft. The other options use an ICS file. No automatic attachment, RSVP, update subscription or calendar write on email click.

## Evidence and trade-offs

- [Microsoft's single-event guidance](https://support.microsoft.com/en-us/outlook/create-an-add-to-calendar-link-in-an-email-message) describes a file or file link that creates an appointment without collecting attendance. [Outlook import and subscription](https://support.microsoft.com/en-au/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web) distinguishes static copies from calendar refreshes and warns of delays beyond a day. A late pitch change still needs an SCE alert.
- [Outlook compose links](https://learn.microsoft.com/en-us/answers/questions/4589334/add-to-calendar-link-does-not-work) have account and URL variations in Microsoft Q&A. I found no equivalent stable reference contract for Outlook.com and work accounts. Consider a tested optional browser shortcut later, always alongside the file. Test classic Windows, new Outlook, Outlook on the web, personal and managed accounts separately.
- [Google's documented prefilled event](https://developers.google.com/workspace/calendar/api/concepts/inviting-attendees-to-events) creates an independent copy. [Google file import](https://support.google.com/calendar/answer/37118?hl=en) is a desktop workflow. [Calendar by URL](https://support.google.com/calendar/answer/37100?hl=en) is documented for public calendars. Do not expose club data publicly to make this work.
- [Apple Calendar on Mac](https://support.apple.com/guide/calendar/icl1023/mac) imports calendar files. [iPhone](https://support.apple.com/en-euro/guide/iphone/ipha0d932e96/27/ios/27) documents Mail import and subscription. Test Safari and installed web apps separately before promising tap-to-save. [Proton Calendar](https://proton.me/support/how-to-import-calendar-to-proton-calendar) supports file import.
- [Teamup](https://calendar.teamup.com/kb/invite-people-events/) puts single-event choices in an event menu. [Spond](https://help.spond.com/app/en/articles/115581-calendar-settings) gives members controls for groups and attendance status. Adopt those distinctions without requiring a calendar connection for occasional users.

## Local implementation · 12 December 2026

The shared AddToCalendar control appears in sporting detail, the programme list and daily agenda. The chooser uses both fixture crests in home-away order from SCE, with fallback identities if artwork is missing. Third-party calendar rendering is controlled by the provider. POST /api/dashboard/calendar-event resolves current access and schedules, returns a private calendar attachment or a Google event draft, and never writes attendance. Meeting copies use a generic title and no location. Approved or published scheduled events only. Include the event key and provider only in the request.

## Build the smallest complete workflow

1. Reuse the detail action area in `components/sporting-activity/detail` on the sheet and page. Start with a match and one training occurrence. Extend the same action to tournaments, club events and meetings using their own read permissions. Treat dated tasks as an optional separate feature. Never turn a deadline into a busy meeting by default.
2. Resolve an occurrence from its trusted source on demand. Check active tenant, current user, visibility, publication and resource access again at download time. Do not trust browser-supplied titles, times or club IDs. The personal calendar joins programme entries, meetings and deadlines in `lib/personal-agenda/load-personal-calendar-month-bundle.ts`. Reuse the source readers behind those entries. Avoid using truncated display labels as the export payload.
3. Produce one allowlisted description for all destinations. Include the club and team, fixture in home-away order, scheduled local time, permitted venue and pitch and a stable SCE link requiring authentication. Include a distinct meeting time only if visible and confirmed. Leave out player names, contact data, attendance lists, private notes, access codes, private video links, tracking parameters and remote crest images. A generic title and authenticated link can suffice for restricted events. Disable export where policy prohibits external copies.
4. Serve a private, non-cacheable UTF-8 calendar attachment with one VEVENT and a safe filename. Use a stable opaque UID per tenant/source/occurrence, DTSTAMP, DTSTART and authoritative DTEND or duration. Derive UTC instants from the event timezone. Use date-only values and an exclusive end date for all-day events. Preserve identity when rescheduling. Never invent an end, venue or midnight start. Indicate missing end times and verify provider defaults. Escape text and fold UTF-8 lines correctly. Follow [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html). Omit invitation methods, attendees, organisers and forced alarms.
5. Generate the Google link on demand from the same approved data. Avoid including sensitive information in query parameters, which can appear in browser history and logs. [OWASP guidance](https://owasp.org/www-community/vulnerabilities/Information_exposure_through_query_strings_in_url). Disable automatic prefetch of external links. Keep the file available if a provider blocks the action.
6. Label cancelled, unscheduled and postponed events clearly. Suppress new exports until a valid replacement time exists. Explain how to remove a previous copy. Scheduling messages with organiser and attendee semantics are a separate protocol under [RFC 5546](https://www.rfc-editor.org/rfc/rfc5546.html).

## Next phases

- Pilot read-only subscriptions only for approved schedules. Start with one team per club or selected personal events. Exclude restricted meetings and youth details by default. A secret feed URL acts like a key. Scope it per user and tenant, support rotation and immediate revocation at the source, redact it in logs, and recheck access on refresh. Test provider caching, cancelled and moved occurrences, membership removal and repeated imports. Revocation cannot erase prior downloads. Never promise instant refresh.
- Direct updates are a separate opt-in project. [Microsoft Graph](https://learn.microsoft.com/en-us/graph/api/user-post-events?view=graph-rest-1.0) requires calendar write access. [Google event insertion](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) also needs authorization. Only proceed if measured demand justifies token storage, consent, provider identifiers, retries, disconnection, duplicate prevention and rules for user edits. Prefer SCE-to-calendar updates only.

## Acceptance before release

- Verify that the event page and mobile sheet each offer one Add to calendar action. Its menu contains only destinations. No export, file-format or subscription actions appear there.

- Automated checks cover each event type, denied access across clubs and roles, unpublished and cancelled events, mixed-case accents and multiline text, invisible private fields, repeated downloads, all-day and overnight events, both Zurich daylight-saving transitions and a changed single training occurrence. Parse generated files with an independent reader. Compare file and Google fields.
- Owner checks in dedicated test calendars cover Outlook web and desktop, Google on desktop and Android, Apple on macOS and iPhone, and a secondary ICS client. Verify the saved time and date, venue, team and authenticated return link. Capture the action menu and saved event with sample data only. Recheck the SCE attendance state. Test importing twice, later changes and cancellations. Record provider, environment, revision and outcome separately.
- No external account writes, shared data changes or live invitations were performed for this proposal.
