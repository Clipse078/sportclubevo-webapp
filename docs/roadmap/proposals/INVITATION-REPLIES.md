# SCE invitation replies · 12 December 2026

## Decision

Offer Zusagen, Vielleicht, Absagen and Andere Zeit vorschlagen in the HTML and plain-text email. One authenticated confirmation in SCE records the answer. Keep the four personal calendar links independent. An imported calendar copy does not send a reply. Opening a link must be read-only, including when a mail scanner follows it. See [HTTP safe methods](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.1).

## Research and design consequences

| Evidence | SCE implication |
| --- | --- |
| [Google Calendar replies](https://support.google.com/calendar/answer/37135?co=GENIE.Platform%3DDesktop&hl=en) offer three responses and a new time proposal with organizer review. | Make all three choices visible immediately and give the proposal a full-width link. Allow a revised reply. |
| [Outlook proposals](https://support.microsoft.com/en-us/outlook/calendar/propose-a-new-meeting-time-in-outlook) can accompany a tentative or declined response. Availability depends on meeting settings and recurrence. | Use tentative as the single explicit default for a proposal. Scope to the invited occurrence. Never move the event automatically. |
| [Apple Calendar](https://support.apple.com/en-lamr/guide/iphone/iphc0eddfe3c/27/ios/27) supports Accept, Maybe and Decline. Time proposals depend on the calendar service. | Keep an ordinary web link available for every choice across email clients. |
| [Gmail dynamic mail](https://developers.google.com/workspace/gmail/ampemail/register) and [Outlook Actionable Messages](https://learn.microsoft.com/en-us/outlook/actionable-messages/email-dev-dashboard) have separate sender registration and client requirements. | Native interactive cards would require registered senders, provider-specific verification and a fallback. Neither is enabled here. |
| [iTIP](https://www.rfc-editor.org/rfc/rfc5546.html) distinguishes REQUEST, REPLY, COUNTER, CANCEL and publication. [iMIP](https://www.rfc-editor.org/rfc/rfc6047.html) defines email transport. | For actual native calendar RSVPs, plan a stable organizer mailbox, per-occurrence UID and sequence handling, MIME scheduling requests, authenticated inbound reply matching, duplicate and stale reply handling, updates and cancellations. A downloadable calendar file alone cannot close that loop. |

## Acceptance and operations

- A delivered receipt binds tenant, recipient account, event and start. Store the original subject IDs with the receipt. Recheck active membership, audience, current schedule and personal visibility on opening and submission. Impersonation is blocked. If several subjects qualify, require a choice.
- The receipt is a lookup key. It grants no access on its own. Previously sent messages lack these actions. Existing send deduplication remains in force.
- Meetings keep replies separate from actual attendance. Managers review the latest answer or time proposal in Teilnehmer on refresh. A changed meeting start hides stale answers. Proposal acceptance and contacting participants are manual.
- Training, match and tournament responses use the participation service. Club events use the event/person participation record. A proposal sets MAYBE and adds one marked local-time line to the note. A revised email reply replaces that line and retains other notes. No automatic rescheduling, outbound notifications or inbound email parsing.
- Apply the additive meeting participant migration before deploying the changed readers. No database was migrated during local development.
- Before release, exercise a newly sent fixture in authorized Outlook, Gmail and Apple Mail accounts. Check signed-out return, forwarded mail, family selection, repeat answers, organizer visibility, club timezone and calendar links. Include screenshots of the email, selected choice and saved state. Live inbox checks and database-backed UAT remain pending.

## Organizer review and reminders · 12 December 2026

In Teilnehmer, managers of planned future meetings can filter the invited roster by reply or compare proposed starts with the current start in club time. Proposals are included in Vielleicht. A stale answer counts as open. The attendance control remains separate. Open counts include invited roster entries that may have no deliverable email.

Erinnerung vorbereiten previews eligible accounts. Require a separate confirmation and revalidate the plan before sending. Only include current unanswered subjects from a successful original invitation, with active access and email preferences enabled. Recheck open status at delivery. Use one reminder key per account and meeting occurrence, preserve the original reply link and keep a separate reminder receipt. No scheduled sends. A failed delivery can be retried. Review does not reschedule the meeting.

Local fixtures cover desktop and mobile, count filters, reminder preview, confirmation, revised eligibility, duplicate suppression and image fallback. Live mail delivery and database UAT remain pending.

## Meeting updates and cancellations · 12 December 2026

This supersedes the earlier manual proposal workflow for meetings. In Teilnehmer, review a proposed start, choose Vorschlag übernehmen, then confirm the shift. The server verifies meeting management, write scope, the reviewed time, invited participant and exact stored proposal. A conflicting update returns 409. A new start clears previous replies and proposals, with duration unchanged. An approval leaves visibility rules untouched.

Edits to the title, location, duration, start or cancellation of a future planned meeting trigger delivery after the database write. Check the previous revision's invitation receipt and participant IDs, account, current access and preferences. New participants require an initial invitation. A reminder remains limited to one per account and start. Description-only, attendance and agenda edits do not trigger mail. Deletion is distinct from cancellation.

Each calendar revision has a fresh receipt. Invitations and updates include a personal REQUEST attachment when calendar addresses are supported. Cancellations use CANCEL with the same private event UID, an increased SEQUENCE and no RSVP or add links. The calendar summary remains generic and the attachment contains only the recipient. SCE confirmation is authoritative. Native inbox responses are not ingested. See [iTIP scheduling](https://www.rfc-editor.org/rfc/rfc5546.html) and [iMIP transport](https://www.rfc-editor.org/rfc/rfc6047.html). The mail provider sends a file attachment. Native processing depends on provider MIME handling and calendar client. Standalone older copies may need manual changes.

Apply the reply migration and calendar revision migration in order. Check actual provider delivery, series of two edits, moved and cancelled occurrences, manual copies and restricted access on an isolated fixture. Delivery is synchronous after commit and has no durable retry queue. A provider failure does not roll back a saved edit. Confirm delivery before assuming calendar changes reached everyone.
