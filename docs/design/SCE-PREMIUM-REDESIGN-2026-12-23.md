# SCE Premium Copper White — overnight design standard and audit plan

[Route-by-route verification register](./SCE-PREMIUM-ROUTE-REGISTER-2026-12-23.md)

23–24 December 2026, Europe/Zurich. Owner target: 9.5/10 on each verified visual route/state, not a cosmetic average. Original SCE palette and tenant identity stay intact. Sponsor-first release only after explicit owner approval and every release gate; all unrelated work remains preview-only.

## Research synthesis

- [Linear 2026 refresh](https://linear.app/now/behind-the-latest-design-refresh): calm navigation, high information density and emphasis on the current task. Unify headings, tabs, view controls and icons instead of making every element bright.
- [Vercel Geist colors](https://vercel.com/geist/colors) and [Atlassian elevation](https://atlassian.design/foundations/elevation/): tokenized neutral surfaces, a single clear border, translucent restrained shadows, elevation only when it expresses structure.
- [Atlassian iconography](https://atlassian.design/guidelines/product/foundations/iconography) and [Apple HIG color](https://developer.apple.com/design/human-interface-guidelines/color/): simple consistent optical sizes, contrast and labels; gradient tile around recognizable icon, avoid applying gradients to tiny meaningful strokes and semantic colors. Preserve real crests, photos, sponsor logos.
- [IBM Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines): explicit filter scope, global toolbar, selected count and batch action context, compact predictable records. Do not expand recipients or unlock selections.
- [NN/g visual hierarchy](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) and [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/): make information easy to scan, present secondary options only when needed but keep critical metadata foregrounded.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [GOV.UK error summaries](https://design-system.service.gov.uk/components/error-summary/), [Core Web Vitals](https://web.dev/articles/vitals): keyboard, readable contrast, 200% text resize, clear recovery, measurable performance. Aim for 44px touch targets and preserve focus; WCAG normal text 4.5:1, large text and meaningful UI graphics 3:1. Respect reduced motion and forced-colors. SCE performance manifesto remains independent.

## Evidence-based baseline

Authenticated generated inventory: 262 entries, 25 nonvisual redirect aliases, 237 visual entries (233 canonical, 4 partial documentation pages); six visual legacy-interaction flags. This is a code inventory, not visual acceptance. Sponsor screenshots showed good white/copper consistency but long stacked blocks, missing metadata and weak hierarchy; provisional visual estimate ~7/10. Existing release candidate #1115 initial CI: route/performance passed; design failed two regressions (short note hidden; contact area at 659.5px on 320px, budget <650px). Corrective changes must be rerun; preview cancellation is not success.

## Per-page assessment

Rate before and after (0–10) with screenshots, quantitative evidence and documented environment: visual craftsmanship 20%; design consistency 15%; hierarchy/density 15%; workflow usability 20%; responsive layout 10%; accessibility 10%; feedback/motion 5%; performance 5%. Use explicit unverified when evidence unavailable, and independently enforce the stricter SCE performance gate. A high average cannot hide missing functionality, permission/tenant leak, regression, inaccessible workflow, or unverified release stage. Use actual signed-in preview and synthetic fixtures for destructive/edit/send/billing paths; no real sends or business mutations. Test desktop and touch, 320/390/768/1180/1600/2560/3440/5120 CSS px, long text, empty and dense records, 200% zoom, keyboard, reader/manager/admin roles with scoped fixtures. Compare exact tested revision. Record each route's grade or pending reason in quality roadmap.

## Design primitives

- Warm-white-to-cool-white workspace surfaces; soft copper icon tiles, neutral/copper avatar rings, understated contact rows and profile headers. Icons stay crisp monochrome with labels and solid high contrast fallbacks; no gradient on real photos/logos, text or data status.
- Matchcards: align kick-off/date, home/away crests and score; tabular numerals, match state text, location and team; use restrained gradient identity/header zones, not the actual result, score, win/loss/draw color. Team-specific accent if contrast-safe and no brand modification.
- Contacts: avatar and name, role/relationship/team, email/phone, useful status and visible primary action; long content wraps. Use a single profile header and logical sections. Optional long notes may collapse; short notes visible.
- Lists: compact table desktop, stacked records mobile, searchable meaningful labels, result count, clear/reset, selection scope and locked-selection guard. No automatic eligibility changes.
- Forms: labelled fields; plain white controls, conditional sections, inline validation plus summary, explicit save and discard. Switches communicate real state. Dense tables avoid gradient noise.
- Dashboards: meaningful metric strip, sparklines only where actual data exists, visible period/context, action queue and calendar; empty and zero states distinct. Keep headings/scales consistent; no unnecessary filler.
- Feedback: clear pending/success/error states, no cosmetic continuous motion, short calm transitions honoring reduced-motion. Reserve strong elevation for overlays and clear focus.

## Overnight sequence (50–60 minute target iterations, subject to platform limits)

1. Sponsoring: directory, profile, metadata, labels, contacts, contracts, engagement/finance views; fix CI, verify signed-in preview and sponsor-only release stack if all gates pass. External mail/attachments is an independent security-reviewed slice; no real sends. Product catalog suggestion kept independent.
2. Shared shell, design tokens and icon/avatar components; match cards, teams and sport planning; protect existing navigation authorization.
3. Person, staff, teams, membership and large-recipient selectors; metadata, filters, parent links, role-aware actions.
4. Registration/Warteliste, ClubCorner and consent; workflow, attachments and statuses; synthetic-only sends. Finance invoice/recipient workflow preserves eligibility and locked state.
5. Administration/roles, seasons, facilities, provider mapping and competitions; clear metadata, responsive records, read/write controls intact.
6. Communication, calendar, events, tasks, meetings and club development; message/inbox and publishing states; documentation partial routes and remaining route inventory.
7. Dashboard, remaining routes, all shared states, mobile/ultrawide and accessibility/regression test rounds; fix issues, verify and record exact PR/CI/preview. Prioritize coverage rather than pretending completion across 237 pages.
8. At 09:00 (24 December) stop feature changes and report verified improvements and grades, release status, coverage, blocked pages and follow-up.

## Preview build evidence

Feature-branch deployments are intentionally ignored by the staging Vercel project unless the commit message contains `[preview]`. Use an explicit preview commit for a review candidate rather than changing the project build policy. Record exact commit, CI results, authenticated visual verification and environment before promotion; a canceled build is not a visual review.

### Communication pilot route register — 20:45 CET (draft #1116)
| Route/state | Baseline | Candidate | Evidence | Remaining |
| --- | --- | --- | --- | --- |
| /dashboard/sponsoring/[id] contextual email history | Absent; whole profile regression recovered on f9df28e0 | Unverified overall | 71c97894 Chromium list/thread 320–5120px, keyboard, 200% text, theme fallbacks; manual synthetic 320/1180 screenshots. 1de028d4 metadata/compact subject correction pending exact CI | Signed-in role/context, actual data and performance; compose/send/reply/inbound correlation not enabled |
| /dashboard/communication/inbox list | Existing shared inbox; weighted score unverified | Unverified overall | 71c97894 320/1180 screenshots; eight-width fixture, selection scope, dense content, focus, forced colors | Signed-in comparison, actual inbox timings and full mobile UX |
| Warteliste detail email (canonical route path to confirm) | Observed desktop only ~7.5/10 provisional, not weighted | Unverified; no route replacement yet | Authorized desktop view of locked recipient, compose/history/attachments | Migration/read façade, recipient lock, sign-in, full performance and responsive evidence |

No page grade or independent performance grade is claimed without actual signed-in comparative evidence. Communication draft reuses Copper White opt-in gradients only, preserves real identity and semantic status. Full assessment remains pending across the 237 visual route inventory.

| /dashboard/communication/inbox reply composer | HTTP success cleared drafts even for pending/failed replies. Draft text could follow the selected thread. | Unverified overall | Revised UI binds one in-memory draft to its thread, reports unconfirmed or failed requests, and preserves the exact submitted request for recovery. Chromium fixture added for reader and author, recovery, keyboard, and eight widths. | Compare signed-in and measured baselines. Verify same behavior for external and in-app channels. |

The [whole-club communication proposal](../communication/SCE-WHOLE-CLUB-COMMUNICATION-2026-12-23.md) defines route and workflow pilots for club, team, household, event, inbox and sponsor contexts. For the sponsor stack at f9df28e0, the exact channel visibility SQL passed in local PGlite 0.6.4 with three fictional sponsors in two tenants and two dependent historic engagements. Verified preserved rows, legacy flag nullability, website default false, future insert, NOT NULL and one isolated scoped update. The real database migration, guarded runner, role and publication acceptance remain unverified.

21:30 CET evidence. Inbox f8631979 builds and passes all four workflows, including an eight-width synthetic reader/reply fixture with the reviewed recipient anchored to an inbound message. Signed-in review is pending. A follow-up status-only recovery interaction has been added in the draft with assertions that checking cannot send. Teams #1117 and the Registrations/Warteliste/Archive #1118 reviews are recorded against their independent STAGE-based drafts in the page quality roadmap. Release remains gated.
