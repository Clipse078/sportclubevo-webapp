# CR082 · Personenkarte

[Open the full-size target image](./CR082-person-preview.png)

![Fictional meeting attendee with a larger portrait, club roles and two actions](./CR082-person-preview.png)

Design proposal. The sample club and people are fictional. Use existing SCE icons and tenant theme at runtime.

## Content

Use a single reusable preview for linked person identities. Show a 96 px avatar or initials, display name, primary club function and club. Include up to two relevant current assignments with team or organisational unit. Show Profil öffnen and Nachricht only where authorised. Open the composer without sending. No presence indicator, personal email, phone number, birth date, private notes or financial details by default.

## Interaction

- Open after 300 ms of deliberate hover on the name or avatar. Cancel on quick pass. Keep the card open while hovered or focused, including the gap between trigger and card. Close after a short grace period, on outside click, Escape or navigation.
- Keep existing clicks intact. A click on Verantwortlich still assigns. Add an adjacent accessible preview button where a name already performs another action. Never nest buttons. Keyboard users can open with Enter or Space, tab to actions and return to the trigger on Escape.
- On touch screens use a labelled avatar button or preview affordance to open a bottom sheet with a close button. Do not require long press. Keep tap targets at least 44 px.
- Aim for 360 px width on desktop. Anchor beside the trigger and flip or shift near edges. Stay inside the viewport above scrolling tables and dialogs. No background dimming on desktop. One open card at a time. Respect reduced motion, zoom, light and dark themes.
- Never render the overlay in printed minutes, PDF, email or exports. Keep historical names in minutes unchanged and label current functions clearly if history differs.

## Privacy and rollout

Resolve by stable tenant and person ID, never by matching free text. Use the existing authenticated visibility rules at request time for the person, image, roles, team and each action. Apply guardian, minor and season restrictions. For restricted records, leave the authorised source label alone. Do not infer an identity for old text-only minutes. Fetch only on intent, abort stale requests and clear state on tenant or identity changes. Do not prefetch portraits for an entire table.

Start with meeting participants, then strategy, goal, task and backlog names. Extend to people, teams, rosters, calendar, communication, documents, sponsors, notifications and global search. Cover all authorised person references, including repeated names, missing images and multiple roles. Verify revoked access, keyboard-only use, mobile, print and unchanged primary clicks before release.

## 29 December 2026 — draft adoption checkpoint

The shared preview now covers resolved meeting participants (including minutes), strategy and goal owners, task assignees (including connected tasks and backlog), and the active People directory. It uses the existing authorised name/avatar data; the directory additionally repeats up to two already-visible active assignments and functions and the existing profile link. Generic labels, missing links, inactive people and revoked/foreign memberships do not become hover identities. No new person lookup or contact data request. Assignment and profile navigation remain separate actions. Native top-layer dialogs receive the overlay within their own layer. Closing on outside interaction, Escape and identity change, deliberate hover, single-card behavior, print hiding and 96 px initials fallback are covered in mounted tests. The avatar image reuses the existing authorised source, not a bulk profile fetch.

Evidence: after lazy-loading the floating overlay, 20 mounted card/tree/directory tests and 14 meeting navigation/attendance tests passed in serial runs. One parallel directory test exceeded the existing five-second timeout during concurrent builds; the unchanged test passed on the serial rerun. The original 35 related tests overlap these suites and are not additive. The eager Floating UI implementation failed the MeetingWorkspace initial JS budget (83,695 vs 81,000 gzip bytes); after lazy loading, the measured entry is 80,963 bytes, with all 14 entry budgets passing. The margin is narrow (37 bytes); retain the existing budget and verify hosted CI. Two disposable Prisma cases passed following replay of 371 migrations; they verify the active linked person, no image, unavailable/legacy identity, foreign club and inactive account/membership boundaries in task projections. Scoped TypeScript and component lint were reviewed. The wider tree file has existing React hook/purity lint debt; do not treat that as a new successful full lint. No database or storage schema change. No direct uploads.

This is not the complete system-wide rollout. Teams and rosters, calendar, communication, sponsors, documents, notification results and global search still need authorised-source adoption. Additional current functions/profile actions outside People need separate review; messaging is intentionally absent. Real authenticated STAGE phone/desktop/ultrawide, theme, zoom, screen reader, viewport collision, performance and print/PDF checks remain unverified: the local browser executable was unavailable and the alternate browser could not reach the isolated fixture. Do not assign a 9.5/10 score or approve release from simulated evidence alone.
