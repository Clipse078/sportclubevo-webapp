# Personal account · /dashboard/account

## Outcome

Members can identify their club profile, change a photo without losing the previous one on a failed replacement, update contact details and reach password and messaging controls on mobile or desktop. The linked person in the active club owns the photo and phone. A user without that link sees an explanation and can edit their name. The profile displays the account-wide login email. Members can change the verified login address and password under Sicherheit. No permission, role or consent rules change.

## Product research and decisions · 12 December 2026

| First-party reference | Decision for SCE |
| --- | --- |
| [Linear profile](https://linear.app/docs/profile) | Keep initials as the fallback. Make the portrait itself actionable, show the active club and offer removal with confirmation. |
| [Slack photo editing](https://slack.com/intl/en-gb/help/articles/115005506003-Upload-a-profile-photo) | Frame the photo locally and explicitly save it. A failed request keeps the crop for retry. |
| [Notion account settings](https://www.notion.com/en-us/help/account-settings) and [Linear preferences](https://linear.app/docs/account-preferences) | Separate personal identity, sign-in and delivery preferences. Keep unsaved edits when moving between these sections. |
| [W3C dragging alternatives](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) and [MDN file drops](https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/File_drag_and_drop) | Offer a native file chooser alongside drag and drop. Support pointer and keyboard adjustment with labelled ranges. Announce progress and errors. |
| [Vercel Blob caching](https://vercel.com/docs/vercel-blob) | Store each replacement at a fresh URL. Update the database conditionally before cleaning up the previous blob. |

## Acceptance and boundaries

- Drop onto the portrait or upload area, or choose a single JPG, PNG or WebP up to 4 MiB. Reject multiple files, unsupported types, oversize files and unreadable images. Cancelling the editor sends nothing.
- Preview the circular crop. Saving uploads a square 640 × 640 PNG, including the corners outside the circular mask. Only save photos suitable for the club profile. Existing public Blob storage remains in use. A person with the file URL can access that image.
- A stale person identifier from the editor must be rejected by both photo mutations. The server derives the target from the session. Existing server validation and audit trail remain. Cleanup is best effort.
- Verify the old photo remains usable after storage or database failure, and that cancelling removal preserves the photo. Confirm successful removal restores initials.
- Check the profile, password and notification controls at 320, 390, 768, 1024 and 1440 px. Verify keyboard focus, field labels, long text and section switching. Do not change preferences by navigating.
- Deferred for signed-in acceptance on an authorized test account with storage configured. Verify persistence after reload, account menu refresh, active-club isolation and mobile photo selection. Record environment and SHA. No live account or shared data changed in the local checks.

## Identity across the application

The header button, open account menu, dashboard greeting and profile editor use AccountAvatar at 28, 40, 48 and 80 px respectively. The dashboard portrait links to the account. The photo belongs to the effective user in the active club. Request cache keys include both identifiers. Without an active club, the shell skips the linked portrait. The account editor keeps the existing linked-person requirement. Transparent photos use a neutral surface. Missing or failed images show initials and a new URL retries loading.

Signed-in check after deployment — use a linked test profile, replace the photo twice, inspect the header and menu, navigate to the dashboard, refresh, then remove it. Verify the other club never displays the previous club's photo. Capture a screenshot of each state and record the revision. Use a test photo suitable for public Blob storage.

## Login settings · 12 December 2026

The account owner's request supersedes the former read-only email decision. Login changes apply to the user across all clubs. Club contact information stays unchanged. Both profile shortcuts open the security section. The existing password endpoint checks the current password, confirmation and minimum length of 12.

The email flow follows [OWASP guidance on changing a registered email](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#changing-a-users-registered-email-address). Enter the current password, then confirm two different eight-digit codes sent separately to the existing and proposed inboxes. Both codes expire together after 15 minutes or five failed attempts. Cancelling invalidates the pair. Switching account sections preserves the confirmation step in memory. Reloading requires a new request. No access to the old inbox means this self-service route cannot be used.

The database stores one digest per user, bound to both addresses and the current credentials. A successful transaction updates User.email, advances the existing passwordChangedAt session cutoff, invalidates outstanding password reset and invitation tokens and writes an audit record without the addresses or codes. Both successful login changes return to /login.

Release prerequisite — apply migration 20261212140000_login_email_challenge before enabling the route, generate Prisma Client and configure the existing security email base URL and sender. Verify with two controlled inboxes on an authorized environment. Test cancellation, wrong codes, expiry, new login, old sessions and preserved club membership. Use separate test accounts for password changes. Never collect screenshots containing secrets.
