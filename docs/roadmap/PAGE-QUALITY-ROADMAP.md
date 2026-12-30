# SCE page quality roadmap · 12 December 2026

## 23 December 2026 — Additional browser and recipient eligibility evidence

At 35ffe690, the four CI workflows and preview were green. The signed-in preview redirected to the login page on 23 December at 07:57 Swiss time. The test-only follow-up adds 1,001 synthetic invoice recipients and 1,000 cross-team release rows; target 25 and 12 mounted rows respectively, 44px labelled row/control targets, no horizontal overflow at eight widths, preserved hidden picks, and no network writes. Run the invoice recipient query on an isolated PGlite database with both active and deliberately excluded records, no production DB connection. Collect only synthetic screenshots at phone, desktop and ultrawide widths. Actual signed-in screens, role-specific navigation and network timings remain unverified.

## 23 December 2026 — Cross-team releases in match and tournament squads

At 6e18528a the squad Chromium fixture passed at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 px, with touch and keyboard checks at 320. The adjacent discovery and approval lists were still unbounded. At e13b42e5 they render at most 12 players each. For discovery, target six Prisma reads per 1,000 applicable releases. A Node comparison using mock repositories and stubbed presentation and eligibility dependencies observed 4,003 reads at e13b42e5 versus six in the candidate. Results matched for 1,000 releases and a second set of 1,030 including repeated players from different sources. This measures ORM calls only. Real SQL timing, full-page layout with authenticated roles and network performance remain pending.

## 23 December 2026 — Squad review across matches and tournaments

At 624fc2e3 all matching rows rendered at once. Target 12 mounted rows per list, no requests on search, paging or drafting, and one existing versioned save only after group review. A Node exercise of the selection helpers compared 202 add/remove cases on 1,000 generated players. Chromium fixture covers eight widths, touch and keyboard. Signed-in page checks, device performance and end-to-end timing remain unverified.

## 23 December 2026 — Season roster and release planner coverage

Baseline 7ab974f9 renders every matching player and trainer. Target at most 20 roster rows and 12 read-only player chips per page, with no new network request for search or selection. For 1,000 players the previous eligibility lookup could issue 3,000 Prisma calls per pass. Budget three tenant-filtered discovery calls per pass, excluding activity and conflict checks. CI fixtures cover eight Chromium widths and mocked permission, eligibility and planning paths. Signed-in page checks, database latency, hardware scrolling and performance scores remain unverified.

## 23 December 2026 — Communication audience checks

PR #1103 replaces unbounded campaign and template checkbox lists with 12 rows per list. The offline Chromium fixture uses 1,000 synthetic contacts, eight widths from 320 to 5120 pixels, and touch and keyboard checks. Component tests cover locked, restored and off-filter IDs, contact-only template edits and obsolete sponsor preview responses. A local Node fixture checked resolver filters, deduplication and linked versus external counts for 1,000 generated contacts across organisation, category and all-active scopes. Signed-in preview, end-to-end authorisation and real device performance remain separate checks.

## 23 December 2026 — Inline picker browser and bundle checks

At 70ee57ab the blank contextual task form exceeded its 22,000-byte compressed budget by 607 bytes. Deferring the selected-person review at 5add549e still left the form 281 bytes over budget. Keep that review eager and defer the organisation picker until its visibility scope is chosen. Keep form IDs outside the deferred UI. The offline Chromium test exercises the shared selected-person component at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 pixels using generated Tailwind utilities and synthetic identities. It covers touch paging, keyboard filtering, hidden entries and locks. Signed-in layouts, theme and hardware measurements remain separate.

## 23 December 2026 — Inline people pickers

PR #1103 against e324c2d7. Selected people previously rendered in full. A Node 24 check passed 120 synthetic combinations with up to 10,000 records, varying filter, page and locks. At most 12 chips render together. Task discovery no longer appends selected account IDs to the search URL. Verify real scroll performance, mobile focus, long names and signed-in permission changes on the preview before scoring. The UI target remains ≤100 ms feedback and field INP ≤200 ms.

## 23 December 2026 — Shared selector

PR #1103 against f9534319. An overlapping page could leave a newly restricted item selectable. In the Node 24 fixture the old merge kept 3 of 6 locks in 12 rows. The candidate passed 210 checks with 0–10,000 records and repeated page entries. For 10,000 existing plus 20,000 overlapping entries the merge alone took 1.56 ms or less at p75 across 30 trials. The fixture excludes networking, React and layout. Pending signed-in mobile, desktop and ultrawide verification, field INP ≤200 ms and feedback ≤100 ms. No score assigned.

## 23 December 2026 — Shared selected entries

PR #1103 against 1255fa78. Bound chip rendering to 12 per page. Node 24 extracted handlers, 5,000 existing IDs plus 10,000 incoming picks with 50% overlap, 13 repetitions. Median confirmation processing fell from 118.27 ms to 1.07 ms using Set membership. Ordered IDs and new labels matched in every run. 160 synthetic checks covered scopes, locks, hidden matches and page bounds. These timings exclude React rendering, browser interaction and server work. Pending authenticated preview, reference widths and field INP ≤200 ms. No score claimed. The mixed-audience, locked selection and read-only component tests passed on dd8bcd8e.

### Offline invoice browser coverage

The design-system job runs InvoiceListSelection with its CSS module and 1,000 synthetic invoices in Chromium. It checks layout and target height at 320, 360, 390, 540, 541, 768, 1024 and 1440 CSS pixels, plus keyboard paging, review search and cancellation. The fixture blocks network requests, has no billing handler and excludes the authenticated dashboard shell. This leaves real device, tenant theme and signed-in verification open.

## 23 December 2026 — Team rollover

PR #1103 against 1195aab8. Candidate rendering went from all rows to at most 25 controls per page. A Node 24 check of the extracted client logic passed 432 combinations across 0–10,000 synthetic teams, including empty filters, last pages, hidden choices and scoped changes. No API or tenant data used. Browser interaction, responsive layout, focus and field INP ≤200 ms remain to verify before scoring. Existing invoice review passed all four workflows and the preview build at 1195aab8.

## 23 December 2026 — Existing invoice review

PR #1103 against 55d24a13. The previous confirmation rendered one paragraph per selected record. The new review bounds rendering to 25 records at once with a searchable full set. Node 24 synthetic checks compared 768 eligibility combinations with the original guard. Mocked callbacks checked concurrent confirmation and stale selection. No requests or database writes. Pending signed-in Preview, keyboard and touch across reference widths, field INP ≤200 ms and feedback ≤100 ms. No visual or performance score claimed.

## 23 December 2026 — Communication inbox

PR #1103 against b76db703. In Node 24.24 on Linux, 40 synthetic selection cases with 0–10,000 rows covered stale IDs, overlaps, retained manual choices and the 100-item cap. For 10,000 rows and the last 100 IDs selected, selection-only p95 over 100 samples after 10 warmups was 1.05 ms for the previous unbounded select-all and 0.20 ms for the bounded selection. Different output sizes by design. No real messages, requests or writes. CI on 38429bb2 passed the seven inbox, recipient and organisation picker component tests. A separate synthetic receipt test observed body focus after form replacement. Move focus to the mounted heading before paint and retain the original assertion. Pending signed-in Preview at reference widths, keyboard and touch checks, scroll and field timings. Targets visible feedback ≤100 ms and INP ≤200 ms. Visual and performance scores unverified.

## 23 December 2026 — Invoice selection and inline search

PR #1103, baseline d18bc4de, candidate with memoized contact labels. Node 24.24 Linux synthetic filtering only, 10,000 contacts, 10 warmups then 100 searches using 10 terms. p50/p95 3.24/4.83 ms before and 0.72/0.94 ms after, excluding initial index construction, rendering and network. Results matched across 70 query/scope combinations. Test first load, index rebuild on draft edits, page and filtered actions, keyboard focus, locked rows and cancellation in signed-in Preview at all reference widths. Targets INP ≤ 200 ms, LCP ≤ 2.5 s and CLS ≤ 0.1. Player release planning uses one lookup per draft row instead of scanning the team each time. Synthetic 1,001 activities and 500 eligible entries checked for repeat selection, removal and retention of disabled and unrelated entries. Check collapsed and expanded draft views before acceptance. No field, mobile, query or visual score verified.

## 22 December 2026 — People profile overview and internal collaboration

Owner requests richer Übersicht (including explicitly supplied gender) and internal @mentions. Nullable gender field, optional generic CSV mapping and manual editing, no inference from names, salutation or team, no rewriting of existing imported records. Summary surfaces identity/contact (permission-gated), membership and assignments; internal comments reuse the communication framework with a staff-only PERSON anchor, same-tenant active accounts plus people.view and people.manage; email/inbound paths explicitly deny PERSON, mention notification is in-app only and has no comment excerpt or profile name. Bounded recent history (50 + one cursor) and mention candidates, no invitation, consent, role or distribution changes.
Baseline: `60b0633de8e61925a5a66fe9d45449bff35644fa`. Target ≤1 s useful tab and API completion, ≤100 ms input feedback, 50 comments/read (plus one cursor), bounded candidate lookup. Pending exact-head CI, controlled additive STAGE migration with guarded runner, signed-in visual review and synthetic create/edit/mention validation; responsive and comparative performance scores unverified.

## 22 December 2026 — CI correction for split member/parent consent (D05 / D29 / D30)

Exact revision `b042d371b1cc49108a1c06225df6b8502c7892e0`: Vercel Preview and three governance workflows passed. Clubcorner import verification reported 222/224 Vitest tests passing; two test assertions were outdated: a secure-mail test rejected every image, including the new trusted SCE wordmark, while the editor test matched both the textarea and visible preview. Tighten the image assertion to exactly one same-origin static platform logo and reject injected markup or unauthorized remote images; scope the team-photo assertion to the visible member or parent preview, testing both. No runtime code, authorization, policy, data, provider or sending configuration changes in this correction.

The exact revision's independent CI runner passed the responsive synthetic flow at all 11 widths (320–5120 CSS px), with click-to-focus plus two animation frames 29–51 ms (median 38 ms; lab/single observation per width, not field INP). Re-run on the corrected revision. Signed-in hosted acceptance, baseline/candidate full-path metrics (including backend/database and resource efficiency), and score ≥9.5/10 remain unverified. Keep member distribution and scheduled/reminder sends disabled; no production promotion or test email before release gates.

## 22 December 2026 — Invitation-bound audiences, team-photo proposal and compact email branding (D05 / D29 / D30)

Follow-up to #1085 at `bba22d5ab143b0d04f90067e4b4df430dc8e868e`. Verified invitation subject/responder IDs now determine SELF vs GUARDIAN; public and synthetic forms do not offer the other role. Each retains explicit authority, objection, privacy and intent inputs, and the existing server verification. The synthetic admin preview allows separate Member and Parent journeys with reset on switching. Both email variants use the official SCE wordmark at 116×22 px, a same-origin static image (alt fallback, no invite token or tracking). FC Allschwil only: prospective, unsaved team-photo wording covers no response, refusal and withdrawal, effective face anonymisation and non-publication if still identifiable. Existing approved versions and sealed receipts are not changed; the replacement version needs separate approval. No automatic photo transformation is implemented.

Local Node 24.24 exact candidate modules: 5 template + 29 mailbox regression tests passed; 9 email markup assertions passed. Synthetic 1,000 warm mail renders per variant (100 warmups) baseline p95 0.0451 ms / 1,815 bytes, candidate 0.0070 ms / 1,990 bytes; provisional pure render budget p95 1 ms (not a network/browser/provider or independent performance score). Official existing image is an additional static asset fetch when remote images are enabled. Full exact-head CI and signed-in responsive acceptance (mobile and desktop), both approved test emails, and independent score ≥9.5/10 remain release gates. No member distribution, scheduled sends, reminder activation, provider, DB or retention changes; no live member data. ClubCorner reconciliation awaits new paired exports.

## 22 December 2026 — Consent introduction audience continuity (D05 / D29 / D30)

Follow-up to merged #1084 at `cac71296ff48079cc845d262228ff086474152da`. Member test mail previously opened the parent-only demo; the shared preview kept the child's sample identity and rejected an otherwise valid self-declaration. Both test mails now link to the identical signed-in preview route with audience-specific fictional anchors. Subject and responder remain consistent through code, authority and media choices, with the same declaration and choice components. An objection or mismatched basis stays in simulated review. No real invitation, member record or decision is created; no live campaign, scheduler, permissions, database, environment or provider configuration changed.

Local Node 24.24: 26 assertions passed against the pure candidate modules, including both anchors, identity bindings, mismatched authority, objection, unconfirmed authority/intent and rendered test CTA. Candidate-only 1,000 warm synthetic calculations (50 warmups, alternating audiences, one sample identity per calculation, no browser/database/network/provider) p95 0.033 ms, worst 1.871 ms; provisional pure-render p95 budget 1 ms. Full Vitest, exact-head CI, protected Preview and comparative responsive performance remain unverified. No 9.5/10 score assigned.

Open: signed-in test email to the approved login address, one member and one parent; verify actual received content and both demo journeys. Browser authority unavailable after one retry. Keep member distribution, scheduled sends and automatic reminders disabled. Further gates: signed-in staff and campaign acceptance, 72 contact exceptions / 22 unresolved player-pass matches (reconcile against current source; prior counts only), additional-address authority approval, provider/retention/wording and independent performance clearance. Explicit approval required for release and any live member operation.

## 20 December 2026 — Combined synthetic acceptance and live-runtime boundary

## 22 December 2026 — Accepted CSV snapshot is authoritative; ClubCorner removed as release dependency

Owner explicitly accepted the previously supplied CSV pair as the authoritative membership/contact snapshot and removed the requirement for fresh ClubCorner exports or external ClubCorner revalidation for the consent release. ClubCorner remains an optional import adapter, not an operational dependency after ingestion. New files are only required for actual membership/contact updates or a separately authorized import. This supersedes the earlier 14 December historical-only/fresh-pair release requirement. Preserve source provenance and original accepted bytes securely; no new import, export, deletion, contact rewrite or live delivery is authorized.

Continue internal SCE import integrity, exact tenant/subject/contact binding, duplicate/replay handling and recipient eligibility checks. Individual unresolved, missing, conflicting or ambiguous contacts remain held for explicit correction/review; an accepted CSV does not prove authority or media consent. The Clubcorner import verification CI workflow remains an internal regression suite, not a requirement for a fresh source connection. No waiver of recipient safety or policy checks.

PR #1085 exact head `8af8958a03cc90f8efb3f778ec0c7dae1e000cf3`: all four workflows and Vercel Preview green, 38/38 Vitest files and 224/224 tests. Synthetic responsive lab at 11 CSS widths 320–5120 px passed; click-to-focus + two animation frames 28–66 ms (median 35 ms, lab only). Signed-in isolated acceptance and independent end-to-end score ≥9.5/10 remain release gates; browser origin review timed out. Provider conditionally approved subject to privacy/DPA, actual minimal-access/bounce/retention decisions remain pending. No merge/promote before the release gates; both approved test emails only after clearance. Member distribution, reminders and scheduled sends remain disabled.

Draft #1061 integration baseline `b0be0e93bb92cfbf5964acc7a65a532da1f9d2e3`: all four exact-head CI workflows passed, including 429 native import/planning checks, 205 Vitest tests, 50 composed PostgreSQL checks, additive migration and immutability checks. Receipt download in simulated CI Chromium: 15 observations across 320–5120 CSS px, 25–55 ms, median 40 ms, all below the 300 ms budget. Not hosted or field evidence.

The new live runtime guard requires exact NODE_ENV=production as well as VERCEL_ENV=production, and the same canonical tenant identifier as public receipt verification. The exact combined baseline accepted a missing NODE_ENV; the new regression fails before the change and passes after. 23 related synthetic Node 24.24.0 checks passed (live runtime, invitation runtime, public registry/configuration, synthetic campaign). One generated synthetic tenant, 20 warmups and 200 interleaved valid evaluations per revision locally, no network/DB: baseline median/p75/p95/worst 0.160/0.226/1.478/3.830 ms; candidate 0.158/0.189/0.432/3.640 ms. Service-only budget <5 ms p95, provisional; no final 9.5/10 score.

Hosted signed-in review, field/hosted UI performance, additional-address authority lifecycle, provider and retention approval remain unverified. No shared or live settings, credentials, release or sending changed.

## 20 December 2026 — Current-source mailbox route binding check

Synthetic local Node 24 checks cover exact reviewed source membership, active subject and responder, exact canonical responder mailbox, approved `CLUB_MEDIA` wording, shared inboxes with separate subject bindings, Unicode delivery identities, stale and replaced review evidence, scope and key tampering, malformed inputs and absent identities. All 8 checks pass. The binding reuses the consent recipient hash and exposes no raw mailbox. It does not create authority, a guardian relationship, an invitation, a challenge, a decision or a delivery.

After ten warm-ups, 100 mocked create-plus-revalidate samples had a 0.65 ms median and 2.47 ms p95. Each operation uses five bounded read delegates; the combined sample uses ten. There is no per-row lookup loop. This is an isolated runtime sanity check only: no network, PostgreSQL, authentication, provider or hosted Preview was included, and there is no baseline because the route prerequisite did not previously exist. Hosted and database performance, persistent-route integration, signed-in acceptance and the 9.5 release gate remain pending.

## 20 December 2026 — Offline source coverage

Follow-up baseline `d8bbd109`: the inspector NFC-folded a source mailbox before recipient normalization, so two canonically equivalent but delivery-distinct local parts were counted as one. The candidate preserves the exact local part and adds red/green member and matched-player regressions plus explicit Unicode-variant exception counts. A valid synthetic two-file CLI run checks parsing and redacted count-only JSON; malformed-path output remains redacted. 7/7 focused checks passed locally on Node 24.24. Synthetic 2,000-member in-memory analysis, 10 warmups and 100 alternating runs: baseline median/p95/worst 14.585/21.032/56.843 ms; candidate 15.286/24.704/47.986 ms, below the 300 ms offline lab budget. This excludes disk/CSV process startup beyond the single CLI fixture and does not establish recipient authority, import approval or hosted performance.

Archive-identity follow-up (`e2c72774`): the offline inspector previously flagged only paired canonical variants, so a single decomposed mailbox that #1054's version-one archive cannot preserve lacked a matching aggregate exception. New source-only counters report archive-changing subjects, affected pairs, and all known pairs on those subjects, with duplicate player rows deduplicated. 8/8 offline checks (one new red/green), plus synthetic cross-PR source/graph/current coverage test (three checks passed on #1054 ae09ff88). Linux Node 24.24, 2,000 fictional people/800 player rows, 10 warmups and 60 alternating runs per variant; baseline→candidate median/p95/worst 21.898/38.731/66.867 → 23.091/32.669/82.318 ms, under the 300 ms offline budget. Existing counts identical (4,240 pairs); 240 affected subjects and pairs, 720 total pairs on affected subjects. No files from real people, SQL, network, provider, delivery, hosted or release clearance.

Windows Node 26.13, STAGE d50d605f, no network, database or browser. Synthetic in-memory comparison of reconciliation alone against reconciliation plus address analysis. One initial run and 25 alternating warm runs per scenario. Timings in ms (first / median / p75 / p95 / worst warm). 1,000 members and 1,000 matching players: 30/18/19/21/22 versus 53/34/36/44/44. At 5,000 each: 98/76/85/92/94 versus 184/137/151/167/167. Excludes disk, CSV parsing and process startup. Four native checks covered age boundaries, unknown dates, shared addresses, case variants, unresolved identities, player-only discrepancies and redacted CLI errors. No interactive changes or performance score. Physical-device and hosted campaign performance remain unverified.

## 20 December 2026 — Copper White module follow-up

Signed-in Windows Chrome on isolated Preview 735a724e with a synthetic club and 123 fictional people. Inspected login, directory, person, membership and import review, teams, roster, staff, calendar, communication, account, templates and signature. Access to training, finance, weekly planning and team documents was restricted or redirected. A ten-connection QA limit interrupted some checks, including sender and club lookups. The team detail passed on retry. Test login, role and sessions removed. No invites or deliveries.

The first visits to campaigns and announcements attempted an INSERT on an empty tenant. Both lists now return empty when no organisation conversation exists. Test both roles and preserve creation on draft writes. The read-only hosted retest is pending.

The communication and website module layouts now use the white app background. The local fixture renders both layouts with the seven-link communication hub and an empty website shell. Windows Chrome, compiled Tailwind, synthetic content, no network or throttle. Alternate 735a724e and this change, six renders each per width on one shared machine. First render / five-repeat median / nearest-rank p75 / worst repeat in ms for DOM insertion and synchronous layout. These are layout samples, not page load or input latency.

| Width | Previous | White |
| --- | --- | --- |
| 320 | 177.3 / 15 / 17.5 / 17.9 | 11.8 / 21.6 / 22.3 / 23.2 |
| 390 | 16.9 / 18.1 / 19.7 / 21.9 | 23.5 / 21.2 / 25.5 / 27.2 |
| 1440 | 10.6 / 21.9 / 23.3 / 26.3 | 16.8 / 16.7 / 18.2 / 23.4 |
| 3440 | 20.6 / 21.4 / 22.3 / 26.6 | 16.9 / 13.6 / 17.6 / 18.3 |

All 48 renders in the repeat comparison retained focus on the first link, no page overflow and the expected canvas colours. An earlier concurrent run had a 55.1 ms candidate outlier. The 16 ms median layout target remains open at three widths. No field, API, physical touch or full-route score. Release remains unverified.

## 20 December 2026 — Copper White login and module checks

Baseline 1b8a1276 and this revision on Windows with local headless Chrome, no network, synthetic React fixtures, no throttling. The login page fit at 320, 390, 768, 1180, 1440, 1600, 2560, 3440 and 5120 px. The primary control increased from 44 to 48 px with white on #A3501A and retained a 3 px keyboard focus outline. The first candidate wrapped the desktop headline to three lines. A smaller type cap restored two lines at every desktop width. The local login accessibility check reported no violations at 320 and 1440 px.

The dashboard fixture retained the 16 ms median layout budget at 320, 390, 1440 and 3440 px with 5.5, 6.4, 4.6 and 2.7 ms respectively. No measured controls overflowed. Login and dashboard layout each rate 9/10 provisionally. App-wide performance and the 9.5/10 release target remain unverified. Static checks cover legacy action colours and module surfaces. Test signed-in workflows and true mobile input on isolated Preview before release.

## 19 December 2026 — Copper White component review

Compared Alpine Blue 7e27a08c3c with Copper White in this revision on STAGE 924a01248b. Windows headless Chrome, local Tailwind and server-rendered React, no network or throttling. Fixture with greeting, shared section, primary action, four agenda items and 50 synthetic people with wrapping roles. Links stubbed. Target median layout below 16 ms and zero page overflow.

| Width in px | 320 | 390 | 768 | 1180 | 1440 | 1600 | 2560 | 3440 | 5120 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Alpine baseline ms | 5.8 | 2.5 | 6.2 | 4.9 | 7.5 | 3.6 | 3.3 | 3.1 | 2.9 |
| Copper with concurrent tests ms | 8.3 | 6.4 | 10.2 | 9.1 | 8.1 | 5.7 | 7.3 | 4.9 | 7.6 |
| Copper alone ms | 3.2 | 3.0 | 5.1 | 4.0 | 2.7 | 2.5 | 2.7 | 4.4 | 4.2 |

Nine insertions with synchronous layout per width. No overflowing page or clipped groups. Print and forced colours have no decorative image. The login form fits at all nine widths with a 44 px action and visible keyboard focus. Header checks at 320, 390, 768, 1440, 3440 and 5120 used four fictional marks (wide, tall, round and white transparent) and an initials fallback. Keep original logo proportions, use a faint edge for white logos and keep the shared greeting free of sport imagery.

Provisional local component ratings out of ten are 9 for hierarchy, fidelity, clarity, mobile and accessibility. Overall workflow and performance scores remain unverified. These timings exclude loading, data and navigation. Check dashboard, finance, people, login and review forms with real translations, touch and keyboard on a signed-in isolated Preview before release.

## 18 December 2026 — Role pills and parent contact review

Compared STAGE ad15fd51 with the role and email changes in this revision on Windows, headless Chromium, local React fixture, no network calls. Fifty synthetic import cards with guardian controls, seven rerenders per width. Median render times in milliseconds were 126.9 → 81.1 at 320 px, 147.6 → 75.4 at 390 px, 141.1 → 61.9 at 1440 px and 117.5 → 56.7 at 3440 px. Candidate role groups wrapped with zero horizontal overflow and 44 px selects. Baseline ran first, so these timings do not establish a speedup.

Focused synthetic tests cover multi-role directory cards, unresolved import assignments, independent guardian slots, conflicting addresses and editable suggestions. Performance, responsiveness, visual design, UX and overall quality remain unverified against 9.5/10. Before release, measure signed-in load, parsing, interactions (200 ms), cached responses (300 ms), server, database and resource use on an isolated Preview. Check scrolling, touch and keyboard use on real devices and long labels in the full directory.

## 19 December 2026 — Signed-in directory and import review

Signed-in testing on isolated Vercel Preview 3a495a03, Windows in-app browser, normal network, fictional tenant and read-only database role. Deployed 924a0124 has no file differences from the tested head. The directory displayed all 123 assigned people after expanding three times. The filters returned 104 players, 28 staff, nine dual roles and no unassigned people. No repeated pills or team tags. No horizontal document overflow or clipped role groups at 320, 390, 1440 or 3440 px in the staff filter or import review.

The synthetic 724-person pair showed 132 registrations, 22 unmatched registrations and 15 pages. The staff preview selected 28 people and held 696. A three-person sample suggested both expected parent fields, kept a conflict blank and cleared all drafts after file replacement. Exact email values were checked in component tests because the browser masked them. The confirmation control was absent. No import or delivery was attempted. Warm sample review took 521 ms and the larger review 606 ms including browser automation. The first transition to the import page took 1.82 s including automation. These are single wall-clock observations, not field INP or server latency. The local baseline is below. Full performance and field scores remain unverified.

Follow-up candidate on 924a0124 passed targeted synthetic tests for personal coach choices through graph construction, held peers, mixed and stale input rejection, separate league choices and guardian data. Recheck signed-in long lists, mobile selects, keyboard, and role counts on the follow-up Preview. Preserve 200 ms interaction and 300 ms warm API targets.

## 20 December 2026 — Contacts-only coverage

Baseline 784cefb0 showed zero role totals because assignments are intentionally omitted. The candidate shows aggregate address coverage in this mode. It uses the existing SCE email identity rule, preserving local-part case and folding domain case. No addresses are returned. The two-page regression held an uncertain identity and an unmatched pass. Two people accounted for five person/address pairs, four distinct addresses and one shared mailbox. No team, guardian, staff or membership assignment was needed.

Linux Node 24.24, Papa Parse 5.5.3, local synthetic authorization and tenant snapshot. Three alternating runs per revision of all 15 pages, 724 people, 42 F2 tournament rows for 14 players, no network or SQL. All candidate pages reported 1,448 pairs, 1,086 distinct addresses and 362 shared. Target 100 ms for the local review computation. Across 45 calls median / p75 / worst went from 27.23 / 38.09 / 85.28 to 24.72 / 28.79 / 50.37 ms. First calls 66.54, 50.93, 38.09 versus 43.30, 41.95, 50.37 ms. No speedup claim. Hosted sign-in, responsive layout, physical input and overall score remain unverified.

Follow-up on c4863472: two fictional people with a repeated dot in the address domain were counted as covered even though consent recipient validation would reject the addresses. The contacts-only candidate holds both, preserving the valid and missing-address people and excluding the held addresses from totals. Three alternating local runs per revision using the same 724-person fixture and all 15 pages (45 calls each) measured median / p75 / worst 33.70 / 43.13 / 85.12 ms versus 32.08 / 39.96 / 91.44 ms. All were under the 100 ms local budget. The existing assignment-mode validator remains unchanged. No real data, network, SQL or sending. Hosted retest and final performance score remain pending.

Archive-identity follow-up on 0d16de6c: red/green synthetic member and matched-player tests reproduced acceptance of a decomposed mailbox that the existing NFC archive would silently change. Contacts-only review now holds both affected subjects; independent composed and shared-mailbox subjects stay included. Graph construction and persistence reject an archive-changing raw destination rather than mint current provenance. No historical fingerprint/normalizer change. Linux Node 24.24, real CSV parser, 724 fictional people/42 player registrations, 20 warmups and 50 alternating runs per variant, baseline → candidate median/p75/p95/worst 37.67/46.61/73.97/90.68 → 35.14/45.06/70.79/77.52 ms, local 100 ms warm budget. Earlier separate 15-page cold first calls 115.33/120.38 ms exceeded 100 ms; no cold, hosted/SQL, browser, overall score or release clearance. Two focused regressions passed locally; existing malformed-address regression still passes. Exact CI must verify the Vitest and disposable PostgreSQL checks. No real data or delivery.

Campaign mailbox follow-up on d6029592: six red synthetic checks covered competing responders on one subject/mailbox, inactive conflicting identities, atomic preparation, previously prepared queues and a sent copy with cleared envelope and a changed canonical address. All 50 focused native checks passed after the correction. Verified separate subject invitation bindings, distinct mailboxes, unchanged authority requirements and zero sending. Linux Node 24.24, in-memory preflight only, 30 warmups, alternating revisions: 25 subjects / 100 rows, 400 calls each, p95 0.567 → 0.283 ms; stress 5,000 rows, 100 calls each, p95 39.603 → 29.079 ms, worst 83.690 → 37.124 ms. These fit the 100 ms local computation budget, not a hosted API score. Additional archived addresses still require explicit current subject/address authority handling.

Queue performance follow-up on c3422c45 (identical consent source on synchronized head 5046c861): five red checks for the bounded batch query, terminal-only exclusions, missing/crossed/foreign/duplicate associations, disputed or over-cap authority histories and expired/revoked links. All 107 focused native checks passed. With 25 pending synthetic deliveries the unchanged queue output now uses three reads instead of 51 (27 to three for 13 pending, one unchanged for a fully terminal queue). Linux Node 24.24, 30 warmups, 200 alternating calls per revision on in-memory mocks, p95 3.543 → 3.197 ms for 25 pending, 2.350 → 2.142 ms for 13 pending and 0.471 → 0.726 ms for zero pending; worsts 10.622 → 47.935, 4.558 → 15.944 and 1.721 → 10.858 ms respectively. All adhered to the 100 ms local budget. With an artificial 8 ms per mock database read and 10 calls per revision, p95 554.419 → 66.310 ms for 25 pending and 254.713 → 27.566 ms for 13 pending. This models round-trip cost only. Hosted API latency, actual database plan, physical-device acceptance and final score remain unverified. The dispatch claim and reminder checks are unchanged. No data, provider or sending access.

## 18 December 2026 — Signed-in import and directory filters

PR #1044, [isolated QA Preview](https://vercel.com/mds-projects-462da62c/sce-1044-qa-e623d971/48a1sqU6nU7GvJAMVsL64vbchWZf) at e623d971. The signed-in fictional operator reviewed 724 people and 132 player registrations for 28 teams. The first confirmation created 95 people and 99 squad assignments. The second created 28 people, 11 squad assignments and 28 team staff roles. History showed 629 and 696 held people respectively and 22 unmatched registrations per review. The first two exception pages displayed references and reasons. Both repeated selections were recognized as completed. Two persisted graph confirmations remained. All 110 squad links were private and excluded from match plans. No staff document or attendance rights, additional logins or deliveries were created. The operator was disabled after sign-out.

The hosted directory showed 123 people but both role filters returned zero. A player detail showed the two expected teams. The directory read now includes active-season squad and internal staff data for the same tenant. No write or access change. The two regression tests failed before and passed after the fix. All 37 focused tests passed. Windows Vitest/jsdom rendered an anonymized projection of this synthetic QA dataset using a mocked database response. Six rounds of three filters returned 104 players, 28 staff and zero unassigned, including nine dual roles.

Performance remains unverified. The first 40 records and subsequent 40 were checked on the baseline. Recheck these counts and role filters on a new signed-in Preview, then measure the manifest's 100 ms feedback, 300 ms warm server and 2.5 s cold LCP budgets, payload, SQL counts, interaction and scroll at 320/390/1440/3440 px. No browser timings, throttled mobile results, concurrency results or release score claimed.

## 18 December 2026 — Split import database regression

PR #1044 at 1f800933, STAGE base b108c3b1. Rehearsed the 17 PR migrations locally on an empty database generated from the base schema. Transaction rollback passed. The migrated tables matched all 196 column names, underlying types and nullability across 18 feature tables in the head schema. This does not verify shared migration history.

Windows, Node 26.13, Prisma 7.7, local PGlite over loopback. Four fictional directory entries and three player registrations exercised the real tenant snapshot with a simulated operator. Two separate confirmations, a stale selection, a revoked SFV mapping and two retries passed. The combined review found three existing people and no new contact snapshots. No application or UI change. Timings and scores remain unverified for signed-in hosted use.

## 18 December 2026 — Partial import selection

Baseline 2eaa58bd passed all four workflows, 182 Vitest cases and the disposable PostgreSQL checks. All 15 CI receipt downloads were verified in 28–131 ms. In three independent Windows Chrome fixture runs, 9 of 45 exceeded 300 ms, p95 510 ms. A plain page saving the same synthetic file had p95 533 ms, 15 of 45 over budget. Keep the device-performance gate open.

Four selection regressions were reproduced and all 40 focused tests passed after the change. Reject unsupported, duplicate or unacknowledged choices before loading a snapshot. Preserve earlier unfiltered recovery keys. Exercise the changed confirmation and held identities in disposable PostgreSQL. Windows headless Chrome rendered a 50-row synthetic page at 320, 390, 844, 1440 and 3440 CSS px with the server action mocked and networking blocked. No horizontal overflow. The earlier toggle took 20–121 ms. The candidate took 41–86 ms to toggle and 62–116 ms including both selection changes in the first comparison. These single observations do not establish a percentile or a release score. On de4cc5ab the shared form selector overrode the initial height rule. The scoped correction rendered a 44 px target at 320, 390, 844, 1440 and 3440 px with zero horizontal overflow. The final Windows check of the 50-row fixture took 271, 130, 130, 294 and 199 ms respectively for the toggle and two selection changes. The earlier campaign audit timeout passed on an isolated run (2/2). Hosted import confirmation still requires a separate acceptance database and authorized test operator.

## 18 December 2026 — Download cleanup and database acceptance

After synchronizing the PR with STAGE, GitHub resumed all four workflows on 0afc86b5. Ten signed downloads completed in 35–183 ms each before the browser stopped emitting downloads. A standalone Windows headless Chrome control with no SCE code reproduced 10 files for 15 clicks twice. Two separated groups produced all 15 files twice. Check release of the first eight object URLs before resizing for the next group, then check all 15 releases. Keep a single page, one submission, the complete width sequence, the original timer including actionability, cryptographic verification and the 300 ms budget.

The local candidate passed 108 tests in 21 suites and 27 targeted native checks. Three of 15 Windows headless Chrome fixture downloads still exceeded 300 ms (339, 349 and 383 ms). This is not device or CI clearance. Extend disposable PostgreSQL coverage to a player and trainer sharing one identity across confirmation and retry, and to the 30-minute campaign approval boundary, replay, renewal, cancellation and audit rollback with delivery disabled.

## 18 December · Vereinsentwicklung navigation in Frankfurt Preview

Compared 0651fd1ad with 8fd7fa441 (parallel authorized overview reads and deferred phase creation) using two synthetic users, 1,000 tasks, three goals and three phases. No production changes. Alternating build order, six rounds per layout plus six reversed desktop rounds. Each user visited Phasen twice, Übersicht once and Ziele three times per round. Browser viewport tests, no device hardware. Times in ms, baseline → candidate p75.

| Width | Übersicht | First Phasen | All Phasen | Ziele | Candidate feedback | Worst transition |
| --- | --- | --- | --- | --- | --- | --- |
| 390 | 465 → 385 | 503 → 432 | 346 → 335 | 192 → 124 | 31 | 1425 |
| 1440 | 303 → 395 | 416 → 508 | 325 → 295 | 112 → 137 | 39 | 1692 |
| 3440 | 269 → 283 | 454 → 381 | 289 → 299 | 140 → 105 | 37 | 957 |

288/288 completed, 286 within one second. Zero measured CLS and horizontal overflow. Phase creation opened and discarded drafts at 320, 390, 1440 and 3440. First desktop Phasen p75 varied by order (425 → 517 then 383 → 306). Investigate pooled desktop regressions before promotion.

390 px, 4x CPU slowdown, 80 ms latency, 10 Mbps, warm server. Initial Phasen LCP 3132, five reloads p75 1864 and worst 3740. Übersicht 1852 then 628 p75. Separate alternating fresh-cache check (four opens each) Phasen 2724/2376/1320/1844, Übersicht 2160/1316/1428/1188. Keep 9/10 open pending stable mobile reloads, cold function evidence and desktop retest. Local logs under .tmp/noon18-{pair,desk,slow,repeatcheck,form}.log. Temporary test data removed.

## 18 December morning - Authenticated startup and mobile rendering

Frankfurt Preview only. The smaller read client retains full-client fallback for writes and unsupported relations. On two simultaneous fresh mobile sessions opening Ziele, client initialisation was 69/71 ms at 1de6f04ef versus 307/327 ms at 0ff9f65e7. Authentication took 419/419 ms versus 745/768 ms. The separate early connection experiment failed to improve authentication and was reverted.

The 54 authenticated route samples at 1de6f04ef completed in two runs with no horizontal overflow. Mixed-route first/repeat LCP p75 in milliseconds was 1,244/780 at 390 px, 616/668 at 1,440 px and 660/556 at 3,440 px. Two initial mobile visits still took 5,156 and 5,108 ms including about 2,700 ms before DNS. Keep these outliers in the results. In reverse viewport order with fresh browsers, desktop opened on a cold pool in 2,100 ms. Ultrawide and mobile opened on warm pools in 1,124 and 824 ms. This does not establish a device-specific proxy issue.

With a cold pool, 4x CPU slowdown, 80 ms latency and 10 Mbps, mobile Ziele took 4,316 ms despite just 18 ms in proxy lookup. The document finished at 1,718 ms and the heading appeared at 4,144 ms. Five reloads had p75 of 684 ms. The cold path misses the 2,500 ms budget. Inspect blocking styles and script execution before claiming 9/10. Local evidence includes .tmp/night18-merged-browser.log, .tmp/night18-proxy.log and .tmp/night18-2t803qxuz-limited/. All measurements used synthetic data.

## 18 December 2026 — Pressed receipt target and download latency

Baseline 86b7a712. The isolated Preview alias matched the ready build. The import changes do not touch receipts. On Windows headless Chrome using the archived synthetic signed receipt and local Vite build with all requests intercepted, the shared transform shrank the held 390 px download target to 43.90 px. Raising the minimum to 46 px restored height but left a repeated tap delay. A diagnostic with all motion disabled reduced mobile median total from 383–416 ms to 110–114 ms across four alternating blocks of 12 trials.

The candidate suppresses only the transform on the receipt button. The pressed target measured 44.80 px. The regression holds the button through transition completion and checks the active state after all timed downloads. At 390 px, after one initial file and 20 repeats per variant, pre-input median fell from 294 to 42 ms and total median from 390 to 149 ms versus the taller animated control. Total p95 fell from 500 to 379 ms. Three mobile repeats exceeded 300 ms, with 248–413 ms from link activation to disk read. At 1440 px the candidate median was 142 ms and p95 196 ms. Two additional sequences of 15 downloads at 320–5120 px all matched the fixture with no clipping or extra submissions. Six exceeded 300 ms. Timers and thresholds are unchanged. Performance remains open pending CI and device evidence.

## 18 December 2026 — Import exceptions and campaign acceptance

Baseline 541be777. Four GitHub checks passed, including 180 Vitest cases. On its isolated Preview, the active operator reviewed three fictional people. Two missing responders were held and one guardian qualified. Only one encrypted invitation was prepared. History recovered the same preparation after reload. Cancellation created an audit entry, revoked the link and cleared the encrypted data to an empty object. Both synthetic campaign rows were cancelled with zero attempts. The answered recipient could not be selected for a reminder. Staff review had no horizontal overflow at 320, 390, 844, 1440 or 3440 CSS px. Deactivating the operator redirected the open session to login on reload. The directory-only fixture saw four entries and ordinary directory emails, with no campaign or import controls. Both users and memberships were disabled again.

A synthetic CSV with both E-Mail Elternteil and Guardian Email silently selected the first column. Two red tests now pass for selecting the second column or explicitly skipping both. All 24 focused tests passed. In Windows headless Chrome, one 2,000-row synthetic CSV per width, local Vite bundle, no network, no database write, file selection to review control visible in ms was 110 → 141 (320), 82 → 80 (390), 107 → 80 (844), 84 → 86 (1440), 91 → 94 (3440). The candidate blocked review until resolution and fit every tested width. Single observations are not p95. Hosted import confirmation was not exercised. The Preview does not have the separate Clubcorner acceptance binding or the import operator permissions.

Receipt performance remains open. In CI on 541be777 all 15 files verified. At 390 and 1440 px, 305 and 374 ms exceeded 300 ms, with 255 and 367 ms before input and 39 and 5 ms from link activation to file read. A Windows experiment with the synthetic fixture compared 30 downloads per scrolling mode. Total p95 was 1060 ms with smooth scrolling and 1059 ms without. Click to link p95 was 3 and 2 ms. Keep the end-to-end budget. No scrolling change or verified performance score.

## 18 December 2026 — Hosted guardian journey and initial link state

Verified 046d6a09175f1d3ef76df76f6f986efe9183bbbb on the isolated feature branch alias at deployment dpl_CEy9MuRDeiuHYVaNmUSTVSAMQruz. All four GitHub workflows passed, including 178 Vitest tests. Only the synthetic Preview inbox key was renewed. The public verification key stayed unchanged. The Windows in-app browser used one fictional guardian and child, a private encrypted test inbox and a dedicated template copy.

- A fresh mailbox challenge and guardian declaration led to unselected media choices. Nine refusals were followed by six grants and three refusals. After retiring only the copy, the form offered withdrawal or no change. Six withdrawals left three refusals and no active grants.
- The three downloaded JSON files contained 6,432, 6,438 and 6,184 bytes. The offline verifier accepted each against the independently fetched public registry and rejected a changed decision and a different tenant. Receipt IDs and payload hashes matched storage. All 24 decision rows matched receipt choices and authority evidence. All three receipts recorded the separate privacy acknowledgement.
- The original wording stayed approved. The test invitation was revoked and there were no external delivery attempts. The downloaded confirmation action fit at 320, 390, 844, 1440, 3440 and 4096 CSS pixels, measuring 47–48 px high. The hosted browser capped the requested 5120 width at 4096.
- At the initial render, a valid link briefly displayed an expired-link warning before hydration. The regression test reproduced it in the server markup. The candidate renders the same loading status used during the public request until the browser has checked the fragment.

Performance remains unverified. On 046d6a09, CI Chromium passed 15 file integrity checks across 11 widths. One 1440 px sample took 393 ms against 300 ms, including 382 ms before pointer input. The repeat took 33 ms. The separate Windows lab used Chrome, Node 26, PGlite, intercepted local requests and one guardian across 320–5120 px. Of 72 downloads, 21 exceeded 300 ms. Event p95 was 279 ms, file-ready p95 550 ms and maximum 626 ms. Two local saves exceeded 300 ms (398 and 397 ms). These samples include runner and local storage costs. Measure on devices and under concurrent hosted load before scoring. Signed-in staff, campaign, real-source and operational gates are separate.

## 22 December 2026 — Weekly report snapshot revalidation (D21)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. A weekly administrative report previously used the claimed operator/setting snapshot after the count queries. Recheck the exact active tenant operator, login mailbox, permissions and enabled report settings plus previous report marker immediately before provider handoff. A changed/disabled/null setting or changed recipient aborts the stale attempt. Mark lastReport only against the same operator/settings/previous marker after a successful provider result. Fail closed for invalid/future report timestamps. Existing provider idempotency key and distribution gates remain unchanged. The check is not atomic with the external provider; actual provider receipt/deduplication across dates, automated retry policy and SQL/hosted acceptance remain open. No live report or member email was sent.

Local synthetic Node 24.24: 14 assertions passed (7-day boundary, disabled flags, changed settings, changed/completed report marker, invalid/future clocks); 50 warmups/1,000 samples per variant, p95 0.00034→0.00099 ms for pure calculation, below provisional 1 ms budget. Candidate adds one exact settings read and fresh operator/permission resolution only when a weekly report is due; no SQL, provider or hosted timings measured. Full CI plus independent 9.5/10 performance remains pending. No environment, schema, provider, permissions or production data/configuration changed.

## 18 December 2026 — Consent database acceptance and recovery

Baseline d0e7048c. Local Windows, Node 26, headless Chrome at 390 × 844, no external traffic. The real invitation component used an intercepted transport to the configured public handler with Prisma, a disposable PGlite database, seven consent migrations and synthetic tenant/person tables. One synthetic guardian verified a mailbox challenge, acknowledged privacy terms, denied nine uses, granted six and then withdrew six after retirement of the test template. The three remaining purposes stayed denied. All three receipts matched stored envelopes and decisions. Two browser downloads per receipt were byte-identical. The offline verifier accepted all three against the separate test registry. Altered decisions and a wrong tenant failed. Handler retries left three receipts and 24 history rows. The CI route scenario now checks this history using dedicated media wording.

Four inconsistent replay summaries were accepted at baseline and rejected by the candidate. The import recovery, review holds and hold history suites passed 23 tests. With a stub lookup and synthetic rows, 200 warm iterations after 50 warmups measured validation p95 of 0.046 → 0.045 ms for one held person and 0.008 → 1.38 ms for 1,998 held people. The additional scan validates the full manifest within the 2,000 person cap. This excludes SQL, parsing and network latency.

A second disposable database applied all 15 consent migrations, with synthetic base tables and no provider. Eleven reminder checks covered foreign scope, unconfirmed delivery, the cooldown boundary, eligibility, pending and uncertain rounds, retry of the current round, renewed cooldown, count cap and removed guardian relationship. Delivery statuses were seeded locally.

These results do not establish deployed readiness. Hosted private inbox, authenticated staff workflows, real device and load checks, full performance scoring and owner acceptance remain open. No live imports or external delivery.

## 18 December 2026 — Signed receipt envelope validation

On 4cd013e4 the browser accepted extra publicKey and downloadUrl fields and two unusable key identifiers. The download now requires exactly the five envelope fields and a key ID supported by both signer and trusted registry. All six native transport checks passed, including a valid reordered retry with unchanged request data. Signature verification remains server-side and independently available offline.

Node 24, archived synthetic receipt, intercepted requests, 200 valid responses after 20 warmups. Transport p95 was 0.264 ms before and 0.303 ms after against a 100 ms lab budget. Protected Preview interaction and device timing remain unverified. No release score.

## 18 December 2026 — Refusal and withdrawal during a save

At 36fdf741 four synthetic regressions exposed retry prompts for decisions that could not succeed unchanged. The HTTP handler now returns the same private unavailable response for retirement during a refusal, incomplete media selections, conflicting request replays and attempts to override another representative's refusal or withdrawal. Temporary storage errors still permit a retry. A withdrawal across retirement recorded exactly six media decisions, including after a simulated transaction rollback. Replaying in reverse order added none.

49 focused native tests passed in Node 24 with an in-memory database substitute and no network or delivery. Synthetic HTTP p95 in ms before / after for 200 observations per case after 20 warmups (300 ms budget) was 1.192 / 0.833 for late retirement with one rollback, 0.336 / 0.339 for incomplete withdrawal, 0.374 / 0.264 for a changed request, 0.259 / 0.245 for storage failure and 0.245 / 0.312 for withdrawal. Protected Preview interactions, actual database contention and device timing remain unverified. No release score.

## 18 December 2026 — Browser feedback and file timing

At 559ec140, CI Chromium passed all four new viewport sequences and 176 tests in 30 files. Synthetic failure feedback took 21–31 ms, retry 16–32 ms and withdrawal completion 19–30 ms against 100 ms. Review took 27–46 ms. No external requests. Two of 13 downloads exceeded 300 ms. At 1440 px, 369 of 374 ms preceded input. At 5120 px, 236 of 456 ms preceded input and 219 ms elapsed from link activation until the test finished reading. The previous timer waited for Playwright action completion before reading, so it could attribute that wait to the file.

Start the read on the download event and track both completions. Keep the 300 ms total budget, log the event, path, read and any remaining automation time separately, and repeat 5120 px with and without a resize. Synthetic Node checks passed for both completion orders. Confirm in Chromium CI and on devices. Protected Preview interactions and field metrics remain unverified.

## 20 December 2026 — Signed-receipt transaction mailbox binding

Follow-up: the atomic submission and replay gate now also requires the exact latest declaration for the verified mailbox session and approved policy wording. A newer same-session declaration (including withdrawn signing intent, which is not a staff-review hold) invalidates the earlier proof before or after receipt storage. No partial decisions or receipts are committed; existing signed receipts remain unchanged. Native regression reproduces the stale-proof bypass and disposable PostgreSQL exercises the actual public route. Added one bounded latest-declaration read per gate; CI and hosted performance are distinct release checks.

Reproduced stale responder address after the verifier generated a proof in a full synthetic service mock. Current mailbox/session is now checked inside the same serializable gate before and after choices and receipt/replay; exact declaration evidence and policy scope required. Six new native tests pass, including changed email, resend/session invalidation, policy/proof mismatch, rollback after receipt storage, stale replay and retired-wording withdrawal. New real disposable PostgreSQL route assertions pending CI. Local full mocked service with actual Ed25519 sealing (250 alternating samples after 30 warmups): baseline/candidate median 0.935/0.991 ms, p95 2.418/2.578 ms, max 3.582/6.928 ms; the existing reader adds three bounded delegate reads per gate, twice per submission. Not hosted SQL, network or browser acceptance. No UI changes, no provider activity, no new quality score.

## 18 December 2026 — Consent recovery across rotation

On 3c77f6ff, offline Chromium CI recorded 29–48 ms for review click to focus plus two frames across 11 widths. The first 1440 px download took 379 ms against 300 ms, including 374 ms before pointer input. The repeat took 47 ms. Retain the slow sample and check again on devices. The baseline did not measure submission feedback through rotation.

Extend the intercepted synthetic flow to expired and verification states, the retry alert, retained choice, successful retry and withdrawal confirmation. At 320×640 and 390×844 rotate before retry and return to portrait on withdrawal review. Use keyboard submission at 1440×900 and 3440×1440. Require unclipped controls and feedback, ≥ 44 px phone control height in both orientations, focused completion and no external requests. Record each click to rendered feedback plus one frame against a 100 ms lab budget in CI. Protected Preview, physical devices and field performance remain unverified. No release score.

## 22 December 2026 — Renewal review holds on unavailable policy (D20 / D27)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. Dispatch reporting treated zero/multiple approved media templates as renewal for every historical answer. Align the read model with the existing recipient review: at most 21 approved rows retrieved; a single integrity-verified CLUB_MEDIA version among no more than 20 valid approved versions is required. A missing, ambiguous, corrupt or over-limit policy is shown as a policy hold, not renewal; bulk first-invitation preparation is withheld in that state. The same historical decisions, audit evidence and explicit review/send authorization remain authoritative; no consent or approval state is changed. Actual renewal policy and member distribution require separate owner approval.

Local Node 24.24 synthetic modules (locally adapted import suffixes only), 16 assertions passed for one media policy, same/different/no prior version, zero/ambiguous/corrupt/over-limit policies. 50 warmups, 2,000 local in-memory samples per size, p95 raw baseline filter → candidate integrity verification: 0.0006→0.061 ms for one template and 0.0016→0.620 ms for 20; worst candidate 3.84/3.22 ms; provisional policy-check p95 budget 5 ms. Bounded existing template query, hash projection added, no extra SQL calls. No database/browser/network or field timing evidence. Full CI, protected responsive signed-in review and independent 9.5/10 gate remain unverified. No live imports, emails, schema, provider, environment, or production configuration changed.

## 20 December 2026 — Reminder recipient evidence

On b145ad1d two sent records referencing the same provider UUID counted as confirmed after just one message lookup. The candidate requires distinct evidence before checking suppression. Synthetic regression failed on the baseline. All 13 candidate adapter tests passed including mixed-case duplicate UUIDs, malformed IDs, original-only and two-message checks. Invalid evidence does not enable a send.

Linux Node 24.24, local Response mocks only, 100 warmups and 1,000 alternating checks per revision per case. Valid two-message checks kept three mocked GETs each. Median / p95 / max in ms went from 0.0354 / 0.2643 / 27.8165 to 0.0358 / 0.2798 / 3.2334. Repeated IDs went from two calls to zero, with p95 from 0.2053 to 0.0143 ms. No provider latency or permission evidence. Retry behaviour against the approved provider remains unverified.

STAGE 924a01248b accepted a message with one correct To address and extra CC or BCC recipients. Both new regression cases failed there. This revision holds the reminder for review on additional, missing or malformed copy fields for either the original or latest reminder. All 11 local adapter tests passed, including 24 combinations of field, value and message position.

Linux Node 24.24, simulated provider responses only. For a two-message check, after 100 warmups, p95 for 1,000 local checks was 0.63 ms on the baseline and 0.24 ms on the candidate. Both executed three mocked GETs per valid check. No extra calls or new UI. This measures local processing only. Provider latency, sender permissions, production policy and operational acceptance remain unverified. No messages sent.

## 18 December 2026 — Reminder history and lease recovery

On e3145083 a retry with 100 prior cancelled rounds counted its own row as overflow. A database abort recording the provider check could leave an unused attempt claimed. The retry now excludes its own ID before the 101-row lookup. A genuine overflow still holds. Before handoff, a recognized rollback releases only the same worker's claim. Lease cleanup retries at most once on a confirmed rollback. A staff action is still required for delivery. After a simulated handoff, failed persistence keeps the attempt uncertain.

Three new regressions failed on the baseline. All 41 focused native tests passed with the fix. A separate 90-case matrix covered three prior states, three provider outcomes, five transaction abort forms and retained or lost ownership. No external calls. Node 24 in-memory synthetic fixtures, 500 alternating pairs after 50 warmups, unknown provider result p95 0.286 ms before and 0.307 ms after (local budget 2 ms). Signed-in Preview, external provider and actual database latency remain unverified. No release score.

## 18 December 2026 — Receipt interaction timing

On 237765df offline Chromium reported 308 ms at 390 px and 366 ms at 1440 px for the complete download action, above the 300 ms lab target. Both 6,436-byte synthetic files verified. The timing includes any wait for the button to settle or scroll into view.

Retain that measurement. Separately log time before pointer input, pointer to click, click to anchor activation and activation to completed file read on the same machine. Check 320, 390, 480, 481, 768, 1180, 1440, 1600, 2560, 3440 and 5120 px, then repeat the original phone and desktop widths. Require no horizontal clipping, ≥ 44 px phone targets, identical verified files, one submission and no external requests. The CI job records the individual samples. These are lab results with intercepted synthetic responses. Protected Preview and field metrics remain unverified.

## 18 December 2026 — Receipt file integrity and repeat download

On cdaff244 the offline verifier accepted conflicting decision fields, an escaped duplicate subject name and duplicate public key fields. The candidate rejects all three before seal verification, still accepts equivalent Unicode escapes and uses strict UTF-8. Seven native receipt tests passed. Node 24 local CLI startup plus verification of the archived synthetic receipt with its independent public registry took median 158 ms before and 152 ms after (slowest 175 / 212 ms, ten alternating pairs after two warmups, 300 ms lab budget).

The offline Chromium test uses the real public flow with intercepted synthetic responses. Check two downloaded files at 390 and 1440 px, suggested filename, exact content, independent seal verification, no extra submission and no leftover link. Record action-to-file timing against a 300 ms lab target. No application connection, live signing or delivery. Protected Preview download and device performance remain unverified.

## 18 December 2026 — Import identity and history limits

On 34691cf2, a synthetic 181-character name, matched pass number or person ID passed preview but failed worker validation. The shared check now preserves the 180-character boundary, flags embedded NULs and supports explicit holds. The import files were unchanged at 70ef5061. A second-page history check preserved 51 distinct 200-character IDs plus an unmatched 200-character pass reference. A 201-character reference or embedded tab failed before the snapshot read. References are never truncated.

Local Node 24 preview budget p95 ≤ 300 ms. With 2,000 synthetic people, one 181-character ID on the last person and 50 visible rows, the baseline included 2,000 and the candidate included 1,999 with one hold. Two runs of 30 alternating pairs after six warmups gave baseline p95 77.3 / 69.6 ms and final 61.3 / 61.2 ms. Fixture CSV reader and in-memory tenant snapshot only. Signed-in Preview, device and end-to-end database timings remain unverified. No release score.

## 18 December 2026 — Terminal refusal and withdrawal responses

On 0794b987, a revoked invitation produced a retryable 503 and the browser also treated an explicit 403 unavailable response as retryable. The submission handler now returns a generic unavailable result for invalid verification, revoked access or a stale refusal in withdrawal-only mode. The form uses its existing private-data-free fallback. Storage failures and throttling remain retryable.

Node 24 in-memory HTTP and transport checks alternated synthetic refusals and withdrawals. No network, database transactions or delivery. Across 100 samples per scenario after 10 warmups, p95 in ms before / after was 0.61 / 0.56 for missing sessions, 0.84 / 0.65 for revoked invitations, 0.41 / 0.40 for throttling and 0.28 / 0.36 for temporary errors (lab budget 300 ms). All 24 focused native tests passed. Added rendered regressions for both terminal paths. Protected Preview and real device timing remain unverified. No release score.

## 18 December 2026 — Responsive consent preview coverage

Baseline 34691cf2 had simulated DOM checks without browser layout measurements. The offline Chromium test builds the real synthetic preview and styles in memory. It covers 320, 390, 480, 481, 768, 1180, 1440, 1600, 2560, 3440 and 5120 px. Require no horizontal clipping, centred form ≤ 800 px, phone targets ≥ 44 px, keyboard focus on review and preserved edits. Capture review click to heading focus plus two animation frames against a 200 ms lab target. Skip when no local browser is installed. The test cannot establish field INP, loading or protected deployment readiness. Release scores remain unverified.

## 18 December 2026 — Import exceptions at the per-person limits

On d86c293f, 37 distinct team assignments or player contacts could pass review and fail the whole batch at the worker size check. Synthetic Node 24 checks cover default blocking, explicit exclusion, correction to 36, mixed team and function assignments, and 37 identical registrations counting once. The worker retains both limits. No live imports.

Local preview processing budget p95 ≤ 300 ms. For 2,000 synthetic people with 37 distinct player contacts on the last person, the baseline included all 2,000 and the candidate included 1,999 with one explicit hold. Median / p95 were 62.6 / 102.5 ms before and 60.4 / 103.4 ms after (30 alternating pairs after six warmups, fixture CSV reader, in-memory tenant snapshot, 50 visible rows, no network or database). Signed-in Preview review, history labels, device interactions and end-to-end timing remain unverified. No release score.

## 18 December 2026 — Reminder approval expiry and retry checks

On 4a33386c, malformed delivery events, contradictory provider results and a handoff exactly at approval expiry could reach the simulated provider. A serialization abort during the final eligibility read could permanently hold a retry. The fix requires confirmed delivery, treats the approval deadline as exclusive and restores the previous retry state on recognized transaction aborts. Staff must explicitly retry. All checks run again.

Node 24.24.0 with synthetic .invalid contacts, in-memory transactions and provider stubs. All four new regressions failed before the change. All 38 outbox and provider checks passed afterwards. A separate 60-case matrix covered three prior states, five database abort formats and four recovery outcomes including a concurrent successor. Four unrelated errors remained held. After 50 warm-ups, 500 single-worker handoffs measured 0.42 ms baseline and 0.46 ms candidate p95 against a 2 ms lab budget. No provider or database network calls. Deployed staff interaction, database latency and provider access remain unverified.

## 18 December 2026 — Signed receipt download integrity

Against 37d4cb5e, the browser transport accepted stale or malformed receipt responses and the verifier normalized reordered purposes before checking the signature. The transport now checks the tenant, request, choice set, displayed fields, seal format and payload digest before offering a download. The server and offline verifier check the Ed25519 signature over the supplied payload, preserving array order. The browser digest check alone cannot authenticate a signer.

Node 24.24.0, archived synthetic receipt and independently archived verification key. 16 focused checks passed locally, including altered array order with a recomputed digest, a valid receipt for another submission, and recovery after a damaged response. On this fixture, 500 local registry checks after 50 warm-ups took 0.76 ms p95 before and 0.65 ms after, within a 2 ms lab budget. For 1,000 submissions after 100 warm-ups, mocked transport p95 rose from 0.02 to 0.40 ms with the new browser-side checks. No additional network calls. These are local measurements without browser or network latency.

The interaction regression reads the JSON Blob after retry and verifies its seal and decisions. Protected Preview download and device timings remain unverified.

## 18 December 2026 — Refusal followed by withdrawal-only access

On e9f9abf1 the verified view retained the same session, text hash and expiry after retirement. The form could retain a refusal review or show its delayed success in the new mode. The form now resets when withdrawal-only access changes. An interaction regression checks the delayed response, explicit new choice, new request key and six media withdrawals.

Local Node 24 with synthetic records and an in-memory transaction fixture covered 512 grant/refusal drafts and 512 withdrawal drafts. Only the all-unchanged withdrawal was empty. A bundled refusal denied all nine purposes. Retirement blocked a fresh denial and a partial media withdrawal. An exact six-purpose withdrawal replay appended no decisions and revocation blocked further retries. Browser and performance ratings remain unverified on the protected Preview.

## 18 December 2026 — Import review performance with 500 new guardians

Compared df5c1348 with the guardian index change in this revision. The preview now indexes valid drafts and selected references once per request, instead of rebuilding the full list for each member. The index stays local to the authorized upload.

Local Node 24.24.0, single process, synthetic CSV with one missing contact every 23 rows, 500 drafts, 87,635 bytes of detail choices, 50 rows per page. A simple fixture reader and in-memory snapshot isolate planning from production CSV parsing, SQL, browser and network costs. Times in ms. Lab budget for four concurrent planning calls is 300 ms p95 per batch.

| Members | Calls per batch | Median before → after | p95 before → after |
| --- | --- | --- | --- |
| 1,000 | 1 | 80.9 → 26.6 | 89.6 → 32.1 |
| 2,000 | 1 | 108.9 → 57.4 | 123.9 → 66.4 |
| 1,000 | 4 | 272.5 → 103 | 365 → 132 |
| 2,000 | 4 | 434 → 186.5 | 483 → 224 |

20 timed samples per case after two single or one batch warm-up. Four-call batches alternated revision order and cycled through all pages. Serialized output hashes matched, with one snapshot read per call. The added regression checks a selected draft beyond the first 100 options on page 10 and held/included counts across 40 pages. No live imports.

Performance and responsiveness remain unverified overall. Still needed on the isolated Preview are rendered 320, 390, 1440 and 3440 px checks, interaction and loading metrics, API latency and database query counts. No release score inferred from this lab test.

## 17 December evening - Smaller People directory payload

A page-specific query keeps both tenant checks and active assignment filtering. Phone numbers, assignment notes, season records and redundant fields no longer travel to this directory. The header action receives no person rows. Full API and profile reads are unchanged. With 1,000 synthetic people and one assignment each, equivalent display/filter data matched across both query projections. JSON decreased from 473,341 to 258,061 bytes (gzip 19,177 to 12,673). This is an estimate, not a Next response capture. All 35 targeted checks passed, including combined function, team, organisation, status and email filters. The directory still receives all compact rows for global search.

## 17 December evening - People directory on large clubs

Personen renders 40 rows initially and shows 40 more per request with focus on the first new row. Search and filters still use all loaded records. Profile links in Personen and Mitglieder now wait for intent. Fixed collapsed mobile search and raised filter tap targets. With 1,000 synthetic people, React mount to first DOM rows at 320/390/1440/3440 measured 2726/551/152/138 ms before and 301/119/40/52 ms after (single runs, 4x CPU slowdown on phones, no network). Automatic prefetch eligibility 1,000 to zero with a stub Link, one on focus. No overflow. Last record search, expansion, reset and 17 local tests passed. Evidence in .tmp/person67-{width}.png. The server still sends the full list. No authenticated timing or writes.

## 17 December evening - Contextual task creation

Blank tasks in meetings, goals and contextual dialogs now open the rich editor on “Beschreibung hinzufügen”. Retain an empty submission field before opening, restore focus only if the user stayed there and reset on a new task. Existing edit forms are unchanged. The goal task card estimate fell from 172,872 to 26,623 initial gzip bytes. The shared form measured 19,753 bytes against a new 22,000 budget. All 50 local checks passed, including corrected coverage for the agenda and ordinary meeting forms. A synthetic browser fixture at 390/1440/3440 measured click to first frame containing the editor at 113/132/101 ms, repeat 32/27/29 ms. Confirmed no initial editor request, one chunk request across two opens, focus, serialized input and reset. Single samples without network or server saves.

## 17 December evening - First-load JavaScript for development and meetings

Kept generated Prisma enums as types only in shared review, task and visibility helpers and the sprint and creation UI. Isolated initial gzip estimates before and after in bytes: development overview 74,746 to 28,017, planning 110,205 to 63,664, phase detail 69,408 to 22,698, board 69,766 to 23,091, meeting workspace 120,367 to 73,768 and task creation 219,181 to 172,872. Shared bytes overlap. Do not add the savings. All 95 synthetic old/new workflow outputs matched including approval transitions. All 33 focused checks, 13 bundle limits and 21 performance checks passed locally. No deployment or authenticated mobile timing. The task composer still imports the rich editor eagerly.

## 17 December evening - Shared authenticated first load

Removed the unused active season query and its People import from the club header. A before/after run of the navigation function with 100 synthetic users in two clubs counted 100 to zero season lookups, with all four identity and access helpers still called 100 times each. The People pages retain their own season reads. All 53 local navigation checks passed across 10 suites, including the exact selected-season planner link and asynchronous mobile drawer. This measures helper calls only. Authenticated device timings still need a future approved environment.

## 17 December evening - Finance navigation regression coverage

Finance route checks now evaluate exact generated overview and report destinations, including the alias redirect, active tab and restricted visibility fallback. All 189 checks across 19 local reporting and overview suites passed after this test-only correction. No production or Preview changes.

## 17 December evening - Bounded forecast reads

Management overview, profit and loss, variance and detail now select only the pointed forecast with two fields per line. A synthetic fixture with 100 historical revisions verifies a single current relation instead of 101 versions and rejects wrong-parent totals and cutoff. No historical data changed. Local Finance reporting suite 188/189 passed, with one independent navigation test expecting literal route strings in source. No deployed latency claim.

## 17 December evening - Finance forecast first load

The dashboard timing section now reuses one authorised year and one expected-event list (previously three year reads and two lists in this section). Zeitplanung also shares the snapshot, removing a second sequential year and list read. No cross-request cache. Local synthetic checks passed 54/54 across five suites, including ordered rows, chart counts, one read per source and rejection before event access for another tenant. These are query counts, not deployed cold-start timings. Mobile, desktop and ultrawide end-to-end performance remains unverified.

## 17 December evening - Strategy and goal startup reads

The strategy list now starts unit labels, active portraits and permitted goal links together after loading strategies. Removed an unused relation count and indexed portraits once. With 1,000 synthetic strategies and two owners, the portrait lookup receives two IDs instead of 1,000. A blocked unit lookup previously delayed portraits and now runs alongside them. Denied roles caused zero reads and only distinct visible goal IDs reached the tenant-scoped link query. 25 local tests passed across six suites, then two additional access cases passed with the original startup check. No authenticated timings or database pool measurements for this change.

## 17 December evening - Goal and phase link startup

Goal and strategy titles, connected task links and phase navigation now defer speculative route loading until intent. Duplicate detail shortcuts stay clickable without scheduling a second prefetch. In a mocked Next Link test with 1,000 synthetic goals the initial 20 rows had 40 auto-prefetch eligible anchors before, zero after, one after title focus. This measures eligibility, not network requests. 44 local tests passed, including task reordering. Added the startup case to test:performance. Offline Chromium mounted the first title at 1340 / 1211 / 358 / 270 ms at 320 / 390 / 1440 / 3440 px (4x CPU slowdown on mobile). Each width retained 40 links, one eligible after focus, no horizontal page overflow. Screenshots .tmp/goal60-{width}.png. Isolated component with mocked routing and fixture CSS, not authenticated LCP or server timing.

## 17 December evening - Single session for notification startup

The header badge path previously called authentication twice outside the React request cache. The active tenant helper now resolves both recipient and tenant IDs from the same session, still loading the ACTIVE tenant and rejecting missing or mismatched IDs. No cross-request state. Local synthetic test confirmed 2 to 1 authentication calls, including isolated simultaneous identities. All 112 checks passed in 18 suites after correcting a stale icon assertion to verify the exact three glyphs used in the inbox and bell. The malformed lookup and finite mock failures before the change were synthetic, not evidence of a live incident. No deployment or live measurements.

## 17 December evening - Shared mobile entry

Authenticated header requests the scoped unread count on mount and full message details on open. Badge tests verified one notification count and zero latest-row queries, preserving the full endpoint, tenant, recipient and delivery restrictions. Mobile menu code warms on intent or after load plus 2.5 seconds and browser idle time on eligible visible screens. Search indexing waits for text, hidden mobile module links mount on demand and route prefetch requires intent. Local Chromium, synthetic navigation with intercepted requests, 4x CPU slowdown at 320/390 and normal 1440/3440. Badge only, no drawer chunk during first 500 ms after mount. Early 320 press and idle-warmed 390 press mounted in 118/119 ms from scripted click after 70 ms pointer lead. Search, domain selection and close passed. Shell mounted in 1383/1111/250/329 ms. Single samples vary, idle chunk not guaranteed by 3.2 seconds. 39 tests and eight size checks passed. This excludes server, network and real authenticated LCP. 9/10 remains pending.

## 17 December evening - Finance account charts

Large rankings now render 25 accounts at a time with a range selector. Totals and scales still use every eligible account. Local offline Chromium, 1,000 synthetic income lines, three expansions per width, click through two animation frames. Median expansion at 390 / 1440 / 3440 px went from 101 / 183 / 104 ms to 83 / 36 / 33 ms. Mobile worst 103 ms. No page overflow. Screenshots .tmp/after56{390,1440,3440}.png. Five suites passed 53 tests including account 1,000 details, full totals and comparison reset. Authenticated route and real-device interactions unverified.

## 17 December evening - Weekly list interaction

Woche now starts loading the list code on mouse hover, focus or press when network policy allows. Local Chromium with one synthetic match, intercepted requests, mocked navigation and existing fixture CSS at 390 / 1440 / 3440 px showed no weekly chunk on day entry or data-saver focus and exactly one fetch across three round trips per width. First click to visible list took 69 / 83 / 77 ms after 70 ms touch or 150 ms mouse lead time. Repeat week clicks took 16–22 ms. These single samples exclude lead time and cannot establish end-to-end improvement. No horizontal page overflow. Local screenshots in .tmp/warm55-{390,1440,3440}.png. Nine tests and eight size checks passed. Authenticated device performance remains open.

## 17 December evening - Daily planner delivery

WeekPlannerWorkspace now loads the weekly list, calendar and resource timeline on demand. The picker context no longer pulls the editor into the daily board. Local isolated dependency estimate fell from 204,868 to 124,081 gzip bytes (-39.4%). All eight local size checks passed including a new 135,000-byte ceiling. Seven workspace checks passed after waiting for the deferred list in the filtered-empty test. The other 36 view tests passed on the first run. Actual Next transfer, weekly switch latency and mobile/desktop/ultrawide timings remain unverified. No deployment.

## 17 December evening - lighter goal creation

In an empty goal composer, Beschreibung hinzufügen now opens the optional rich editor on demand. Existing text, templates with descriptions, edits and standalone forms still show it automatically. The title has an associated unique label. Isolated gzip estimate for TargetNewPageClient fell from 171,071 to 30,797 bytes, excluding the deferred editor. Added a 35,000 byte limit. All seven budgets, eight focused tests and scoped lint passed. Local Chromium at 390/1440/3440 confirmed no description chunk until activation and a working editable field afterward. Final synthetic first click to title input 105/128/72 ms, repeats 9–16 ms. Times varied and the title interaction still needs measurement on deployed routes. No authenticated saves tested. The previous complete inventory job 59979 was stopped after exceeding its time budget, so full icon coverage remains unverified. Next inspect Finance and planner entry components.

## 17 December evening - reduce repeated audit work

Stopped the broad icon suite after over 15 minutes of repeated repository scans. The three previously flagged tests passed separately. The entire suite is unverified. In webapp-icon-coverage-audit cache direct dependency lists only for one synchronous audit, preserve per-route traversal order and limits, reuse the same root's inventory and precompute mobile paths. A 60-file cyclic fixture with 32 different traversals had identical ordered results. Reads fell from 1,408 to 60 and elapsed time from 1,426 to 93 ms. This measures tooling only. Single full source scan still pending in session 59979 (.tmp/scan52.log), check first and avoid another duplicate run. Next focus on customer-facing performance and leave the audit incomplete if blocked.

## 17 December evening - navigation prefetch type correction

The installed Next.js PrefetchOptions requires a kind when passing onInvalidate. Specify AUTO and assert both options in the menu test. This uses the installed Next.js internal enum path, so recheck on framework upgrades. Scoped TypeScript now passes, along with all 20 performance tests and six size limits. Final static estimates 51,605 bytes for AppShellNavigation and 34,316 for PersonalQuickAccess. No release or remote traffic. Next check .tmp/check50.log for the long-running inventory (30897) before any further icon audits and refresh PERFORMANCE-COVERAGE.

## 17 December evening - shared navigation artwork

The mobile navigation, destination icons and bell all use the selected copper set. Verified the alternate registry no longer appears in the isolated static graphs. Before the separate router type correction, estimates fell from 65,266 to 51,561 gzip bytes for AppShellNavigation and 48,130 to 34,316 for PersonalQuickAccess. These graphs overlap. Added limits of 57,000 and 38,000. Seven focused suites passed 21 tests. Offline Chromium at 390/1440/3440 opened and dismissed account, notification and goal controls four times each. Initial notification menu 27/21/25 ms, repeats 6–18 ms. Initial goal dialog 213/141/114 ms to input, still worth checking. Full repository inventory from the previous step remains separate and pending.

## 17 December evening - copper icon delivery

ProductDomainSceIcon uses the complete copper set directly and keeps its missing-name placeholder. Master artwork remains available to other consumers. Isolated static gzip estimates at ec5576b37 vs this change: workspace 75,866 → 62,300 bytes, tasks preview 32,732 → 18,794, secondary 46,142 → 32,297. These overlapping graphs must not be added. Quick access still imports master artwork through navigation. Set workspace budget to 69,000. All four size checks passed. All 105 rendered icons pixel-matched at 390/1440/3440 (.tmp/copper50-{width}.png) and the copper suite passed 3/3 including SVG and accessibility parity. Three slow inventory and Git history checks passed separately with unchanged assertions and 90 s timeout. Full inventory suite still running in session 30897, see .tmp/check50.log before running further checks. No deployed speed claim.

## 17 December evening - personal Dashboard dependency reduction

Ten local client graphs at 01bcf2b24 flagged PersonalDashboardWorkspace as largest. Programme grouping pulled the generated Prisma browser module through management-deadline just to compare two statuses. Replaced the runtime import with a type-only import and direct typed comparisons. Same esbuild settings reduced the workspace static gzip estimate from 122,341 to 75,866 bytes (38%). Added an 84,000-byte budget, all four targets passed. Five suites passed 36 tests including all five status values and programme previews. This is a component estimate. Next.js transfer, cold start and cross-device LCP remain open. Next update the evidence inventory and inspect large shared dependencies.

## 17 December evening - workspace and activity navigation

Shared section links now follow the existing intent policy. In the dashboard test the three inbox, calendar and task links were initially ineligible for automatic prefetch and only the calendar opted in after focus. For event and training details served by an in-page sheet, skip automatic prefetch of the unused full-page route by default. Keep the real href, explicit overrides and normal navigation outside sheet routes. Four local suites passed 19 tests, then three suites passed 12 including the repeated agenda suite. These are mocked Next link props and click checks. Actual transfer, interaction and three-width timings remain pending. Next refresh the evidence inventory and review the heaviest outstanding dashboard entry points.

## 17 December evening - Dashboard news delivery

Compact news thumbnails now use native lazy loading and async decoding. The larger standalone card keeps its existing image policy. News links use the shared intent and data saver policy. In local Chromium with two synthetic articles 4,200 px down the page at 390/1440/3440, initial image requests fell from two to zero and both loaded after scrolling into view. Matching card screenshots (.tmp/news47-false-{width}.png). Link stub showed zero prefetch-eligible links initially and one on focus. No real Next route traffic measured. 12 tests passed. Nearby images may still load immediately. Next audit remaining dashboard links and review personal programme navigation.

## 17 December evening - stable mobile selection

A first tap in a 1,000-goal list pushed the selected row down 104 px despite zero CLS (recent input). Moved phone bulk actions under a selection-count button and kept undo independently accessible. In four alternating fresh Chromium sessions per build at 390 px and 4x CPU slowdown, row displacement went from 104 to 0 px in every pair. Longest reported interaction event per new visit 56/56/48/32 ms, component LCP 388-456 ms. No field INP inference. Local evidence .tmp/tap45.png and .tmp/tap46.png. Eight goal/phase scenarios at 320/390/1440/3440 passed with simulated conflicts before final label and select padding refinements. 18 tests and scoped lint passed. Next check wider module coverage and prioritise slow or unmeasured paths.

## 17 December evening - reduce repeated position control work

Reused unchanged position controls, avoided scanning the list for non-range selection and cached the dirty comparison. A new test confirms arrow moves use the current multi-selection. 17 tests and component lint passed. Eight synthetic browser scenarios with 1,000 goals or phases at 320/390/1440/3440 px passed including simulated conflicting saves. Screenshots were identical to 9f19c4bbb at 390/1440/3440. Median task time for 100 scripted toggles in four alternating trials fell from 117 to 86 ms. This isolates CPU only. The first mobile goal toggle still took 231 ms in the 4x slowdown sample (component LCP 1472 ms), with later toggles 17-103 ms. Phase toggles 11-25 ms. Desktop and ultrawide maxima 19 and 20 ms. No overflow or observed CLS. Next check early interaction during initial rendering with repeated fresh mobile visits. No deployed performance conclusion.

## 17 December evening - goal and phase ranking interaction

Kept static grip and arrow icons stable across updates to each 50-row page. In alternating local Chromium trials with 1,000 synthetic goals at 390 px, median browser task time per 100 scripted selection changes fell from 358.5 to 165.5 ms across four trials per version, excluding interleaved paints. Nine ordering tests passed. Goal screenshots matched byte for byte at 390, 1440 and 3440 px (.tmp/render44/{width}.png). Goal and phase fixtures had zero overflow and zero observed CLS. Single-run component LCP 960/928 ms at 390 px with 4x CPU slowdown, 296/128 at 1440 and 300/124 at 3440 unthrottled. Worst simulated click to next frame on mobile was 125 ms, above 100 ms. These are local component measurements, not authenticated navigation or INP. Next isolate remaining mobile updates while preserving focus, keyboard and drag behaviour.

## 17 December evening - initial JavaScript budgets

npm run test:performance now checks initial static import sizes before behaviour tests. Local esbuild 0.27.7 with Next and React external, server action stubs and deferred imports excluded. Estimated gzip bytes for AccountMenu 12,115 / 14,500 allowed, AppTopNav 34,558 / 38,500 and goal creation control 17,097 / 20,000. The graphs overlap. Do not sum them or compare to actual network transfers. Replacing the menu and goal controls in memory with eager versions from 6c05f8896 produced 26,470, 48,956 and 188,697 respectively, all over budget. Current code passed all three budgets and 20 behaviour tests. Remote CI and real mobile startup remain unverified. Next investigate local synthetic mobile rendering.

## 17 December evening - repeatable performance safeguards

Added a read-only GitHub Actions workflow for pull requests and STAGE pushes. Local npm run test:performance passed 20/20 tests in seven files (7.21 s) covering deferred goal and header controls, intent navigation, capacity admission, permissions and repeated actor lookups. Parsed workflow triggers and command locally. Hosted CI and required-check enforcement remain unverified. These tests check behaviour, not visual timing or capacity under sustained load. Next quantify initial bundle regressions and mobile startup.

## 17 December evening - uneven club traffic regression check

Run `node scripts/qa/capacity/memory.cjs --continuous --skew` from the repository root with generated Prisma and compact reader clients, local Prisma engine and installed PGlite/socket packages. Omit --skew for equal clubs. The launcher generates SQL from an empty schema, strips inherited connection settings and uses a disposable loopback database. Continuous checks now fail above 750 ms p95 for any participating club or module.

On 5600180af plus the test changes, 57,336/57,336 local handler reads completed in 60.07 s at 100 concurrent sessions. Club p95 was 176 ms for 70 users and 170/172/170 ms for three groups of ten. Dashboard news 148 ms, Mitglieder first page 203 ms, Spielbetrieb duration 141 ms, Finance setup 150 ms p95. Peak sampled queue 21, final queue zero. Permission parity, cross-club checks, revocation and recovery passed. Database closed. This measures warm synthetic reads with a single in-memory backend, excluding network, login, rendering and writes. No production capacity or 9/10 rating inferred. Next check release regression coverage and mobile first loads.

## 17 December evening run - sustained isolated module reads

Tested 2d2967d1a on a fresh in-memory PGlite PostgreSQL instance with 324 tables generated from the local Prisma schema. Only a loopback socket, no external URLs, clean child process environment and 100 synthetic session identities split evenly among four test clubs. Reused mixed.mjs application handlers directly with the QA compact reader, capacity gates and pool of eight. First smoke burst completed 100/100. The subsequent continuous run rotated users through the four paths below.

| Handler | Completed | p95 ms | Worst ms |
|---|---:|---:|---:|
| Dashboard news | 12,693 | 188 | 524 |
| Mitglieder first page | 12,682 | 266 | 708 |
| Spielbetrieb duration policy | 12,682 | 183 | 513 |
| Finance workspace setup | 12,674 | 190 | 571 |

60.08 seconds, 50,731 started and completed, peak 100 concurrent handlers, minimum 501 completions per user. 29,448 pool checkouts, observed peak 22 waiting, zero at end. Permission resolver parity, tenant separation, revocation and recovery passed. Database disposed. This measures local read handlers with a multiplexed embedded database and synthetic sessions. It excludes full pages, real login, network, writes and Vercel. No production throughput or score inferred.

Next turn the local harness into a reproducible isolated check and exercise uneven tenant traffic. Local temporary files .tmp/schema38.cjs, .tmp/memory39.mjs, .tmp/start39.cjs, .tmp/continuous39.log. Do not run the remote local.mjs entry.

## 17 December evening run - repeat navigation

Baseline 66423fdf5. The shell remembers only the most recent prefetch hint for up to five seconds and rechecks data saver after the hover delay. Invalidation or a new permission model permits an immediate fresh hint. No page responses cached by SCE. Ten rapid opens of one permitted menu produced one mocked router prefetch call. Covered season changes, out-of-order invalidation, expiry, permissions and reduced data mode. 18 tests and scoped lint passed. Network savings unverified because Next.js may already merge some requests.

Capacity follow-up must use a fresh in-memory database. The existing scripts/qa/capacity/local.mjs validates a remote database despite its name. Do not run that entry point for the local-only pass. Reuse the mixed scenario only with isolated synthetic infrastructure.

## 17 December evening run - menu and editor intent

Baseline 2dd244cd8. Start the goal editor transfer on a permitted primary press or keyboard activation. Do not speculate on hover. Respect data saver or slow 2G for this and menu warming. A normal click always works. Local Chromium fixture with the real menu components, Next dynamic editor and form, mocked server actions, navigation, images and notifications, synthetic content and intercepted local GETs only. No styling or full-page score. Four opens per control per width. Escape closed each. Both chunks absent on initial load, each fetched once. Data saver blocked the simulated goal press prefetch. With an 80 ms simulated press lead, click to first nonzero element width in an animation frame, ms, first / three repeats:

| Width | Account | Notifications after account | Goal input |
|---|---|---|---|
| 390 | 46 / 6,7,10 | 18 / 9,6,6 | 132 / 28,21,20 |
| 1440 | 34 / 7,8,12 | 12 / 8,10,12 | 58 / 12,13,11 |
| 3440 | 30 / 8,10,12 | 12 / 6,7,13 | 56 / 16,11,14 |

Corrected the previous goal dependency estimate. The initial analyzer followed the mentions server action into server code. Repeated with both server actions external and both original source files at 6c05f8896. Minified 686,235 to 106,586 bytes, summed gzip 210,591 to 38,655. Isolated esbuild only. 26 tests passed and four rechecked after adding a data-saver assertion. Changed-file lint passed. Next inspect repeat navigation and the isolated local capacity harness in scripts/qa/capacity.

## 17 December evening run - shared header JavaScript

Baseline 5062ef86a. Both account and notification triggers used the same positioning library. Deferring just one increased estimated gzip by 123 bytes. Deferring both moved it out of the initial navigation graph. Intent via pointer or focus warms the code, simultaneous opens share the same module promise and subsequent opens reuse only the component code. Pending loads can be dismissed by Escape or outside pointer. Failed imports allow retry.

Local esbuild minified static navigation graph with framework and server actions external, 243,433 to 204,227 bytes and 67,730 to 52,742 bytes summed gzip. Other routes may already require the same library. Six suites with 14 tests including delayed loading, cancellation, fresh props, mocked sign-out and notification read errors passed. Scoped TypeScript and component lint passed. Next measure first and repeat opens in isolated browsers and verify the deferred goal form. Real Next.js transfers, timings and end-to-end scores remain open.

## 17 December evening run - defer the goal editor

Baseline 6c05f8896. The closed Ziele workspace no longer imports TargetNewPageClient and its rich form on first display. The creation dialog and close control are available while the editor chunk loads. A permitted user still gets the selected strategy and cancel handler.

Paired local esbuild production dependency analysis of StrategieUndZieleWorkspaceClient plus the ZieleWorkspacePanel entry and transitive static imports, excluding framework and server-only dependencies. Summed minified JS 686,235 to 106,291 bytes, per-file gzip total 210,591 to 38,534 bytes after correcting the server-action boundary at 2dd244cd8. The editor moved out of this path. These are estimates for an isolated bundle, not Next.js network measurements. First editor use can incur a chunk request. Six suites with 30 tests passed including deferred module loading, permission gating, contextual cancellation and workspace layout. Scoped TypeScript and lint passed. Next measure the local editor opening path and shared navigation bundle, then navigation, synthetic load and regression gates.

## 17 December evening run - repeated actor hydration

Baseline cc8b645b2. The pool and QA engine already guard initialization per process. Leave connection limits unchanged. After the active membership gate, reuse tenant role, organisational unit and target group reads only within the same React server render for an identical actor and tenant. Copy arrays into each actor. Unscoped callers retain independent reads.

Local mocked render with ten concurrent calls for one actor produced one role query and one call to each scope loader, compared with ten each in the previous code. No reduction implied across independent requests. Verified a blocked actor, distinct tenant and user, isolated arrays and role removal on the next render. 31 tests across seven suites including startup and capacity, scoped TypeScript and lint passed. No external database or deployment. Next profile initial JavaScript for shared shell providers and goals, then repeat navigation.

## 17 December evening run - actor startup

Baseline 579825803. Check a single identity directly in active target group rules instead of allocating two sets and arrays per group. Preserved the existing explicit mention semantics of both nested clause types. Full audience evaluation, tenant query and permissions unchanged.

Local synthetic CPU check, 100 groups of 1,000 IDs and 22 alternating iterations. Middle sample 4.15 to 1.17 ms. 11,000 comparisons matched the baseline. Nine focused tests and lint passed. No deployed measurement. Next inspect server initialization and database connection paths, then initial JavaScript, navigation, local synthetic sustained load, release regressions and remaining roadmap. No additional Preview.

## 17 December - Avoid a second task aggregation on Ziele

Baseline e1fd1532c. The consolidated page now uses the same skipDelivery option as the standalone Ziele view. Each goal keeps its own task progress. Filtering by strategy needs only visible memberships, IDs and labels. Opening or retaining the strategy panel restores its full progress calculation.

19 focused tests passed across four suites including scoped loader flags, retained panels, overlapping goal assignments, and zero task reads for an empty aggregation. Scoped loader TypeScript, changed-file lint and diff checks passed. This removes redundant work when strategies have linked goals. No claim of a new authenticated LCP measurement.

## 17 December - Vereinsentwicklung first-load reads

Baseline 9dcd3f427. Ziele alone no longer requests the tenant timezone used only by strategy dates. The strategy list skips the goal overview unless editing a strategy, retaining Ziele or resolving a goal-filtered backlog. The strategy panel only receives target rows when authoring is available. Existing permission checks stay in place.

Local synthetic route tests verified zero timezone calls for Ziele, zero goal overview calls for the unselected strategy list and one for the editor, retained goals or a filtered backlog. 23 tests passed across five suites. Scoped TypeScript, lint and diff checks passed. No new deployment. The previous concurrent phone LCP of 7.06 and 7.12 seconds still needs an authenticated recheck. [Coverage and gaps](PERFORMANCE-COVERAGE.md).

## 17 December - Registration inbox, detail and assignment refresh

Baseline 2db8f98df. The authenticated registration inbox now reuses duplicate summaries already returned for the same tenant. Only missing references trigger a scoped lookup, concurrent with independent person matching. Detail and before/after update projections reuse the same function. Public submission and duplicate detection are unchanged.

A local mock with 500 references among 1,000 linked rows required one registration read instead of the previous list plus lookup. The mixed case confirmed that only unresolved IDs were requested, with the tenant constraint, and person matching started before that lookup finished. 40 focused tests, scoped TypeScript and lint passed. No live database timings or browser performance score inferred. See [coverage](PERFORMANCE-COVERAGE.md) for remaining gaps.

## 17 December - Administration / Personen und Zugänge

Baseline 9848ca3bf. Search and filters still use the complete authorized list. Initially display 50 matches across accounts and people without accounts, then reveal 50 more per click. Changing filters restores the first batch. The full dataset still reaches the browser, so server query and payload costs remain open.

Offline production React fixture with stubbed navigation, 630 synthetic accounts and 370 people. DOM elements 29,541 to 1,954. Single synchronous mounts at 390 / 1440 / 3440 px took 185 / 99 / 125 ms before and 27 / 23 / 24 ms after. These samples exclude layout, network and authentication. All three widths passed expansion, search for the last person and reset. 64 targeted tests passed, then all three inline tests including the new mixed-list regression passed. Scoped TypeScript reported no diagnostics and lint passed. Next check public registration intake and cross-module gaps.

## 17 December - Aufgaben personal inbox and task ordering

Baseline 2ae49535c. The personal inbox uses the existing route permission snapshot for creation controls. Management still resolves its own full contexts. Count all authorized, deduplicated items before applying the existing 50-item display limit. This removes a second count pass across tasks, participation and requirements. Source reads remain uncapped as before.

Local server-side comparison of 1,000 synthetic records, median of 11 alternating sorts. Mixed actions 44.92 to 2.41 ms, tasks 15.94 to 1.52 ms. Order matched the baseline, including Zurich DST fixtures and undated ties. Dates and urgency are computed once per record per sort. 35 tests passed including the 50 of 73 range, personal-only permissions and management routes. Scoped TypeScript and lint passed. Database round-trip savings and complete browser timings pending. Next inspect club administration and outstanding coverage.

## 17 December - Sponsoring directory and Workspace desktop follow-up

Baseline 5e8555916. Keep every sponsor in the list, index names and categories when data changes and reuse unchanged rows. The first eight results load logos normally. Later results use browser lazy loading, including after filters change. Other ClubLogo consumers retain their previous defaults.

Local Chromium production React fixture with component CSS, a plain anchor substitute and 240 synthetic sponsors. All image requests intercepted locally. Initial requests counted after network idle. Median synchronous update over seven letters of a common prefix that retained all rows.

| Width | Initial logo requests before / after | Search ms before / after |
| --- | --- | --- |
| 390 | 240 / 46 | 4.1 / 0.8 |
| 1440 | 240 / 50 | 4.1 / 0.9 |
| 3440 | 240 / 50 | 6.2 / 0.7 |

No horizontal page overflow. Filtering to the final sponsor loaded its correct logo and profile link. 28 tests passed, scoped TypeScript and lint clean. Actual logo savings depend on viewport and scroll. No external requests or production changes.

Workspace desktop follow-up against 7414ff06e with 12 alternating mounts per revision, same synthetic row fixture. Mount p75 was 104 / 25 ms and worst 149 / 44 ms. The earlier 230 ms outlier did not recur. Lower median of 48 selection updates was 40 / 9 ms. This does not establish authenticated startup speed. Next inspect task lists and club administration.

## 17 December - Workspace document list and keyboard navigation

Baseline 7414ff06e. Mount the floating menu and dialogs only on demand. Share date formatters across document rows, audit history and folder metadata. Reconcile URL changes before committing the inspector. Let nested controls handle Enter. Fixed Escape in the shared dialog after reproducing a keyboard trap during rename. Handled keys and composition stay with the input.

Local Chromium production React fixture with 100 editable synthetic PDF rows. Translations, routing, upload and collaboration providers stubbed. Median mount (three alternating samples) and lower median of 12 selection renders, in ms. Synchronous render only, excluding styles, layout and server time.

| Width | Mount before / after | Selection before / after |
| --- | --- | --- |
| 390 | 97 / 33 | 50 / 12 |
| 1440 | 89 / 45 | 47 / 11 |
| 3440 | 93 / 32 | 52 / 12 |

One desktop candidate mount took 230 ms. Recheck with a larger sample before scoring. Matched row text and verified keyboard menu, rename, Escape and selection at all widths. 36 Workspace and 18 dialog tests passed. After URL reconciliation, all five URL tests passed including browser navigation. Remaining lint warnings concern unused bindings and the download URL. No actual uploads or file edits. Next inspect Sponsoring and remaining module coverage.

## 17 December - Dokumentation tree loading

Baseline 7a7a9aad7. Batch active page metadata and grants in one repeatable-read transaction scoped to tenant and space. Resolve published audiences along parent links, with one request-local organisation lookup if needed. Use the existing draft access evaluator. Retain direct discovery for missing ancestors. Do not expose grant or version metadata in tree nodes.

Local synthetic comparison with 1,000 published pages inheriting a restricted root. The previous implementation made 5,999 mocked read calls per actor, the candidate made three, excluding transaction control. Deep equality passed for a descendant organisation member (all pages visible) and an unrelated member (none visible). Also checked mixed draft and published permissions, hidden parents, missing ancestors, cycles and scoped queries. Seven tests passed, four database integration tests skipped without a test database. Scoped TypeScript passed. Lint has two pre-existing unused declarations in publish-audience.ts.

No live or shared database access. Real database timing, integration checks and full browser navigation remain pending. Next profile Workspace document list rendering and document selection.

## 17 December - Kommunikation inbox reading pane

Baseline 71f4224ef. Show the selected message on detail delivery while read status synchronizes. Cancel superseded detail GETs and guard against stale refreshes. Keep the unread indicator on failed read receipts. Reuse 24-hour timestamp formatters for rows and messages.

Offline Chromium, production React component, 80 synthetic threads. Injected 300 ms delay only on the mocked read receipt. Times in ms from initial render to last row in DOM (single sample) and median of three programmatic selections A/B/A to message in DOM. These exclude CSS, paint, network and authenticated startup.

| Width | List before / after | Message before / after |
| --- | --- | --- |
| 390 | 135 / 48 | 312 / 10 |
| 1440 | 112 / 57 | 346 / 21 |
| 3440 | 109 / 50 | 333 / 22 |

43 focused tests passed. Widened the test helper type to include the assigned thread fixture, then reran its 11 tests and scoped TypeScript successfully. Component lint clean. No real messages or external requests. Next profile Workspace and Dokumentation.

## 17 December - Weekly planner search and Kommunikation

Against ab26f6106, normalize the search once per week and avoid rescanning already indexed facility labels. Campaign and template recipient summaries resolve selected names in selection order and checkboxes reuse membership sets. No changes to outbound data or permissions.

Local Chromium median CPU time in ms from 15 alternating batches of four. Search over 350 synthetic activities with no match. Audience calculation with 500 of 1,000 options selected, including building the set. Checked equality for eight searches and all selected names and checkbox states.

| Width | Search before / after | Audience before / after |
| --- | --- | --- |
| 390 | 6.2 / 2.2 | 2.375 / 0.125 |
| 1440 | 6.225 / 2.025 | 2.55 / 0.15 |
| 3440 | 6.25 / 1.975 | 2.675 / 0.125 |

35 focused tests and scoped TypeScript passed. Lint reported one existing unused _targetGroups binding. No messages sent. Rendering and complete route timings remain unverified. Next inspect Inbox navigation and list rendering, then Workspace and Dokumentation.

## 17 December - Spielbetrieb resource timeline

Baseline 81e50d94a. Reuse a bounded set of 32 time-zone formatting rules in the scheduler and share time labels only within each timeline render. No tenant data retained. Local production React in Chromium with 48 synthetic matches, 144 pitch and changing-room reservations including buffers and 16 pitch conflicts. Median synchronous render time in ms across three alternating mounts and 15 timezone changes per version per width.

| Width | Mount before / after | Update before / after |
| --- | --- | --- |
| 390 | 348.3 / 24.1 | 272.7 / 9.9 |
| 1440 | 339.2 / 15.7 | 244.6 / 8.5 |
| 3440 | 220.4 / 31.8 | 216.0 / 8.3 |

Compared text, titles, accessible names and click callbacks for all 288 desktop and mobile controls after switching between Zurich and New York. All matched, including 32 conflict review actions. 20 tests across eight files and focused lint passed. Local component benchmark excludes CSS, layout, paint and network. Full-page timing and physical touch remain unverified. Next investigate weekly planner filtering and communication list performance.

## 17 December - Finance reporting ranges and member search

Against 76efdcaff, local Chromium returned identical results for 78 contiguous ranges across 12 months and 1,000 synthetic accounts. Six-month calculation time in ms (median / p75 over 32 alternating batches of ten) at 390 px went from 0.43 / 0.47 to 0.14 / 0.16, at 1440 from 0.58 / 0.68 to 0.19 / 0.22 and at 3440 from 0.45 / 0.50 to 0.14 / 0.16. CPU only. Preserve zero bookings and credits and omit unbooked accounts for partial periods.

Member directory first pages containing 0-29 results skip the redundant count. Mocked reads fell from two to one. Full pages still use two sequential reads, with no increase in concurrent connections. Checked exact totals, filters, tenant scope, access denial and page bounds through 1,000 members. Corrected the 65-match fixture to supply 30 rows on page one. 17 focused tests passed, scoped TypeScript and lint passed. No database latency or full-page rating inferred. Next inspect Spielbetrieb planner rendering and resource conflicts with local synthetic data.

## 17 December - Finance chart interactions

Baseline 6e241da7f. Reuse the selected reporting window, liquidity series and localized formatters within each component. Local production React in Chromium, 1,000 synthetic markers over 12 months. Median synchronous LiquidityLine render in ms across seven alternating mounts per version and 91 point selections per width. Excludes layout, paint, authentication, network and server startup.

| Width | Mount before / after | Selection before / after | Selection p75 before / after |
| --- | --- | --- | --- |
| 390 touch | 11.9 / 3.6 | 7.5 / 0.6 | 9.4 / 0.9 |
| 1440 | 10.5 / 4.3 | 7.6 / 0.5 | 9.4 / 0.8 |
| 3440 | 14.6 / 4.2 | 8.8 / 0.6 | 12 / 0.9 |

All 13 point labels and details matched. Checked opening balance input, tap/click and disclosure of 13 table rows. Zero page overflow, chart and table scroll internally on phones. Separate local screenshots with Tailwind preflight in .tmp/liquid20-proof-{390,1440,3440}.png. 25 focused tests passed, scoped TypeScript and component lint passed. Next measure reporting ranges and high-volume member lists. Full authenticated Finance first load and module score remain unverified.

## 17 December · Dashboard agenda, public events and Infoboard date grouping

Baseline f48de3e5c. Reuse up to 32 Intl.DateTimeFormat rules by timezone. No event data or computed dates cached. Synthetic local CPU comparison for 1,000 timestamps across Zurich and New York, identical day keys checked on every alternating run. First / median of seven repeats / p75 / worst repeat in ms.

| Environment | Before | After |
|---|---|---|
| Node | 78.48 / 64.06 / 73.87 / 77.58 | 3.04 / 2.96 / 6.38 / 8.08 |
| Chromium 390 touch | 117.8 / 94.4 / 97.9 / 113.9 | 6.1 / 8.3 / 19.6 / 22.9 |
| Chromium 1440 | 131.9 / 74.8 / 76.7 / 87.1 | 5.4 / 10 / 21.7 / 25.2 |
| Chromium 3440 | 94.6 / 67.6 / 69.8 / 81 | 3.5 / 7.4 / 19.6 / 20.4 |

304 tests passed across seven suites including alternating timezones around both Swiss clock changes. Confirmed the Screen 1 test expected an unsupported OTHER event even on the baseline. Matched the existing publication policy test with both visibility flags and a visible training control. Publication behaviour unchanged. These unthrottled CPU timings do not measure authenticated page latency. Next check shared long-date and currency formatting for Finance and meetings.

## 17 December · Shared navigation client imports

Baseline 26b6511dc. Moved the network preference check out of the permission-aware shell hook and reused it in the drawer. Permission-filtered destinations remain in the shell. The standalone link no longer imports the navigation model. A local esbuild probe suggested 25,869 fewer minified bytes, but Next.js already eliminates most unused code. Separate production-mode Next.js fixtures with identical synthetic links transferred 136,297 vs 135,918 encoded JavaScript bytes at all three widths, a modest 379-byte reduction. Decoded totals were 455,970 vs 455,501. Do not multiply this by link count.

Chromium on localhost, six fresh contexts per width per version in a paired build, alternating order, no throttling. All click/tap and back checks passed. Click event to destination insertion, median / p75 / worst in ms.

| Width | Before | After |
|---|---|---|
| 390 touch | 20.5 / 22.8 / 37.5 | 21.5 / 24.0 / 28.1 |
| 1440 mouse | 14.5 / 17.8 / 18.6 | 16.2 / 16.6 / 19.8 |
| 3440 mouse | 16.9 / 18.6 / 18.7 | 16.6 / 17.2 / 18.6 |

36 tests across 11 suites passed, including data saver and 2G. Scoped lint clean. No evidence of a material speed improvement in authenticated pages yet. Next profile Dashboard section data and widget rendering with synthetic data.

## 17 December · Browser verification of shared links

[Coverage inventory](PERFORMANCE-COVERAGE.md) covers all 306 tracked page files, including aliases and test routes. Next measure Dashboard startup and the largest shared client imports.

Compared 1d96d07ee and 840c5be39 in one isolated local Next.js 16.3.4 production-mode fixture with 20 static destinations, the actual IntentLink and its network policy. Chromium, localhost, fresh contexts, default cache, no throttling. Ten alternating visits per version and width per timing method. In the first series, crossing 20 links with the mouse before settling on one generated 20 distinct route prefetches and 27,586 transfer bytes per sweep before the change and zero after it. Hovering the intended link still warmed its route. Touch produced no speculative requests in either version. Destination and back navigation passed.

The first series included automation input scheduling. Ultrawide p75 rose from 58 to 76 ms. A second series measured click event to destination DOM insertion directly using a MutationObserver. Results in ms, median / p75 / worst.

| Width | Before | After |
|---|---|---|
| 390 touch | 20.8 / 22.1 / 34.5 | 20.7 / 21.4 / 23.7 |
| 1440 mouse | 17.9 / 19.3 / 20.5 | 16.8 / 17.9 / 21.7 |
| 3440 mouse | 18.4 / 19.4 / 20.6 | 16.1 / 18.0 / 20.1 |

No earlier-than-80-ms mouse click was timed. Results isolate static navigation only. Authenticated dynamic pages, server latency and physical devices remain unverified.

## 17 December · Shared navigation prefetch

Local baseline 1d96d07ee. A synthetic pointer moving across 20 destinations at 20 ms per item armed all 20 links for automatic prefetch. After an 80 ms mouse dwell the same sweep armed zero. The settled link armed by 100 ms and keyboard focus stayed immediate. This measures opt-ins, not network requests. The shared link is imported by 17 components across navigation, personal dashboard and Vereinsleitung. Drawer tests now wait for its asynchronous import while retaining visibility, close and permission assertions. Nine local suites passed, 27 tests, plus scoped lint. Next measure real browser navigation and payload cost on synthetic fixtures at each width. Full performance score remains open.

## 17 December · Shared goal ordering and SCE performance run

[Isolated Frankfurt build](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/13Nd8HourXVA4RMsw15yAsUUis2Q) 9f68f74976347e5b5b93aa82ae9378760a7957d2 from 3bfb80af1. Two synthetic managers with 1,000 shared tasks linked to two Ziele. For each viewport, moved two items by drag in one Ziel, checked the other remained unchanged, moved a different pair to the end in the other and checked both orders after both users reloaded. Passed at 390, 1440 and 3440 px. Six phase navigation round trips retained selection. Filter visible in 2187–2677 / 582–623 / 359–565 ms respectively. Board opening 901–1265 ms. Temporary data including all 2,000 ranks, settings and branch removed. One approved Preview used. No further deployments.

Initial concurrent phone visits LCP 7064/7116 ms and TTFB 2775/2778 ms. Cold function status unconfirmed. Separate Chromium benchmark, no hardware throttling, cleared browser cache then five repeats per case. Mobile goal run started near the end of the paired tests. Timings in ms.

| View | Fresh LCP | Repeat LCP median/p75/worst | Max CLS | Repeat TTFB p75 | Ready p75 | Editor p75 |
|---|---:|---:|---:|---:|---:|---:|
| goal390 | 2108 | 1624/2824/3492 | 0 | 53.5 | 4035 | 737 |
| planned390 | 544 | 600/648/1904 | 0 | 15.6 | 978 | 408 |
| goal1440 | 984 | 936/988/1032 | 0 | 21.8 | 1478 | 508 |
| planned1440 | 1196 | 812/1104/1112 | 0 | 21.3 | 1799 | 492 |
| goal3440 | 700 | 840/904/984 | 0 | 33.9 | 1205 | 492 |
| planned3440 | 924 | 836/1032/1124 | 0 | 36.2 | 1756 | 464 |

Local follow-up only. Compress repeated defaults on large goal lists. The 1,000-goal synthetic JSON round trip preserved all values at under half the uncompressed size. Actual network and rendering improvement pending. Fixed Undo crowding the position field. Local Chromium fixture passed eight runs at 320/390/1440/3440 including 1,000 items and concurrent saves. 65 focused tests, scoped lint and types passed.

### Remaining performance coverage

Use the [performance manifest](PERFORMANCE-MANIFEST.md) per workflow. All areas below pending measured 9/10. Prioritise common startup, session, navigation, first paint and client payload before individual pages. Use local synthetic fixtures only after this Preview.

1. Login, dashboard, account, notifications, personal programme, shared navigation.
2. Vereinsleitung, meetings, goals, phases, task lists and calendar.
3. Spielbetrieb, weekly planner, training, events, Matchcenter, tournaments, venues and approvals.
4. Finance, members, people, teams, registrations and organisation.
5. Communication, target groups, website, publishing and Infoboard.
6. Sponsoring, workspace, documentation, club administration, season settings, users, roles and tenant tools. Check remaining routes against the route inventory before handoff.

## 17 December 2026 · Priorities inside a Ziel

[Frankfurt Preview](https://sportclubevo-webapp-stage-qk14tk576-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung?ansicht=ziele) e9da81e932cc32e5cb5872d89012f41331981c3d, application dbeb84f642c4309933783d98981eaf071578ebe7. Aufgaben priorisieren uses the shared multi-select editor. Ranks belong to each Ziel independently. Moving a card between status lanes remains separate.

Two synthetic managers, 1,000 entries each for Aufgaben within one Ziel, Ziele and planned phases. Chromium at 390, 1440 and 3440 px. All nine paired edits produced one accepted save and one 409. Both users matched the entire order after save and retry at 501–502. All six navigation round trips preserved selection. Temporary records, branch settings and QA branch removed. GoalTaskRank remains in sce_staff_preview only.

Performance gate open. Concurrent initial mobile goal LCP 6.18/6.39 s. Fresh browser LCP in ms at the three widths for goals 3036/1024/960 and phases 3232/964/3256. Five repeat visits per case, p75 goals 2360/1744/1328 and phases 680/1196/1188. Phase CLS peaked at 0.606. Filtering could race an automatic backlog render of 32,237 elements.

Local follow-up only. Defer the catalog when phases exist unless explicitly opened, show 20 tasks per lane with 50 more on request and keep recently changed cards visible. Compact mobile controls. 63 focused tests, scoped lint and type checks passed. Local ranking fixture passed at 320/390/1440/3440 px.

## 17 December 2026 · Ziele and Umsetzungsphasen performance verification

[Frankfurt Preview](https://sportclubevo-webapp-stage-46u5phiny-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung?ansicht=ziele) 9af036062771b35b8b134bcaece60d2323d417fb, application 49c548373, region and cron config only. Two synthetic managers, 1,000 goals and 1,000 planned phases. All six paired edits returned one success and one stale-write rejection. After reload both sessions matched all IDs and matched again after moving the selected pair to 501–502. Selection survived six tab switches. Opening Phasen from Ziele took 628–1,034 ms to the filter, 1,260–2,865 ms including selecting Geplant, 164–552 ms to return. Temporary users, permissions, data, branch overrides and QA branch removed. No production changes.

Chromium lab, no throttling, mobile touch emulated. Browser cache cleared once before each row on a warm deployment. LCP ms, one first visit then five repeats. Separate concurrent uncached first Ziele loads reached 6,308 and 6,424 ms, including 2,771 and 2,775 ms to first byte. Server startup was not independently isolated.

| View / width | First | Repeat median | p75 | Worst |
|---|---:|---:|---:|---:|
| Ziele 390 | 768 | 572 | 664 | 664 |
| Ziele 1440 | 792 | 840 | 1052 | 1420 |
| Ziele 3440 | 720 | 660 | 736 | 816 |
| Phasen 390 | 624 | 708 | 720 | 820 |
| Phasen 1440 | 808 | 800 | 848 | 1068 |
| Phasen 3440 | 872 | 836 | 908 | 936 |

Feedback 27–95 ms, frame interval p95 17 ms, CLS max 0.025. First visit and repeat sample sizes and server warmth differ from previous Preview. No controlled speedup claim. Performance target remains open.

Local follow-up only · Removed the unused global phase picker (1,000 options here). The task action menu and drop target determine the actual destination. Only group destinations when a menu opens. 58 tests in 10 suites, focused lint and TypeScript passed. Repeat in isolated QA before sign-off.

## 17 December 2026 · Vereinsentwicklung first load

Direct visits load the selected panel and its dependencies. Hidden tabs load on demand. Previously opened sections travel in the bereiche query to preserve drafts, always intersected with authorised views. Retained panels may add work on subsequent refreshes. Ranking retains the full list. The phase filter waits for hydration. A thin progress indicator sits in the sticky navigation.

Local verification · 49 focused tests passed, including direct page loader checks, a restricted URL and draft retention. Scoped TypeScript and lint passed. Two browser contexts with simulated saves, 1,000 rows per editor, passed eight runs at 320/390/1440/3440 px before a footer shadow adjustment. No new authenticated deployment timings. Next compare two-user persistence, first and repeat loads and cross-panel navigation with the earlier 614669639 Preview in isolated QA. Production unchanged.

## 17 December 2026 · Ziele and planned phase ranking

Managers open Ziele priorisieren with all goals visible or Geplante Phasen priorisieren inside Geplant. Both use the backlog selection, placement and undo controls. Ordering does not change strategy links, task assignments, dates or phase state. The server checks the original visible order in a serializable transaction with a per-club lock. Reload after a conflicting save. The ranking editor pages through 50 records at a time. Goal details and the ranking editor load on demand. Short displays put secondary actions behind the ellipsis.

Migration 20261217103000_sce_goal_workspace_rank adds a nullable Target.workspaceRank and is required before release. Applied only to sce_staff_preview. Existing planned ranks are reused. Phase arrow saves now send the baseline as well as the new order.

Local evidence · 38 focused tests, TypeScript and lint passed. Chromium component fixtures at 320, 390, 1440 and 3440 px for each editor. Moved two of 1,000 entries by touch emulation or mouse and checked the whole outbound order with mocked HTTP. Separate isolated SQL transaction verified 1,000 synthetic goals and 1,000 phases in reverse and forward order. No fixture rows remain. Local five-run median for sorting 1,000 phase keys fell from 852 ms to 0.87 ms after removing map copies. This is a microbenchmark.

Isolated Frankfurt Preview 614669639ced43ab85b33d46dfc6c5615b27065b (app b6b04050f, deployment dpl_2Y9TNd9Kw7bVu7Y2XcTGZRhqVVSp). Two synthetic managers at 390 touch emulation, 1440 and 3440 px passed all six concurrent ranking cases after waiting for readiness. One save succeeded and the stale save returned 409. Both users reloaded and matched every ID before and after retrying at positions 501–502 in 1,000 goals and 1,000 phases. QA rows, users, branch settings and branch removed. Production unchanged.

Local follow-up only · Initial overview lists now render 20 then add 50. Reuse sorted phases, disable early editor clicks after an initial timeout, hide stale controls and clear the mobile footer. Local mocked drag and four-digit rank checks passed at 320/390/1440/3440. Recheck these fixes in a future isolated build before visual sign-off. See SCE-BACKLOG for timing gaps.

## 17 December 2026 · Group ranking in Vereinsentwicklung

Open Prioritäten → Reihenfolge bearbeiten as a manager with filters cleared. Use checkboxes, Shift for a range or Ctrl/⌘ for separate tasks. Drag the grip to the insertion line, enter the first target position or move to either end via toolbar, right-click or S then T / B on a focused row. A group keeps its backlog order. Only Speichern commits changes. Rückgängig reverses the last unsaved move. A stale save requires reloading the latest order. Relative rank is independent of task urgency and phase assignment. See [Jira ranking](https://support.atlassian.com/jira-software-cloud/docs/rank-an-issue/).

Both views render up to 50 rows. The editor retains selection across pages and sends the complete revision-checked order. Use direct positions for moves beyond the visible page. Recheck with two isolated managers reading identical 1,000-item orders, selecting different pairs, dragging one pair and sending the other to the end. Submit together. Require a single success, a conflict with reload and an exact match for every ID on both fresh reads.

Verified app 932445665bcc650ad274081fd972e13c0f0d90eb in [isolated Frankfurt Preview](https://sportclubevo-webapp-stage-d5fwean28-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung?ansicht=vorhaben), wrapper 2ce2e86b14b483be006e36dcf5e45b0230f727e5. Automated Chromium 390×844 touch emulation, 1440×1100 right-click and 3440×1100 S B. All three drag races yielded 200/409. Each losing user reloaded and saved positions 501–502. Both users matched all 1,000 IDs after each race and retry. Mobile save visible. Editor opening including browser automation took 176–675 ms across 18 samples, previously 1,134–2,548 ms. Navigation to ranking button took 1.69–3.18 s in the completed run, up to 4.60 s on initial mobile visit. No field performance claim. Synthetic rows, test accounts, branch overrides and temporary branch removed. Production untouched.

19 focused tests passed. Broader run had 439 passes, 38 skipped and four failed assertions. Updated the stale unplanned reordering assertion to require both guards and all nine tests in that file passed. Three migration checksum failures came from CRLF checkout conversion. All three HEAD blobs match expected SHA-256. Disposable database suite blocked without a local test database. Next verify physical phones and reduce initial load.

## 17 December 2026 · Drag to prioritise the backlog

Vereinsentwicklung → Backlog → Reihenfolge bearbeiten. Managers can reorder an unfiltered backlog using a mouse or touch grip with an insertion line and edge scrolling, keyboard arrows / Home / End or direct position entry. Escape or dropping outside cancels the drag. Speichern persists ranked priorities via the existing revision-checked endpoint. Rank remains separate from the task urgency field. Compact mobile controls keep the rank visible.

Local Vitest 14/14 across three suites and focused ESLint passed. Chromium component checks at 320/390/1440/3440 px verified cancellation, outside drop, position 1 to 3, a single mocked save with the expected order and keyboard focus. Captures in .tmp/backlogdragqa/. No deployment or live writes. Verify signed-in reload and concurrent manager edits in isolated Preview before rating 9.5. Direct ordering of strategies and goals is still separate work.

## 17 December 2026 · Overnight handoff

Verified local code at c5b4c9297f3bce2ad4d0c92bf46470d3792b50d9. The final combined run at 07:46 Paris passed 108 tests across all 15 test files changed since 1f8ef3b8d in 42.07 s. The same diff passed git diff --check. Local screenshots are collected in SCE-preview-qa/overnight-17-dec.html (14 component views, 56 verified images). Additional link editor captures are in .tmp/signatureqa/{width}-link.png. No STAGE or production code changes. The authorised FCA sponsor import is complete and must not be repeated.

Open before release
- Recheck Finance in isolated Preview with the latest background check changes. Previous mobile first loads were 2.97–2.98 s against 2.5 s. Four rate-limit responses were observed. Two users do not demonstrate capacity.
- Investigate the three separate shell and user menu source assertions listed below. The final changed-file run did not include those tests.
- Verify signed-in persistence, permission failures, editing and reload across the changed modules using disposable synthetic data. Browser fixtures did not send email or prove production behaviour. Visual and performance targets remain open.

## 17 December 2026 · Background session checks

Rapid ordinary navigation can now share a pending background request for up to three seconds inside the same mounted shell and server snapshot. A single follow-up checks the final page. Active impersonation still refreshes immediately on each route. A received Retry-After survives route changes. No shared session cache, permission changes or deployment.

Nine direct local tests passed, including four overlapping paths sharing a single pending request and one trailing check, throttling, new snapshots and active exit controls. Both edited files lint clean. An additional source-contract run surfaced three failures in untouched layout, navigation CSS and user menu assertions (main tag, sticky styles and PopoverContent). Kept those checks intact. Finance mobile LCP and real Preview rate limiting remain unverified after this change. Next consolidate overnight evidence and risks.

## 17 December 2026 · Inline signature links

Replaced the browser prompt with an inline address field. Supports applying to selected text, inserting an address at the cursor, removal, cancellation and validation. Pending edits block conflicting actions. Four local suites passed 27 checks, focused lint clean. Synthetic Chromium at 320/390/1440/3440 px verified the resulting link markup, cancellation, removal and logo insertion using mocked upload responses (.tmp/signatureqa/). No live writes. The separate local overnight gallery includes 56 earlier captures across 14 views. Finance mobile LCP and background rate limits remain open.

## 17 December 2026 · Kommunikation signature logos

Drop a single logo or choose it on touch, edit its accessible description and explicitly confirm insertion. Escape cancels before transfer. The editor blocks save and removal while the logo is pending. It shares the server size and count limits, keeps validation and permissions server-side and offers retry on failure. Toolbar controls now support keyboard activation and announce active marks. Removed the duplicate link extension and tenant-specific placeholder.

Four local suites passed 27 tests and all six edited files passed ESLint. Synthetic Chromium exercised the real editor with a mocked upload response at 320×568, 390×844, 1440×844 and 3440×844. Confirmed keyboard formatting, cancellation without upload, one insertion and no page overflow (.tmp/signatureqa/). No files sent, messages sent or live changes. Authenticated persistence and email delivery unverified. Next check additional suitable communication workflows and consolidate handoff evidence. Finance mobile LCP and background rate limits remain open.

## 17 December 2026 · Simultaneous activity comparison

Phone rows fit without horizontal scrolling. A keyboard button selects each activity. Double-click now respects the same opening rights as Öffnen. Search and selection survive item refresh, reset on reopen and remain scoped to the day. Fixed the new-tab link. Local Vitest 64/64 across nine suites and both edited files clean in ESLint. Synthetic Chromium verified touch or keyboard selection and search restoration at 320×568, 390×844, 1440×844 and 3440×844 with screenshots in .tmp/aggregateqa/. No authenticated writes. Next Kommunikation and handoff. Finance mobile LCP and background rate limits remain open.

## 17 December 2026 · Whole and half pitch conflicts

Each booking now identifies its own pitch separately from its counterpart in either ordering. Conflict review matches the resource pair, participants and overlap, labels both reservation windows separately and sends the selected booking’s own pitch to the editor. Nine focused local suites passed 60 tests including both orderings with different end times. Two existing aggregate inspection selection effect lint errors remain. No persistence or live changes. Next check aggregate selection and dialog reopen behaviour, verify responsive review in Chromium and move to Kommunikation. Finance mobile LCP and background rate limits remain open.

## 17 December 2026 · Conflict review selection

Review now opens on the clicked booking, even when it is the second team. The detail and edit actions follow visible incidents, disappear on empty search and restore the selection when cleared. An unrelated decrease in weekly conflicts alone no longer triggers success. Removed four dialog state effects. Local Vitest passed 40 tests across six suites, including disjoint pairs sharing a pitch and dressing room. Dialog and handoff test lint clean. One existing facility catalogue effect finding remains in WeekPlannerWorkspace. No live changes. Next check split-pitch reverse targeting, reopen feedback and responsive review in synthetic Chromium, then Kommunikation. Finance mobile LCP and background rate limits remain open.

## 17 December 2026 · Spielbetrieb resource review

A conflicting booking in Belegung opens review for the selected resource. Ordinary bookings still focus the activity. The weekly incident list is reused by the dialog and resolution tracking, and filtering is memoised. Four focused suites passed 16 tests. Synthetic Chromium at 320/390/1440/3440 px checked room review and normal pitch selection callbacks (.tmp/timelineqa/). ESLint findings in the workspace fell from ten to one, four existing dialog findings remain. No live writes. Next verify multi-resource and split pitch targeting end to end and review planner dialog state, then Kommunikation.

## 17 December 2026 · Phase menu controls

Phase destinations now have 44 px touch targets and scroll within available screen height. Arrow keys, Home, End and Escape support keyboard navigation. Failed moves display feedback in the menu. Repeat submission is locked during saves. Seven suites passed 28 tests and focused ESLint passed. Local Chromium at 320/390/1440/3440 px checked opening from a grip, cancellation, last-item visibility and one mocked move in a 12-phase fixture. Screens in .tmp/menuqa/. Full persisted moves remain unverified. Next Spielbetrieb resource conflicts, then Kommunikation.

## 17 December 2026 · Phase scheduling drag

Reproduced Chromium cancelling a slow mouse drag at 4.5 px before the custom 5 px threshold. Trusted native mouse drags now start correctly. Only an active matching planning drag may assign or return a task. Disabled, pending and non-selectable states block scheduling. Return refreshes the original phase, and cancellation clears delayed expansion. Five focused suites passed 19 tests, ESLint passed. Local Chromium at 1440 and 3440 px verified Escape then a successful slow drag with one mocked assignment. Next check phase menus with touch and keyboard, then Spielbetrieb resource conflicts and Kommunikation. No live writes.

## 17 December 2026 · Unplanned task ordering

The planning grip now supports tap, Enter and Space, with explicit position selection and Escape cancellation. Hidden positions are preserved, overlapping reorders blocked and rejected saves rolled back. Phase-only handles invoke the scheduling menu. Compact planning rows use available panel width. Local checks passed 14 tests plus ESLint and Chromium at 320/390/1440/3440 px for position selection, cancellation and a mocked reorder. Screens in .tmp/rankqa/. Next exercise phase scheduling, including pending and non-selectable tasks, and native desktop drag. Database persistence remains open.

## 17 December 2026 · Workspace directory

Replaced the locked-looking placeholder with a searchable grid of authorised folders, nested paths, mobile recent/favourites shortcuts and 24-at-a-time rendering. Browse skips three unused archive/trash list queries and only loads tenant formatting context for direct document selection. Existing archive section retained. Local Vitest 36 passed, focused ESLint clean. Chromium component fixture with 906 synthetic folders checked search, expansion, reset and width at 320/390/1440/3440 px. Final single-run search to six matches took 48/46/58/51 ms respectively including automation overhead. Screens in .tmp/wpanels/. These are local results only. Signed-in full page, lifecycle views and server timing remain open. Next assess existing drag and drop in backlog and phase planning before extending it.

## 17 December 2026 · Dokumentation reading and navigation

The current space now drives tree loading and page creation directly, removing a serial lookup that could select the wrong space. Mobile navigation collapses above the white reading canvas. Inline page creation preserves input on failure. Search cancels stale responses and separates errors from zero results. Failed publishing now shows an error instead of reloading. Ten local tests and focused ESLint passed. Synthetic Chromium checks at 320/390/1440/3440 px covered navigation, creation cancellation, empty search and width. Screenshots in .tmp/docnav/. Full signed-in publishing, collaboration and performance remain unverified. Next Workspace.

## 17 December 2026 · Sponsor follow-up

Category and status filters combine with search. Active sponsors without a logo now have a direct upload link for managers in the missing-logo filter. Mobile action links no longer overlap the organisation link. Local synthetic Chromium checks passed at 320, 390, 1440 and 3440 px including filter combinations, link destinations and overlap checks. Screenshots in .tmp/sponsor-filters/{width}.png. All 16 focused tests and ESLint passed. No new data access or uploads. Full signed-in verification and performance rating remain open. Next Dokumentation, then Workspace.

## 17 December 2026 · Goal assignment checks

Local Chromium with synthetic component data passed 320/390 px touch selection and 1440/3440 px desktop drag. Escape restored focus, cancellation sent nothing, submission sent one expected mocked POST at each width. Fixed mobile action wrapping and stale selection across views. 35 tests passed in six suites, including service mocks for reader denial, tenant isolation and preserving existing links. Focused ESLint passed. Evidence in .tmp/goallink/{width}.png. No disposable TEST_DATABASE_URL was configured, so real database persistence remains unverified. Next continue Sponsoring, then Dokumentation and Workspace.

## 17 December 2026 · Linking goals to strategies

Managers can drag Verknüpfen onto a visible strategy or use the inline selector by touch or keyboard. This adds a focus link through the existing permission-checked endpoint and preserves other links. Escape cancels the selector. A cancelled drag, foreign payload or already linked destination makes no request. 19 local tests passed in five suites with mocked writes, including a denied save. Focused ESLint passed. No live changes. Next verify browser interaction at phone, desktop and ultrawide sizes and synthetic persistence for goals and tasks. Then continue Sponsoring, Dokumentation and Workspace.

## 17 December 2026 · Goal board gesture

Task status drag now supports a touch or pen handle with valid targets at the opposite screen edge. Tap or keyboard activation focuses the existing status selector. Escape or dropping outside cancels. Existing status PATCH and reconciliation remain authoritative. 13 local tests passed across three suites, including a mocked transition and cancellation. A Chromium component fixture exercised touch drop and keyboard focus at 320, 390, 1440 and 3440 px. No live tasks moved. Next verify real persisted moves with synthetic data, then target and strategy assignment including unassigned items. See the overnight sequence in SCE-BACKLOG.md.

## 17 December 2026 · Sponsoring

Live FC Allschwil sponsor-only import complete. Preserved the existing organisation and logo. Added 23 missing organisations and verified 24 active records. Cross-site image protection on the source site required hosting the original images in SCE asset storage. Verified all new files byte-for-byte. Do not repeat the import. No contacts, contracts or financial changes.

Local app change only. Directory has search, filters, logos and permission-aware contact links. 20 focused tests passed. Local Chromium component checks rendered 24/24 logo images and exercised search and filtering without horizontal overflow at 320, 390, 1440 and 3440 px. Full authenticated Preview and contact navigation still pending.

## 17 December 2026 · Finance at 500 lines and two signed-in users

[Baseline](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/Cnn7u2qAyWhcg7zjVd6nCUdnbBZv) 6831baa5b and [candidate](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/C9xu77F1xr8FxCCHtzGTMDDUrVRh) 443d0bd77 used Frankfurt QA wrappers. Product f5f2f60e9 renders the first 25 accounts per section and expands in place. All lines still participate in totals and approvals. Budget actions reuse the identity and authorization checks without loading navigation. 281 tests passed.

Paired Chromium users, two fresh budget loads and five subsequent tab round trips each per width per build. Repeat times measure click to displayed amount with protected request interception. Each pair observed correct expense totals, 50 initial rows and expansion to 75. No horizontal page overflow. Maximum CLS 0.012. QA settings, users, budget records and branch removed.

| Width | First LCP pair ms | Budget reopen median / p75 / max ms | Overview median / p75 / max ms |
| --- | --- | --- | --- |
| 390 | 2972, 2980 | 257 / 294 / 371 | 245 / 251 / 367 |
| 1440 | 924, 1056 | 257 / 295 / 383 | 245 / 252 / 265 |
| 3440 | 1104, 1184 | 306 / 351 / 878 | 263 / 528 / 760 |
| 320 4x CPU slowdown | 2196, 2232 | 644 / 718 / 912 | 416 / 539 / 657 |

Keep 9/10 open. First 390 LCP improved from 5708/5904 but still missed 2500. Only that pair hit each deployment first. 320 first LCP worsened from 1032/1528, while reopen p75 improved from 1988. Ultrawide overview p75 rose from 299. Background impersonation-context checks returned 429 four times vs two before. Trace server cold starts separately, preserve safety refresh and measure interaction latency before sign-off. Two users do not establish capacity.

## 16 December 2026 · Finance startup

Reduced duplicate setup and budget reads and omitted unused allocation snapshots (df8b3f3e5). Smaller allocation validator (e1a28ff06) saved ~2 KiB vs the first Frankfurt build. 267 tests passed in 28 suites. [Final isolated Preview](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/7Fw91Uzf4DYHfQGVMNkaaBf1bx11) d74ebfdbe used Frankfurt functions for QA only. Baseline bb947dab4 used US East. Combined changes cannot establish code-only gains. No production changes.

Signed-in Chromium with one synthetic two-line draft. Each of three sequential builds had 48 loads. Fresh context per page and width followed by five full reloads with protected request interception. First LCP baseline to final and final repeat median / p75 / worst, milliseconds.

| Width | Overview first | Overview repeats | Budget first | Budget repeats |
| --- | --- | --- | --- | --- |
| 390 | 2468 → 1392 | 600 / 1620 / 2324 | 8684 → 4504 | 728 / 752 / 1992 |
| 1440 | 2128 → 1620 | 1016 / 1056 / 1352 | 3700 → 1736 | 1584 / 1628 / 2248 |
| 3440 | 2372 → 1220 | 1252 / 1296 / 1336 | 3852 → 1540 | 1612 / 2012 / 2156 |
| 320, 4x CPU slowdown | 4652 → 980 | 920 / 1016 / 1348 | 5336 → 4280 | 1204 / 1232 / 1660 |

Final build had zero horizontal overflow, CLS below 0.01 and correct unsaved department arithmetic. Allocation open p75 was 400 / 432 / 445 / 1596 ms respectively. First 320 budget amount observation took 14.92 s under CPU slowdown, a diagnostic affected by main-thread work. First 390 budget response ended at 2367 ms. No guaranteed cold function, representative load, field INP or 9/10 sign-off. Removed temporary branch, branch settings, users and fixtures.

## 16 December 2026 · Authenticated Finance allocations

Tested application 1197e1801 in [isolated Vercel Preview](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/3FMTCXtaFdT1TEyHpqdFGxPT7enU) via QA wrapper bb947dab4. Only the synthetic QA database received the allocation migration. No production changes. 17 focused tests passed.

Two independent signed-in Finance editors at 320, 390, 1440 and 3440 px in Chromium. Verified amount replacement and unsaved indicator, rejection of team and department overspend, stale save refusal, reload, second editor save, first editor reload, graph expansion and document width. The expense graph uses club expenses as denominator, then department amounts for team detail. Team splits remain inside the parent. Verified on the server that an expense cut below allocated funds failed, a valid update persisted and the restored expense and income lines matched the starting amounts. The observer must wait for autosave completion before refreshing.

First contentful paint on the first paired mobile navigation was 3.82 and 4.04 seconds. Follow-up paired desktop loads were 1.04 and 1.40 seconds, ultrawide 1.77 and 3.89 seconds, narrow mobile 1.24 and 1.86 seconds. This is a short protected Preview sample, with no production speed inference. Next investigate initial response and client delivery separately before sign-off. No approval or banking changes. Both test users, roles and synthetic budget fixtures removed after the check.

## 16 December 2026 · Finance allocation review

Budget versions own an optional expense distribution and revision counter. Use department labels (club suggestions or custom names) and unique active club team IDs. Team amounts consume their department's envelope. Only account lines contribute to club totals. Draft edits use a version lock, recheck expenses and reject stale saves. Working revisions copy the approved split. Existing allocation files remain importable. Approved versions are read-only.

[Protected component Preview](https://sportclubevo-webapp-stage-6br2wbm5b-mds-projects-462da62c.vercel.app) uses synthetic browser storage. Checked the downloaded assets against the build and replayed them in Chromium at 320, 390, 1440 and 3440 px, separately with browser storage and a local disposable PGlite database via the Prisma service. Save, reload, remove, duplicate prevention, overspend and width checks passed. Local replay first contentful paint 80–268 ms, excluding network. Separate database checks passed for migration, tenant/role, approval, revisions and unchanged ledger. 16 focused tests and scoped type check passed.

Pending before release — apply 20261216220000_budget_allocations only in an isolated full app environment and verify authenticated line autosave, allocation and approval as two users. No shared migration, bank or production changes.

## 16 December 2026 · Production review after PR #1046

Read-only FC Allschwil review on 9d2eb7f43 at 390, 1440 and 3440 px. Board views opened, planner conflict filtering restored all activities, Finance showed the draft and the pending Raiffeisen request, and communication status filtering worked. No record edits, sends or bank actions. Audience text overlapped the magnifier by 14 px. Reset could replay the previous query on blur. Expanded task filters overlapped on mobile.

Local follow-up uses the shared search inset, explicit Enter or icon submission and one navigation for status plus query. Group expanded task filters below search. Synthetic Chromium at 320, 390, 640, 768, 1024, 1440 and 3440 px showed 10 px icon clearance and no page overflow. 33 tests passed in six suites. Evidence in SCE-preview-qa/search1047-{width}.jpg. Verify the complete pages after deployment.

## 16 December 2026 · STAGE release candidate

Forecast inputs now stay above changing comparisons. Mobile budget comparisons use labelled rows. A collapsed editor retains incomplete amounts. Local synthetic Chromium first edit moved 0 px at 320, 390, 1440 and 3440 px. Checked larger values through seven widths. After adding disclosure retention 175 tests in 21 suites passed and scoped TypeScript was clean. Whole-app performance remains unverified.

## 17:57 · Draft dashboard and forecast onboarding

Show the draft as the primary action, offer a forecast next step only with permission and the enabled feature, and omit the empty liquidity card. Skip the timing query without an available forecast. Verified 160 checks across 18 suites, scoped TypeScript and 16 local synthetic Chromium combinations (draft, restricted, empty and approved at 320, 390, 1440 and 3440 px). Checked fiscal-year links and overflow. Evidence in SCE-preview-qa/overview240-{width}.jpg. No live changes. Next review the forecast editor for layout shifts and departmental planning for team allocation integrity.

## 17:47 · Forecast saves and live planning totals

Budget and forecast editors now share the ordered save hook. The forecast summary updates with local edits. While edits differ from the saved comparison snapshot, withhold historical comparisons and formalisation. Once saves complete, one explicit refresh fetches the matching comparisons. No per-row router refresh. A new forecast version remounts its editor.

Local synthetic tests passed 158 checks in 18 suites and scoped TypeScript including both editors. The broader suite caught a missing budget flush name and formalisation permission contract. Restored the contracts without changing the existing checks. New hook tests cover stale responses, network failure, retry and untouched fields. Next verify full editor layout shifts when comparisons change, check the draft-only dashboard and extend departmental planning. No deployment or shared changes.

## 17:39 · Whole-unit paste and keyboard recovery

Budget and forecast cells now keep invalid input visible, mark errors in four languages, avoid untouched tab-through writes and block invalid saves. Whole-unit parsing accepts grouped Swiss numbers and rejects negative, decimal, malformed or oversized values without shifting digits. Expected movements pass the original input to the validator.

Local synthetic verification passed 101 tests across 12 suites and scoped TypeScript. Chromium tested the extracted budget and forecast cells at 320/390/1440/3440, including invalid paste, blur, correction, and one callback per corrected field. This isolated harness did not test database persistence or page layout. No live changes. Next check forecast save ordering and the full dashboard with a draft and no actuals, then departmental/team allocation persistence. The protected component Preview predates this fix.

## 17:29 · Budget save ordering and approval

Serialise saves for each account and allow different accounts to save independently. Editing invalidates outstanding acknowledgements immediately. Superseded queued writes are skipped. Unchanged focus and blur no longer write to the budget. Network errors keep the affected row dirty and block approval until saved. Avoid submitting duplicate saves from approval.

73 focused tests passed across 10 local suites including deferred responses and explicit recovery. Scoped TypeScript passed. No remote writes. Next guard whole-unit amount entry against malformed pastes and check invalid/empty draft recovery.

## 17:19 · Remove duplicate dashboard budget reads

The dashboard now derives the initial draft from its existing tenant-scoped read. It no longer opens the whole editing workspace to obtain totals. Draft summaries are opt-in, require budget visibility and are withheld for approved revisions, an empty draft, a currency mismatch or missing tenant accounts. No draft amounts flow into approved comparisons or trends.

Local only. Seven focused suites passed 59 tests including a single budget lookup, zero budget reads for actual-only users and isolation checks. Scoped TypeScript passed. The protected component Preview remains unchanged. Next check the complete dashboard in a synthetic shell with a draft and no actuals, then address allocation persistence and budget save reliability. No live writes.

## 17:15 · Finance draft dashboard, departmental planning and Raiffeisen

Show a clearly labelled draft when there is no approved baseline, preserve year selection and only load for budget access. Parallelise independent year, currency, configuration and account reads. Department allocations are a version-specific worksheet with explicit JSON save/reopen, balance and overrun feedback. No shared persistence or postings. Pending bank requests allow status refresh, file reconciliation and explicit two-step withdrawal.

[Protected synthetic component Preview](https://sportclubevo-webapp-stage-6og1anukt-mds-projects-462da62c.vercel.app) serves only the three components, sample records and simulated bank actions. 29 focused tests across five suites and scoped TypeScript passed locally. Chromium replayed authenticated Vercel responses at 320, 390, 1440 and 3440. Script and CSS byte hashes matched. Allocation edit, CHF overrun, file round trip, request refresh, cancel and confirmation passed without horizontal overflow. Screenshots SCE-preview-qa/preview230-{width}.jpg. No production changes. Next verify the actual authenticated shell, permissions, budget saves and first load when isolated QA access is available. Check department persistence options and avoid duplicating expense postings.

## 16:55 · Recover goal links in the filtered backlog

When a new task saves but its goal link fails, retry only the link. Reject missing save IDs and conflicting confirmation. Local synthetic browser checks at 320, 390, 1440 and 3440 confirmed one creation through failed, mismatched and successful link attempts. Six suites, 31 tests and scoped TypeScript passed. No live changes. Next priority is Finance, with any real tenant records kept outside source control and isolated Preview.

## 16:48 · Recover a saved task when linking fails

Close the goal's creation form once the task exists. Keep the saved ID for retrying the link alone, even after a dropped response. Require matching link confirmation, isolate state by goal, cancel stale reads and offer read-only recovery on load failure. Stable empty references prevent repeated loading on re-render. Four focused local suites passed 21 tests including dropped responses and switching goals, using mocked HTTP only. Next cover the same partial-success path in the filtered backlog, then check the updated goal form in Chromium. The development run now ends at 21:00 Paris time.

## 16:44 · Strategie → Ziel → Aufgabe

Use only these three entity names in the club development workspace, including its task creation, prioritisation, phase planning and associated links. Use “Übergeordnete Aufgabe” to clarify a parent relationship. Keep legacy data types, role keys and deep links intact. Compact creation opens with title, expected outcome where applicable, owner and due date. The disclosure indicates visibility and reveals further settings. Connected labels, narrower fields and stacked phone actions fix an internal overflow.

Local synthetic browser checks at 320 / 390 / 1440 / 3440 confirmed the labels, expanded and compact forms, draft restoration after ranking and no field overflow (order223). The combined local run passed 215 tests across 40 suites including both workspaces. No new Preview, customer changes or communication. Next review partial failures where creation succeeds but linking to a goal fails.

## 16:30 · Protect proposal drafts during prioritisation

Reordering no longer unmounts an in-progress proposal. Move focus into ranking, restore it to the original control on cancel/save/reload and confirm only acknowledged changes. Local 31 tests across seven suites passed after fixing an initial JSX error. Browser fixture rank221 entered text in the real creation form, changed order by arrow and keyboard, saved once to a mocked endpoint and recovered both draft and focus at 320/390/1440/3440. Found internal form overflow at 320 to address next.

## 16:25 · Pending training moves and keyboard return

Both the training editor and planner use the same tenant-scoped pending check, in parallel with the managed session lookup. If a request exists, show its proposed local interval, skip availability work and hold further requests. The existing server uniqueness guard remains authoritative. The inline panel takes keyboard focus and Escape returns to the initiating activity.

Local 7 suites / 45 tests passed, scoped TypeScript emitted no diagnostics. Chromium at 320 / 390 / 1440 / 3440 with synthetic HTTP responses exercised move, cancel via Escape, focus return, pending submission, reopen and absence of duplicate submit. No live requests, notification or deployments. Next check the proposal editor draft across reorder mode and accessible save feedback.

## 16:25 · Precise collision windows

A full pitch could hide a second half-pitch collision or highlight only one of the two bookings. Compare each assigned pair and retain the local resource on both sides while preserving the shared incident reference. The desktop timeline marks the actual overlap within a booking. Mobile lists its exact interval separately. No assumption of a full-length overlap when times are missing.

Synthetic tests covered both allocation orders, protected schedules, buffers and multiple subdivisions. In Chromium at 320, 390, 1440 and 3440, the final 30 minutes of a 180-minute dressing-room reservation occupied exactly one sixth of the bar. Room focus and conflict filtering passed. Evidence wk218-board and wk218-timeline.

## 16:18 · Spielbetrieb · Resolve resource conflicts and move activities from the day view

Coordinator priority is now rescheduling and resource allocation. Show affected bookings, exact overlaps and conflicting resources, including the separate home and guest rooms. The timeline highlights the affected booking, not unrelated resources. Verschieben opens the existing suggestions on demand, only for domain managers and excluding externally owned or unscheduled matches. Training uses the local-time request API. Approval remains server-controlled.

Local only. 15 focused tests passed serially after two initial timeouts, including training submission, role restrictions, protected matches and conflict focus. Scoped type check clean. Synthetic Chromium checked conflict focus/reset, room controls and training/match suggestions at 320, 390, 1440 and 3440 (wk216). Narrow warning chevron subsequently hidden to allow more space. Next check exact overlap shading, focus after expansion, pending states and narrow screens. Isolated redeployment still blocked. No live changes.

## 16:07 · proposal ranking

Managers can reorder an unfiltered proposal list using arrows or a numeric position, then save or cancel. Saving reuses sorted priority values, separating ties when needed. The server compares the complete visible ID and revision set in a serializable transaction. It rejects missing, stale and duplicate rows and changes only visible records. No schema changes. 28 local tests passed including permissions, failed writes, stale revisions, tie handling and touch controls. Scoped types passed. Executed the batch SQL against synthetic in-memory PostgreSQL with tenant isolation, unchanged rows and rollback verified. Local component fixtures order215-edit-* and order215-moved-* passed at four widths. Heuristic 9/10 for the rank mode. Authenticated end-to-end saving and live concurrency still unverified. Next verify the full filtered workspace integration and continue the planner review.

## 15:57 · phase completion

The phase close form requires an explicit decision for unfinished work. Completed and cancelled items need no destination. Local checks covered bulk and individual phase choices, failed destination loading, phase order and task creation. 36 tests passed in seven suites plus scoped TypeScript. No live close performed. Next add a focused rank mode for managers on the unfiltered proposal backlog. The existing model sorts backlogPriority descending then updatedAt descending. Preserve permissions and reject stale writes.

## 15:55 · backlog search repair

Visibility criteria previously overwrote the search predicate. Both now apply alongside tenant, goal and status constraints. Cancelled superseded reads, removed stale results on failures, added result counts and a reset that retains the goal, and made search and filters easier to use on touch screens. The API loads progress and milestones concurrently for visible IDs and omits internal access fields. Twenty local tests in five suites and scoped type checks passed. No live data used. Next address ranking controls within the existing priority model and test phase completion. Keep Preview pending until a protected secret source is available.

## 15:45 · direct match room selection

The daily view now has separate Heimkabine and Gastkabine controls. A coordinator can choose either side even when both are already assigned. On phones the side label sits above the control. Verified both callbacks, 30 minute room buffers and horizontal fit in local Chromium at 320, 390, 1440 and 3440 with synthetic fixtures (wk209-board-* in SCE-preview-qa). Twelve local tests passed, covering view-only, training, events and allocation capabilities including the club event exception. No live edits. Next verify editor focus, assignment persistence and 320px transition stability when secure Preview access is available. Also check goal planning and phase workflows.

## 15:38 · mobile drill-down

Compacted the goal filters, kept the selection stable while creating, and made opening a board bring the task list into view if space is tight. Local Chromium component checks with synthetic responses passed at 320, 390, 1440 and 3440 after increasing the fixture timeout on a busy machine. Verified branch opening, task display, returning from Backlog, unassigned filtering and horizontal fit. Images local206-goals-* and local206-tasks-* in SCE-preview-qa show the components without site navigation. 16 focused tests and scoped types passed. Authenticated Preview remains blocked as recorded below. Next check planner layout shift and role-specific controls.

## 13:23 · weekly match crests

The list now passes tenant identity through to the match presenter and preserves pre-resolved home and opponent logos when no newer source exists. Both image URLs, current logo precedence and square bounds verified. All seven previously failing suites passed locally, 34 tests, and scoped planner TypeScript passed. The full suite has not been repeated.

## 13:21 · planner regressions

18 tests passed across five suites covering the navigation wrapper, portal theme tokens, lazy training creation, streaming root and permission gating. Two remaining crest failures traced to lost pre-resolved logos in the weekly adapter. Recheck .tmp/week201.log and finish crest tests before committing adapter changes.

## 13:17 · shared goals

Each goal now shows the selected strategy first and discloses additional visible strategy links. Flat lists keep one row per goal. The combined workspace reuses permission-filtered strategy assignments, eliminating three redundant metadata reads. Local verification passed 16 tests across six files, including hidden links, branch selection, unique counts and metadata query calls. Scoped type check passed. No new Preview or measured speed claim. Next verify narrow-screen strategy navigation and planner regressions using local fixtures while secure Preview access is pending.

## 13:10 · Preview pending for fa2f454fa

Automatic approval review rejected sending a database credential via terminal input. Do not retry that method. A protected local secret source for the isolated QA database is needed. No new Preview verified. Continue local tests and browser fixtures, including multi-strategy goals, planner layout shift and regression checks. Staged QA script .tmp/desk199-test.cjs uses pending.invalid until a deployment exists.

## 13:09 · Vereinsentwicklung navigation

Preview 7fe7872d2 passed legacy links, panel navigation and search restoration at 320, 390, 1440 and 3440 with synthetic data and cleanup. First mobile LCP 3.18s, repeat 0.86s. Grouped the six destinations under Strategie & Ziele, Backlog and Phasen, retaining deep links, permissions and visited forms. Eight tests passed and scoped type check reported no errors. Verify new navigation, multi-strategy goals and mobile filters in desk199 before rating.
## 13:01 · daily board and occupancy

[Preview 7fe7872d2](https://sportclubevo-webapp-stage-b01w8sbv0-mds-projects-462da62c.vercel.app/dashboard/planner/week). Verified four widths with temporary fixtures, three scheduled matches, two fields, four rooms and nine reservations. PC timeline and mobile grouped bookings reflected room buffers. Editor opening, day and week transitions, search, reset and pitch navigation passed. First 390 reload saw two nodes during streaming. Rechecked after settling with a single board on both phone widths. Cleanup confirmed in week198 and week198b. No save test or role matrix yet. Local compact-filter follow-up has 11 focused tests passing. Recheck filters and 320px shift (~0.154 on pitch transition) in next Preview. Next check strategy workflow, run desk197-test adapted to desk198, and close remaining regression checks.

## Daily planner · Preview 3ce1a7099

Isolated week197b passed date switching, editor opening, search, reset and weekly navigation at all four widths. Cleanup confirmed. The Spiele shortcut still targeted Kalender. Changed links to the day board and seasonal team, compacted the header and focused the selected allocation. Fourteen focused tests and scoped types passed locally. Verify desk198 and real buffered bars in isolated QA.

## Approved day-first design · 16 December

The approved target supersedes week-first. Standard Liste opens the selected day, today when populated, or the next scheduled day. Weekly return and specialist tools remain accessible. Activities and the resource timeline share reservation data. Verify desk197 with filtered and overlapping bookings, editing and read-only roles. Six focused tests and scoped type check passed locally.

## Daily allocations · 16 December

[Research, decision and checks](SPIELBETRIEB-DAY-PLANNING.md). Combined day inside Liste with one-click weekly return, home and away rooms, filtered bookings with time buffers, and permission-aware editor. Five focused tests and scoped types passed. Verify on desk196 with temporary QA. Also run strategy test and resolve remaining week195 suite failures.

## Afternoon check · fd93d2f6f

[Frankfurt Preview](https://sportclubevo-webapp-stage-a3kub4qrb-mds-projects-462da62c.vercel.app) · week195b completed on 320/390/1440/3440 with synthetic data cleanup. Missing allocation editor opened and cancelled, search/reset kept browser context, filters and perspectives opened. 390 list controls fell from 715 to 486px. Escape left editor visible in week195, investigate. Follow-up improves squeezed search and closes expanded filters on perspective changes. Reverify on next build. Check .tmp/week195-unit.log and run .tmp/desk195-test.cjs on isolated QA next.

## 16 Dec 2026 afternoon · Spielbetrieb and Vereinsentwicklung

Until 17:00 Paris focus on single-page planning and strategy drill-down. Synthetic Frankfurt Preview only. No live changes. Initial UX ratings 5/10 planner and 5.5/10 games. Baseline Preview 41b2a40e6 at 320/390/1440/3440 showed list controls ending at 715px on 390px phones. First pass groups filters, switches via client navigation, shows missing assignments with permission-aware editing, and shows preparation gaps on collapsed match cards. Local targeted types and 49 focused tests passed. Broader initial sweep had 30 failures out of 927 during edits, triage and rerun pending (.tmp/week194-unit.log). Responsive test now requires 44px tabs.

Next verify this commit and strategy hierarchy on isolated Preview using .tmp/week194.cjs and .tmp/desk192-test.cjs with updated URLs and screenshots. Check mobile space, editor access, filters, matches, performance and club strategy creation. Continue toward the unified board in VEREINSENTWICKLUNG-BOARD-PROPOSAL.md. No 9.5 sign-off yet.

## 16 December · 11:48 Paris · handoff for noon

**Current isolated Preview** [41b2a40e6](https://sportclubevo-webapp-stage-o9bf1je6e-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung). Frankfurt ready. Synthetic QA passed and cleanup confirmed. Four widths (390, 1440, 3440, 320 px), all 16 redirects, retained phase filter, queue history and simulated 503 recovery, inbox search/filter reset, view menu bounds, End/ArrowDown/Escape and focus restoration, visible week planner and request links. No horizontal page overflow. Screenshots in SCE-preview-qa/desk192-{overview,tasks,priorities,phases,summary,queue,retry,inbox,viewmenu,filtered,games}-{width}.jpg. No external communications or production or STAGE changes.

First navigation / reload LCP in ms at those widths respectively 6184/772, 848/700, 1504/792, 1072/736. First 390 px visit TTFB 2840 ms and another 2814 ms until response end. Delivery delays warrant investigation before claiming 9/10. One sample per width, not field data. Queue LCP 780–1048 ms, Inbox 668–1028 ms, games 696–824 ms. Max observed CLS below 0.009.

**Local only after user said proceed**. StrategyBranches and goalBranches put the existing goal records and their task board under expandable strategy rows, one open branch at a time. The flat list remains available. Unlinked goals stay reachable. Shared goals reuse one record. Creation receives the selected strategy. Strategy authoring, overview, all tasks, backlog and phase entry points remain. Replaced the overly broad all-clear summary. 43 focused checks passed. Scoped TypeScript recheck on 6a72beb2e passed. Confirmed presence of 44 screenshots from the prior isolated Preview across the four widths. No new deployment for the local hierarchy. The earlier standalone interactive prototype is a design example only.

Next verify the local tree with populated, shared and restricted strategies and contextual saves at four widths. Complete navigation consolidation and cold-load work. Avoid treating proposed design scores as verified. The noon automation must finish after this handoff.
## 16 December · 11:41 Paris · next actions

The user has now asked to proceed after the drill-down proposal. Begin the integrated hierarchy as a local change, preserving all six entry links and respecting permission-scoped goals. Check app/(admin)/vereinsleitung/club-entwicklung/page.tsx and its DevelopmentDesk. Keep this separate from the running deployment. Finish by noon.

41b2a40e6 is already deploying to [isolated Preview](https://sportclubevo-webapp-stage-o9bf1je6e-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung). Do not deploy again. Mobile inbox view menu now aligns to the right of search, keyboard focus navigates with arrows/Home/End and Escape. Direct week and authorised request links replace match header overflow. Goals hide ineffective filters. Local overlapping runs passed 144, 239 and 37 tests plus scoped operational types. No live work.

Check .tmp/desk192-qa.log before running QA. If absent, inspect the existing build, then run the prepared .tmp/desk192-test.cjs once in the same isolated QA environment. It measures first navigation and reload, tests new links and keyboard menu bounds plus all desk191 checks. Use the verified desk191 evidence if needed. Complete handoff from 11:50 with screenshots, Preview URLs, risks and the separate local proposal.
## 16 December · Board request for research and proposal

See [Vereinsentwicklung board and backlog research](VEREINSENTWICKLUNG-BOARD-PROPOSAL.md). The user requested a proposal. Do not replace the live hierarchy yet. The interactive offline file Vereinsentwicklung.html in the shared workspace and SCE-preview-qa/proposal-{320,390,1440,3440}.png demonstrate the option. Separate from the existing desk191 Preview. Continue independent safe work on Spielbetrieb and Kommunikation and verify first loads. Final handoff from 11:50 Paris.

## 16 December 2026 · 11:21 Paris · consolidated Preview verified

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-bvtdqqkdk-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung) from 874f00044. Preview ready, no deployment pending. Synthetic QA cleanup confirmed. STAGE and production unchanged. No messages sent.

- 390, 1440, 3440 and 320 px in that order. All 16 legacy entry checks passed. Goal, task, backlog and implementation sections and phase search retention passed. Queue history, return, simulated 503 and retry passed at each width. Inbox search, quick filter and clear passed. No page overflow. Matchcenter list loaded. Local screenshots in SCE-preview-qa/desk191-{overview,summary,tasks,priorities,phases,queue,retry,inbox,filtered,games}-{width}.jpg.
- Browser LCP in ms for each width in that order. Goals 8108 / 892 / 976 / 1772. Queue 1672 / 680 / 960 / 1040. Inbox 1776 / 884 / 1212 / 876. Games 548 / 1152 / 1620 / 832. Max observed CLS 0.014. One sample per width. The slow first visit is unexplained. Performance 9/10 remains unverified. No delivery, live approvals or training form submissions exercised in Preview.
- Next simplify ZieleWorkspacePanel when there are no strategies or everyone lacks an owner, and provide recovery for empty filtered results. Review mobile toolbar spacing in Kommunikation and Spielbetrieb. Budget time for a second cold versus warm browser sample before 11:50. The isolated script .tmp/desk191-test.cjs can be reused, with unique screenshot names. Stop by 12:00 Paris.

## 16 December 2026 · Spielbetrieb training times and verification

- The shared 24-hour field now prevents invalid Enter submissions and blocks native form submission after invalid blur. Correcting the time clears the error. Tab uses blur once, avoiding duplicate schedule updates. Compact fields no longer reference hidden helper text.
- Fixed the audience test clock and missing test-only cache and roster data (8e8abb425). Updated training coverage to exercise the actual labelled inputs, shared layout, secondary publication panel and both resource assignments on the current creation route.
- Local synthetic checks passed across 114 suites (1,125 tests, 88.53 s) for training, Matchcenter, activity times and communication. After refining external value resets, 43 focused checks and scoped lint passed. No delivery, database integration or production work. Browser navigation is not supported by the unit environment.
- Next publish the consolidated local work to one isolated Frankfurt Preview. Recheck training validation, Spielbetrieb request history, communication search and the single-page board at mobile, desktop and ultrawide widths. Record actual navigation times separately from test duration.

## 16 December 2026 · Spielbetrieb and Kommunikation morning handoff

Branch codex/sce-vereinsentwicklung-workspace. Base STAGE 9f6846c07. Local follow-up to 5838c5539. Registration of a move still uses the existing server policy. Embedded queues now wait for first open, distinguish history and current requests, and retry failed reads. Matchcenter removes duplicate season text. Inbox cancels superseded reads, skips signature fetching for read-only roles and avoids refreshing mailbox counts for every search. Larger controls, a vector star and simpler mobile heading. No sending or live changes.

Local scoped types passed. 17 queue and inbox checks and 35 announcement and campaign checks passed. The latter two creation tests were looking for links. They now click the real modal triggers and check both trigger and link absence for restricted users. Initial wider run 1074 passed and 17 failed before fixes. 14 training failures still to triage, plus unhandled errors in session-allocation mocks. Inspect .tmp/morning190-test.log and compare with STAGE. Preserve permission and audience safety, including guardians. No disposable test database configured.

Next verify these latest changes in a new isolated Frankfurt Preview using synthetic data only. Prior signed-in baseline screenshots are desk189-* in SCE-preview-qa. The existing isolated QA utilities in .tmp are local only. Never publish test scripts, logs or credentials. Review mobile, desktop and ultrawide. Continue simplifying Spielbetrieb and Kommunikation, then revisit populated Vereinsentwicklung states and cold startup. Finish by 12:00 Europe/Paris on 16 December 2026. Production stays unchanged.

## 16 December 2026 · One-page Vereinsentwicklung

Board direction supersedes the five-view design. The overview now combines leadership, strategies, goals, tasks, initiative priorities and phase scheduling. Keep multiple areas open, retain local drafts when collapsing and jump directly to a section. Existing explicit view links redirect with their filters. The phase planner opens unplanned work first. Record detail pages remain available.

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-nemz4o3kv-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung) 5838c5539. Synthetic signed-in Chromium at 390, 1440, 3440 and 320 px. All four old links opened the intended section at every width. No document overflow. Phase search persisted across section jumps. Fixture cleanup confirmed. First desktop, ultrawide and narrow phone LCP 888, 972 and 892 ms after initial phone LCP 3088 ms. Earlier Preview 220c29acf recorded 6000 ms on first phone visit. Single samples, no causal attribution. Fresh target 2500 ms remains open. No live data or production changes.

Local tests passed across two runs, 380 in archived checkout with Git SQL bytes and 19 from installed workspace for Next resolution. Disposable DB integration not run. Replaced obsolete focus badge prop assertion with checks on current focus rows. Subsequent local render and read cleanup passed scoped types, focused lint and four interaction tests. Provisional UX 8.6/10 from 6.5/10 for board workflow. Need populated strategy and initiative edit coverage, simultaneous changes, and independent permissions before sign-off. Next simplify Spielbetrieb requests and communication inbox.

## 16 December 2026 - Authenticated registration and communication verification

- [Replacement Frankfurt Preview](https://sportclubevo-webapp-stage-d6zbpaojv-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) f66b505269d5bd8f51d76e3504738359d0201fdc. Restored the exact approved PNG from [PR 743](https://github.com/Clipse078/sportclubevo-webapp/pull/743) in 92c503be6. Existing SHA256 unchanged, matches 583698df. ecce228a2 moved suggestion lists above drawers. f66b50526 removes duplicate empty-state audience creation and checks the single modal trigger. 798 local tests across 97 suites passed.
- Synthetic authenticated Chromium at 390 / 1440 / 3440 / 320 px. Two eligible mention candidates. Taps on both phone sizes and clicks on desktop and ultrawide selected a recipient. Removing it before submission left zero mention records. Registration comments created and edited, task comments created and edited, and [inbox settings](https://sportclubevo-webapp-stage-d6zbpaojv-mds-projects-462da62c.vercel.app/dashboard/communication/inbox) saved layout, density and split then reset on all four widths. All 12 flows passed without horizontal overflow. No live notification delivery tested. Temporary roles and fixtures cleaned up. No STAGE or production changes.
- 20/20 assignment, removal, reassignment, contacted and archived changes persisted with intact remarks and 20 audit entries. Editor LCP 2752 / 884 / 900 / 824 ms. [Waiting list](https://sportclubevo-webapp-stage-d6zbpaojv-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations/warteliste) tested after editor, 1,000 rows, initial 30. Search 62 / 59 / 87 / 51 ms. First byte 72 / 50 / 70 / 61 ms. Response complete 2467 / 921 / 300 / 1963 ms. LCP 2928 / 1128 / 876 / 2476 ms. CLS below 0.002. Preview-only shell streaming yielded 6-8 chunks per navigation.
- [Control Preview](https://sportclubevo-webapp-stage-l8rslmmyq-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations/warteliste) 3a1ac8317 had streaming off and waiting list first. 390 px first byte 2831 ms, response complete 5586 ms, LCP 6428 ms, one body chunk. Matching runtime logs recorded pool startup 514 ms and client initialization 72 and 239 ms. Streaming Preview 390 px pool startup 542 ms, clients 67 and 287 ms. Timings can overlap. Different warmup order and separate deployments prevent a causal comparison. Do not infer a 9/10 cold-start pass or enable streaming globally. Next measure identical first visits with route-level timings for authorization, list reads and rendering.

## 16 December 2026 - Morning handoff

Work stayed on codex/sce-dashboard-live-data. Production and STAGE unchanged. The measured cold-load goal of 9/10 remains open. No aggregate design score assigned.

- [Latest isolated registration Preview](https://sportclubevo-webapp-stage-nw37eopda-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) c76cf5bb2. Four Chromium widths (320, 390, 1440, 3440). All 20 assignment and status changes persisted with remarks and audit entries. Only 30 of 1,000 waiting records are rendered initially. Search 42-109 ms, warm editor LCP 504-1000 ms. First mobile waiting-list LCP 6664 ms. The response ended at 5758 ms, so further client slimming alone is unlikely to close this gap.
- [Phase board](https://sportclubevo-webapp-stage-7sgbhgmt5-mds-projects-462da62c.vercel.app/vereinsleitung/sprints) f4d66b3b1. Creation, progress, conflict recovery and focus passed. Controls ready 841-1107 ms. [Meeting actions](https://sportclubevo-webapp-stage-1jnlxku3e-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) f8565e0df loaded 103 open items correctly. [Finance](https://sportclubevo-webapp-stage-1jnlxku3e-mds-projects-462da62c.vercel.app/dashboard/finance/invoices?register=suppliers) checked with 800 synthetic customers. Bulk invoice editor tests were offline only. No bank, invoice sending or live email operations.
- Local only after registration Preview through 1b2571e1e. Task timeline refresh failures now retry reads without repeating confirmed writes. Offline Chromium at all four widths verified one submission, draft retained on retry and no overflow. Three recovery tests and scoped types passed. Combined task, communication and registration suite passed 758 of 759 checks. Existing approved background checksum mismatch remains open. No test bypass. Focused lint reported no errors and one warning about reading the latest request counter during task timeline cleanup. The counter invalidates pending reads.
- FC Allschwil trial email branch codex/brand-trial-notification at aee84e7 is separate and local. 14 tests and 16 offline render scenarios. Real mail clients unverified.
- QA scripts reported cleanup of temporary fixture records and role grants. Audit and reference history retained. No fresh fixtures since cleanup.
- Next resolve the approved background source, then test post-Preview comments and inbox settings with synthetic accounts and suppressed notifications. Measure registration response streaming and cold startup independently before release.

## 16 December 2026 - Registration lookup cost and Kommunikation usability (local only)

- cc70c9c39 reuses the authorized tenant for internal comment suggestions. Empty search reads at most 12 memberships. Typed input prefilters on the first token and checks 60-row batches until 12 visible matches or exhaustion. 68 focused checks and scoped types passed. A 1,000-row synthetic test checks the requested limit, not hosted query latency.
- 1530c6033 coalesces inbox preference changes, keeps newer edits through stale responses and works without storage. 1f6952bd9 tracks a drag from its starting split, batches movement by frame, restores cancelled gestures and supports ultrawide keyboard resizing. Six targeted tests and scoped types passed. Offline Chromium 320/390 list-detail navigation and 1440/3440 split drag 38 to 48 percent with one save, keyboard 49, blur rollback and stacked resize passed using intercepted settings.
- 80452c7c9 tests tenant-scoped team denial with current allocation reads and the canonical Hauptfeld label for STADION. Combined registration/task/communication run on 1f6952bd9 passed 755 of 756 checks across 91 suites. The approved background checksum check still fails (expected 583698df, actual 785536d9). The PNG and checksum source have identical Git objects to local origin/STAGE e98174664. No artwork, checksum or gate changed. Reconcile with approved source before release.
- Next authenticated Preview should cover internal and task comment creation/editing with notifications suppressed and inbox preference persistence. No deployment in this pass.

## 16 December 2026 - Comment recipient integrity and mobile selection (local)

- Task and internal comments track selected occurrences through edits, drop deleted recipients and discard late searches (0d92e1263). Old records have no offsets. Ambiguous identical names require reselection. No schema or notification policy changes.
- 324 checks in 48 files passed with four workers, scoped type check clean. Earlier parallel run timed out on the 1,002-row fixture. Task fixtures now provide the actual response choices, push preference and jsdom editor hit testing (e5f9ec90a).
- 4ea966507 gives both pickers a light surface outside the app shell, visible active row, initials and 44px minimum submit target. Four targeted tests passed again. Offline Chromium at 320/390/1440/3440 verified Escape, reopen, arrow selection, Enter, submitted recipient and no horizontal overflow in both composers. Synthetic callbacks only. Latest isolated Preview c76cf5bb2 predates these changes. Check authenticated editing with a second synthetic recipient before release.

## 16 December 2026 - Internal comment reliability
- Local 3abbd4cd3. A thread lookup no longer creates a record on opening an empty discussion. Only an editor submitting the first comment requests creation. Disabled panels do no work. Keyed state and cancelled lookups prevent cross-record draft carryover. Loading no longer briefly displays an empty thread.
- Confirmed comments stay visible if their follow-up read fails. Retry reloads comments only and keeps a new draft intact. Unconfirmed saves retain the text and explain the uncertainty. 235 tests across 34 suites and scoped types passed. New tests used synthetic responses only. No communications sent.
- Next fix mention search races and keyboard selection. Current keyup resets the highlighted row after arrow navigation and can reopen a dismissed menu. Removed mentions must not leave a recipient in the submitted payload. Verify these with synthetic responses before any additional Preview.

## 16 December 2026 - Registration delivery and editor retest
- [Frankfurt isolated Preview](https://sportclubevo-webapp-stage-nw37eopda-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) c76cf5bb2f461a8fa85f45a246722c3fd5aa4f33 includes 124ba6602 and Finance 6234f1cac. Registration checks only on this deployment. Chromium widths 390 / 1440 / 3440 / 320.
- 1,000 waiting rows, 30 initially rendered. Search 99 / 109 / 82 / 42 ms. Focus, detail, remark, filters and both drawers passed. Eight email and eight internal-comment tab openings used browser-intercepted synthetic responses. No communication requests on focus or writes. The empty comment label briefly appeared before the final request in one trace. Fix initial loading and stale responses next.
- Separate isolated editor pass. Assignment, removal, reassignment, contacted and archived all persisted with remarks intact, 20 HTTP 200 edits and 20 audit entries. Both scripts confirmed cleanup of temporary roles and fixtures. No production changes.
- First waiting-list LCP 6664 ms, response start 2849 ms and response end 5758 ms. Other LCP samples 1396 / 1420 / 860 ms. Editor LCP 1000 / 504 / 896 / 716 ms. Cold-start target remains open. The measured local JS reduction did not demonstrate a cold LCP gain.

## 16 December 2026 - Communication tabs and registration startup
- 124ba6602. Keep registration details, the workflow and remarks immediately available. Load email and internal comments code separately on intent and mount panels only on selection. The internal comment panel no longer tries to create a thread when lookup fails with 403, 429 or 500. Preserved 404 missing-thread behavior. Extracted the shared spacing token after tests surfaced a circular import.
- 231 local tests passed across 33 suites plus scoped types. Used real panels with synthetic responses. Hover and focus made no data calls. Selecting each tab loaded the existing thread and its content with no writes. Local minified esbuild component graphs including eager chunks, React and Next external, gzip bytes 88,610 to 80,810 for inbox and 75,294 to 68,021 for waiting list. These estimates do not measure deployed cold starts.
- Next verify deferred tabs and assignment/status in one combined isolated Preview. Stub communication endpoints in the browser to avoid any thread creation or delivery. No shared deployment.

## 16 December 2026 - Invoice review at club scale
- 6234f1cacba330f884be3a61c471d76c8b37440a. The review now searches names, email and town without changing the selected recipients or line prices. A filtered review disables confirmation until the full list is restored. Manual contact warnings use the same normalized identity as issuance. The existing server checks and totals still apply.
- 46 Finance tests and scoped types passed. Offline Chromium tested 800 synthetic recipients at 320 / 390 / 1440 / 3440 px with the authenticated light theme, stub navigation, blocked network and disabled commands. Select-all through two animation frames 30 / 24 / 27 / 23 ms (one local sample each). Corrected two invalid entries, used PageDown and next page, found recipient 800, verified the disabled state and restored confirmation. No horizontal overflow detected. No invoices created or sent. No new deployment.
- Next profile which registration drawer dependencies must be on the initial route. Preserve immediate access and focus restoration. Measure on isolated Preview only if the change materially improves the bundle.

## 16 December 2026 - Bulk invoice preparation
- Local 0a98c5711 and 3ab56f560. Five edits to a batch name with 800 synthetic recipients no longer repeat 4,000 debtor checks. Local jsdom sample 98 to 35 ms for the sequence. Reuse identical itemized quotes while continuing to calculate member tariffs individually. Skip hidden ledger filtering in the editor.
- Adressen prüfen focuses the first invalid input, including recipients beyond the visible page or outside the current search. After correction continue to the next incomplete address. Changes stay on this draft. Checked quantity and total changes, removing and restoring a 200-person team, search, corrections at indices 32 and 799 and unchanged source contacts. 45 local Finance tests and scoped TypeScript passed. No invoice commands or shared writes.
- Next verify mobile, desktop and ultrawide layout in Chromium with a local synthetic issuer and disabled actions. No new Preview or measured browser rating for these changes yet.

## 16 December 2026 · Registration types and waiting-list delivery

- [Isolated waiting-list Preview](https://sportclubevo-webapp-stage-4u3hz4w20-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations/warteliste) cfc46eb343e4591c26f7043fc40c88ca72eced5e includes 4721713a1 and 25b75c9c2. Added membership, volunteer, referee, camp and event filters. Deduplicated repeated club/team/coordinator projections within each response. Fixed split dates, type, priority and status text, removed duplicate team names and redundant headings. 201 local tests plus scoped types passed.
- Chromium 390 / 1440 / 3440 / 320, 1,000 waiting entries. Decoded page dropped from 709,406 to 470,002 bytes (34%). Search 44 / 75 / 102 / 37 ms. Checked actual text line count instead of badge height after the fixed 20 px badge tripped the first probe. All four widths passed single-line values, Gestern after club midnight, remarks, list expansion, focus, status, priority and all five new inbox filters. No overflow. Fixtures and role removed after each run.
- First 390 LCP 6500 ms. Repeat run 2736 / 2300 / 720 / 764 ms, max shift 0.0015. Phone startup remains open. Next profile 800-recipient invoice selection and validation with local synthetic data. No production changes.

## 16 December 2026 · Relative waiting dates

- At 320 px Preview showed a previous-day entry as Heute because it was less than 24 hours old. The list and drawer now count calendar days in club time. 199 local checks and scoped types passed, including Swiss and London midnight plus both Swiss clock changes. Verify on next combined Preview.

## 16 December 2026 · Large waiting list and phase task focus

- [Waiting list Preview](https://sportclubevo-webapp-stage-7sgbhgmt5-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations/warteliste) f4d66b3b1720890e47a762f4bc5e5b0b4726391e includes 87e93bac3 and 82459be7a. 197 registration and 175 phase checks plus scoped types passed. 1,000 local repeated-field fixtures reduced decoded JSON from 726,451 to 123,136 bytes (median unpack 1.32 ms over 13 runs). Preview used more varied, longer data. Decoded HTML was 709,406 bytes. These are different measurements.
- Chromium 390 / 1440 / 3440 / 320. Verified 1,000 synthetic waiting entries, 30 initial rows, focus on row 31, full search, exact final applicant remark, detail open/close, restored focus, ended/rejected and urgent filters. Search 64 / 69 / 117 / 43 ms, LCP 7084 / 2432 / 2528 / 748 ms, shifts below 0.003. No overflow. Further reduce repeated team/season data. The cold request remains slow.
- [Phase Preview](https://sportclubevo-webapp-stage-7sgbhgmt5-mds-projects-462da62c.vercel.app/vereinsleitung/sprints) stale changes reconciled, completion and creation saved, progress updated, new task link received visible focus at four widths. LCP 612 / 436 / 552 / 536 ms, controls ready 1107 / 841 / 934 / 880 ms, shifts below 0.066. Both sets of fixtures and temporary grants removed. Reference and audit history retained. Production unchanged.

## 16 December 2026 · Shared registration render lookup

- Registration detail, inbox, waiting list, coordinators and scope options reuse the active tenant lookup for the same exact slug within one React server render. Separate URL membership and permission checks remain in place. Status writes still resolve the active tenant directly.
- 196 local tests in 30 suites and scoped types passed. In a simulated render for two clubs, six helper calls performed two active tenant resolutions and each query retained its tenant scope. Recheck on the next combined Preview. No measured cold-start gain claimed.

## 16 December 2026 · Verified phase creation rights and live progress

- [Frankfurt phase Preview](https://sportclubevo-webapp-stage-d9ilxhd8d-mds-projects-462da62c.vercel.app/vereinsleitung/sprints) 17fc9abd1ef9d0048e03f9b6e18a10b395aeb682 includes 999e473fb. Board counts come directly from the visible tasks, bypassing separate header reads and unused strategy/child lookups. 174 tests in 24 suites and scoped types passed.
- Chromium 390 / 1440 / 3440 / 320. Manager without creation rights saw no create controls on board or planning. Direct requests returned 403, no task writes. With creation rights verified 409 reconciliation, status updates, Enter submission, single saved task and membership, progress 1/3 → 2/3 → 2/4. Temporary grants and fixture records removed, audit and issuance history retained.
- Authorized samples LCP 644 / 472 / 668 / 508 ms, controls ready 939 / 851 / 900 / 795 ms, board GET 161 / 117 / 215 / 145 ms. Shifts including creation 0.053 / 0 / 0 / 0.065. No overflow. Initial cold restricted entry 5700 ms on 390. Cold performance target open. Phone review shows the native progress track needs SCE styling and new cards should receive focus after creation. No production changes.

## 16 December 2026 · Phase Preview results and creation access

- 02c273c52bc95601f132d08bb0d1dc15ec51babb · [Phase Preview](https://sportclubevo-webapp-stage-kh9wd3ejm-mds-projects-462da62c.vercel.app/vereinsleitung/sprints). Chromium 390 / 1440 / 3440 / 320. Verified stale 409, preserved competing edit, DONE persisted, phone status filters and Enter creation with one actual task and one membership per width. No overflow. Task POST 226 / 245 / 210 / 185 ms. LCP 2476 / 1584 / 528 / 532 ms on authorized pass, 5824 ms on first cold entry. Programmatic conflict plus move shifts 0.064 / 0 / 0 / 0.073, down from 0.213 / 0 / 0 / 0.180. Including creation 0.113 / 0 / 0 / 0.122. Both QA runs cleaned up, reference and audit history retained.
- The first run with a manager lacking tasks.create exposed a create control and returned 500 at 390 and 1440. Local fix 999e473fb checks that right on planning, board and API, returning 403 before attempting creation. 173 checks across 23 suites and scoped types passed. Next verify hidden controls and direct 403 in next combined isolated Preview. Investigate phone shift after creation. Production unchanged.

## 16 December 2026 · Stable phase task list and creation recovery

- 6cba1f090 preserves mobile task order, status counts, grouping and creation drafts across resizing. Desktop keeps drag targets. 75554aa66 adds Enter and keeps assignment retries tied to the created task after further errors. 02c273c52 rejects creation against an already completed phase before writing. A concurrent closure between creation and assignment can still produce a partial save handled by the retry flow.
- 171 local tests across 23 suites and scoped types passed. [Isolated Preview](https://sportclubevo-webapp-stage-kh9wd3ejm-mds-projects-462da62c.vercel.app/vereinsleitung/sprints) building. Next verify conflict recovery and persisted Enter creation on four widths. No production changes.

## 16 December 2026 · Goal and phase board conflict checks

- 2db29cd88c5309bdf357617fdf768851641d00c8 · [Isolated Preview](https://sportclubevo-webapp-stage-8n5fbzpx9-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=ziele). Goal board now keeps cards stable on phones with a status filter. 144 tests across 19 suites and scoped types passed.
- Chromium 390 / 1440 / 3440 / 320 px. Goal board only loads on expansion (447 / 243 / 269 / 263 ms). Enter created one task per width with focus restored. Verified phone filters. Both goal and phase boards returned real 409 for competing QA changes, reloaded WAITING, then persisted DONE across all sizes. Phase drag at 1440 needed a separate retry with stepped pointer motion after a synthetic drop missed. All fixtures and grants removed, issuance and audit history retained. No production changes.
- No initial shift or horizontal overflow. Goal LCP 6328 / 2120 / 508 / 548 ms. Programmatic conflict plus move shifts improved to 0.040 / 0.023 / 0.005 / 0.110. Phase LCP 840 / 604 (retry) / 2116 / 548 ms. Phase shifts 0.213 / 0 / 0 / 0.180. Next replace stacked empty phase lanes on narrow screens with stable rows and a status filter, retain desktop drag and creation. Review conflict notice height at 320. Cold entry remains below target.

## 16 December 2026 · Inline goal tasks and stale board recovery

- c7f114fe819d8f31cf31403b05e18e0970652cd3 · [Isolated goal board Preview](https://sportclubevo-webapp-stage-oj9sqkpc4-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=ziele). Goal task creation stays on the board and focuses the saved task. Goal and phase conflicts reload current data without replaying writes. 143 local tests in 19 suites and scoped types passed, including draft recovery and phase conflict handling.
- Chromium 390 / 1440 / 3440 / 320 px. Zero board reads before expansion. Enter submitted a single task and all four links to the correct goal were checked in the QA database. Simulated competing edit via isolated fixture, real 409 on stale move, preserved WAITING, then DONE persisted. No horizontal overflow. Synthetic goal, tasks and grants removed. QA issuance and audit history retained.
- Single LCP samples 6064 / 2188 / 688 / 564 ms. Open to form ready 1078 / 228 / 234 / 225 ms. Initial and creation shifts zero, but programmatic conflict plus move registered 0.148 / 0.031 / 0.007 / 0.676. Next isolate the movement on phones. Avoid replacing the entire board with a loader during reconciliation. Review status control affordance, phase conflict checks in Preview and cold load separately. Production unchanged.

## 16 December 2026 · Goal delivery and concurrent moves

- 3bad535d7 shares one scoped task read across linked initiatives and goals. Goal details use the same progress snapshot as their connected task list. The synthetic 100-goal regression verifies one task lookup, includes rows past 2,000 and counts an eligible child once even when many goals share its initiative.
- 0c7fc60c9 checks the previous status of goal and phase moves again on the database write. A mismatch returns 409 without creating a misleading audit entry. Older callers omitting the expected status retain their previous behavior.
- 4c4ea86e6 removes the busy spinner once a phase report appears. Of three initial failures, two were outdated test fixtures. Aligned two-of-three progress with the existing 66% floor rule and added the missing synthetic sequence and ledger plus reference assertions in the subtask test. Final local run 139 passed in 18 suites and scoped TypeScript passed. No deployment or database writes.
- Next handle a conflict by reloading only authorized board data, keep inline goal task creation in context, and verify both in a combined isolated Preview with synthetic data.

## 16 December 2026 · Pendenzen visibility and due days

- 83dd117b9 applies the standard meeting read guard to the Pendenzen refresh before related reads. Reuses its meeting fields, skips task context for meeting-only readers and overlaps authorized reads. Local mocked denial (403/404), scoped access and guard tests passed. Recommend including this change at the next reviewed release.
- 9627da8ef treats date-only actions as current through the club day, preserves timed task deadlines and uses club time for task dates. 88 tests in 18 suites and scoped types passed. Includes Zurich summer midnight and a different club zone.
- Combined [Frankfurt Preview](https://sportclubevo-webapp-stage-1jnlxku3e-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) f8565e0df448bc49db4e1cf49e2f78bb38b09688. Chromium at 390 / 1440 / 3440 / 320 px showed 103 open items, one overdue yesterday, today still current and completed excluded. One refresh per expansion, opens 354 / 390 / 408 / 367 ms. LCP 5644 / 552 / 1676 / 1660 ms. No initial shifts or shifts while typing. Scripted replacement moved a matching task up after filtering, max shift 0.056. Cold mobile remains below target.
- f8565e0df [Finance mobile](https://sportclubevo-webapp-stage-1jnlxku3e-mds-projects-462da62c.vercel.app/dashboard/finance/invoices?register=suppliers) passed at 320 and 390 px including 800 customers and date controls. Add icon now white. 320 px date remains readable over two lines. Both temporary fixture and permission cleanups confirmed. No shared changes. Next investigate goal board load and insertion behavior.

## 16 December 2026 · Finance through today and person creation checks

- 4d210f271 and 56455731b · [Debitoren](https://sportclubevo-webapp-stage-36snhmx2i-mds-projects-462da62c.vercel.app/dashboard/finance/invoices?register=customers) and [Kreditoren](https://sportclubevo-webapp-stage-36snhmx2i-mds-projects-462da62c.vercel.app/dashboard/finance/invoices?register=suppliers). The synthetic club starts in August. Registers now end on the club day (16 December) with the current month as the latest preset. Future invoices remain reachable through explicit ranges and All. The warning can reveal other open documents directly. Compact contact search and visible active preset. 31 local tests and scoped types passed, including same-month future records and season rollover.
- Isolated Chromium Preview 56455731b at 390 / 1440 / 3440 / 320 px. Club date, archive toggling, 30 to 80 pagination, searching 800 customers, contact detail, approval filter and revealing prior pending bills passed without overflow or financial writes. Search 27 / 67 / 76 / 24 ms. Single customer LCP 5672 / 2472 / 884 / 432 ms, supplier 2428 / 648 / 620 / 312 ms. Max observed shift under 0.007. First phone load remains slow. 320 px date wraps and add icon is faint. Temporary data and role cleanup confirmed.
- 2ff01d365 · local only. Person creation now shares the tenant-scoped paged lookup so 25 namesakes cannot crowd out an email match. Added exact common grouped Swiss phone formats before normalized comparison. 195 local registration tests passed with scoped types. No live records, shared services or production changed.

## 16 December 2026 · Meeting list stability and Finance registers

Isolated [Frankfurt Preview](https://sportclubevo-webapp-stage-63gidvgpt-mds-projects-462da62c.vercel.app) at ddbf1b6b4818107f06bdf14bd449a6b045cec18c. Chromium widths 390 / 1440 / 3440 / 320. Temporary synthetic records and permissions removed and checked. Production unchanged.

- 24eba1222 holds the partial action list until linked tasks arrive. 74 tests and scoped types passed. 103 open entries on first render and after expansion. No shifts recorded on loading, typing, clearing or pasting (previous phone shift 0.194). Open in 376–402 ms. Initial LCP 3144 / 1736 / 1876 / 584 ms. First phone load still above target.
- ddbf1b6b4 loads registers without invoice branding, overlaps reads and avoids repeated account calculations. Supplier approval filters respect the selected invoice dates. 23 tests and scoped types passed. 800 customers, expansion 30 to 80, search for customer 799 in 35–138 ms, detail and one vs two pending suppliers across periods passed at all widths. No horizontal overflow or Finance writes. Customer LCP 732 / 896 / 2692 / 500 ms, supplier 436 / 332 / 636 / 292 ms. Single samples, no sustained performance claim.
- Follow up on the mobile customer screenshot showing Aug 2026 to July 2027 for Saison 2026/27 in December. Check the shared range calculation against fiscal and season boundaries and the visibility of all-months controls.

## 16 December 2026 · First-load meeting totals, deadlines and registration editing

[Frankfurt meetings](https://sportclubevo-webapp-stage-l4lzukjwi-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) and [registration workspace](https://sportclubevo-webapp-stage-l4lzukjwi-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) at d0243125d. 73 focused tests and scoped types passed. Measured at 390 / 1440 / 3440 / 320 px. Both temporary roles and fixture sets removed.

- Meeting tabs showed 103 open items before opening the panel, including 101 authorized tasks. One snapshot refresh. Minutes contained every task and the same PA reference. The 30 December 23:30 UTC deadline printed as 31.12.2030 in Zurich. Search stayed within 0 px of its original position across results and empty states, previously moving 246 px on desktop. Meeting LCP 3280 / 676 / 672 / 568 ms. Initial shift zero. Interaction shifts still reached 0.194 on mobile and 0.156 on desktop. Next inspect whether the first two action rows move while the other tasks load and test real typing separately from scripted fills.
- Editor assignment, removal, reassignment, contact and archive passed on all four widths. All 20 updates returned 200 and persisted, with 20 audit events, notes preserved and status timestamps verified. Warm registration detail LCP 804 / 1656 / 804 / 636 ms. No outbound messages.

## 16 December 2026 · Meeting task completeness and registration permissions

[Meetings](https://sportclubevo-webapp-stage-ceeekzmu0-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) and [registrations](https://sportclubevo-webapp-stage-ceeekzmu0-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) in isolated Frankfurt Preview at c5f706fa6. Synthetic records and temporary roles removed after each run. Widths 390 / 1440 / 3440 / 320 px.

- All four meeting checks showed 103 open items. The oldest of 101 tasks was searchable by title and printed reference, and all 101 appeared in minutes. One snapshot read per viewport. No horizontal overflow. Meeting LCP 5676 / 632 / 728 / 1508 ms. Print LCP 512 / 1680 / 544 / 432 ms. Initial shift zero, but interaction shifts reached 0.179 on desktop. Investigate scroll anchoring during searches with many results.
- Eight inbox and archive checks passed. Readers saw one contact link and no unavailable linking, status or creation buttons. The 1,000-row inbox LCP was 1092 / 700 / 2084 / 688 ms after meetings had warmed Preview. 194 local registration tests and scoped types passed. Recheck editor actions after the change.
- Local 3f9cc2e3e preserves the original deadline instant when printing. Parsing a formatted Swiss date could swap the month and day or produce an invalid date. 45 focused meeting tests and scoped types passed including a Zurich midnight boundary. Next Preview should include dated tasks.

## 16 December 2026 · Complete meeting task lists (local)

Follow all authorized pages of 50 for meeting follow-ups, decision tasks and minutes. Permission checks stay on every page. A broken cursor or failed read no longer silently produces incomplete minutes. Print resolves the task context once and queries at most four decisions concurrently. 42 tests and scoped TypeScript passed including 101 synthetic tasks, permission loss and a repeated cursor. Still verify over 50 tasks in isolated Preview.

## 16 December 2026 · Compact registration data and drawer

[Isolated Preview](https://sportclubevo-webapp-stage-gnyjl6tt5-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) at b9590d367. Decoded inbox response fell from 990,472 to 376,126 bytes (62% smaller) for 1,000 synthetic rows. Shared fields transfer once without another detail fetch. 189 tests, scoped TypeScript, production build in Preview and eight read-only checks passed. Phone header fits the sample email on one line, with notes visible and one full-detail link. Fixture cleanup confirmed.

390 / 1440 / 3440 / 320 px inbox LCP 3192 / 2024 / 1468 / 804 ms. Search 32–196 ms across both screens. First mobile response started at 165 ms versus 2838 ms previously, so these runs do not isolate cold-start improvement. Keep the performance target open. Next review duplicated contact actions and the disabled workflow prompt for readers.

## 16 December 2026 · Registration detail and archive recheck

[Frankfurt Preview](https://sportclubevo-webapp-stage-786yr92xu-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) at 502d0c2e5. All 12 inbox, waiting and archive checks passed at 390 / 1440 / 3440 / 320 px after narrowing an ambiguous test locator to the archive counter. Accepted reduced 50 records to one and toggled back. Waiting detail opened with Close visible and returned focus to the applicant. Notes appeared above the workflow. Search took 34–130 ms. No document or tab overflow. Both fixture runs confirmed cleanup.

Inbox LCP was 6084 / 996 / 1900 / 808 ms. The first 390 px run started receiving data at 2838 ms and finished at 5169 ms. The 1,000-row inbox still delivered 990,472 decoded bytes. First load remains below the performance target. At 320 px an email wrapped by one letter in the drawer. Next review the detail header and data sent for large inboxes.

## 16 December 2026 · Registration archive and identity lookup

Archive reads now select archived statuses in the tenant query and skip unused directory reads. Batch duplicate checks index name, email and phone candidates and continue beyond the first 500 matching club members. The existing five best matches per registration remain visible. 187 focused tests and scoped TypeScript passed. Local CPU comparison with mocked database reads, 1,000 synthetic requests and 499 people returned identical matches in 5–11 ms versus 169–186 ms over four warm runs. Database and browser timings are separate.

## 16 December 2026 · Registration lists in isolated Preview

[Frankfurt Preview](https://sportclubevo-webapp-stage-67gxa3nyz-mds-projects-462da62c.vercel.app/tenant/qa-club/cockpit/registrations) at 2a696d68b. 1,000 new registrations, 50 waiting-list entries and 50 archived records. The 12 Chromium checks covered 390 / 1440 / 3440 / 320 px with no document or tab overflow. Row 31 received focus after expansion. Search found distant records in 28–153 ms, Enter opened each detail, close and return worked. Verified type and coordinator filtering, combined ended status, individual rejection and urgent priority. Synthetic fixtures and temporary reader role removed.

Observed LCP ms in width order above. Inbox 6260 / 1032 / 1192 / 856, waiting list 1004 / 2312 / 456 / 624, archive 2176 / 896 / 612 / 480. Shift below 0.006. First inbox response started at 2848 ms, ended at 5319 ms and decoded to 990,472 bytes. Other inbox loads ended in 439–596 ms. Full-page cold performance remains open.

Follow-up local fixes address a misleading completion date on new registrations, low contrast type badges, a waiting-list panel opening halfway down the page and inactive archive counters. Archive shows last modification explicitly. An initial route import exceeded 5 seconds and overlapped the following test. Static page imports preserve all permission checks. 183 tests passed and scoped TypeScript passed. Next improve batch person matching and verify these refinements together.

## 16 December 2026 · Responsive registration lists

Local Chromium with synthetic markup and app styles, 320 / 390 / 1440 / 3440 px. The eight-column waiting list needed 883 px on phones. It now fits the available 273 / 343 px, with status, duration, responsibility and next step visible. At 320 px the inbox long-name row shrank from 259 to 107 px. Wide views keep the table. Shared native filters remove the mouse-only option handlers. Coordinator filter accepts clicks and keyboard activation.

Three route checks initially failed because the test doubles lacked current navigation hooks and still expected direct user reads. The tests now use the actual membership query with a mocked tenant lookup and verify both reader and editor paths. 181 tests passed, plus six route checks repeated with explicit DOM matcher types and scoped TypeScript. Next check interactive filters and long lists in isolated Preview. Offscreen records are still present in the client payload.

## 16 December 2026 · Large registration lists

Inbox, archive and waiting list render 30 matches at a time. Search, counts and filters still see every loaded record. Applicant names now open the drawer by keyboard. The previously inactive combined waiting-list metric includes rejected and withdrawn entries. Waiting-list identity dates use the tenant time zone. 175 tests passed, then 7 focused tests and scoped TypeScript after removing one redundant condition.

Local React static markup comparison with 1,000 synthetic entries against 0237cd72f, median of three runs after warmup. Inbox 97 → 5 ms and 1,485,347 → 60,323 bytes. Waiting list 86 → 3 ms and 1,820,710 → 71,863 bytes. This measures markup only. The full dataset still reaches the browser and the server startup target remains open. Next check responsive tables and filter controls at 320 / 390 / 1440 / 3440 px before Preview.

## 16 December 2026 · Finance navigation verified

[Frankfurt Preview](https://sportclubevo-webapp-stage-l9njni5vk-mds-projects-462da62c.vercel.app/dashboard/finance/banking) at 0237cd72f. Banking selected at 390 / 1440 / 3440 / 320 px with zero tab strip overflow. Both phones opened Mehr and restored focus via Escape. Neither larger screen needed the overflow menu. One unmatched line reported separately from 799 hidden matches. File rejection, expansion, month change, filter reset and discard passed. Intercepted responses only with no bank or posting calls. Temporary role cleanup confirmed. First 40 rows after file choice 82 / 74 / 65 / 39 ms. LCP 5984 / 520 / 2476 / 520 ms, CLS below 0.001. First phone load still slow. Invoice selection remains an offline check.

### Finance · mobile navigation and review scope · 16 Dec 2026
- Keep the selected Finance destination visible on narrow screens. Remaining authorized destinations move into Mehr and return when space allows. The exceptions view now identifies unmatched entries and counts hidden matches separately.
- Invoice review shows the displayed and matching counts, distinguishes bulk selection across pages, accepts spaced reference searches and clears pending confirmation when filters change. Indexed avatar and selection lookups replace repeated list scans.
- Local checks passed across 7 suites (26 tests) and scoped TypeScript. Synthetic 800-invoice case selected 796 eligible rows, opened confirmation, then changed search without invoking a command. No real payments or communication. Browser checks follow separately.

## 2026-12-16 · Banking browser review

[Isolated Frankfurt Banking](https://sportclubevo-webapp-stage-nrrtcvumq-mds-projects-462da62c.vercel.app/dashboard/finance/banking) at 0b3d150a0. Chromium 390 / 1440 / 3440 / 320 px loaded the authorized page with no additional Finance POSTs and no document overflow. Observed LCP 4060 / 752 / 740 / 2272 ms. Initial shift below 0.001 at each width. First phone load still above target. The initial harness failed to forward protected Preview access for page reads. Restored the existing authenticated browser route and all four checks passed.

Rejected a PDF locally. With an intercepted synthetic 800-line response, first 40 rows appeared in 54 / 58 / 61 / 58 ms. Checked expansion, original position 71 under exceptions, November filter reset, hidden booking during filtering, restored summary and discard. No real XML sent, no bank operations, no booking. Temporary isolated role removed. Next improve narrow Finance tab visibility and exception-mode totals, then check invoice list interactions.

## 2026-12-16 · Banking first load and statement preview

0b3d150a070030bb7446df98106f4999b3d05440 loads pilot and connection status in parallel after page authorization. Empty connections skip the statement query. Errors can be retried independently. Statement review starts with 40 rows, preserves positions, resets the exception filter when dates change and rejects a missing review token. Local 17 tests and scoped TypeScript passed including a synthetic 800-line review, masked account display, role denial and pilot tenant mismatch.

[Isolated Frankfurt build](https://sportclubevo-webapp-stage-nrrtcvumq-mds-projects-462da62c.vercel.app/dashboard/finance/banking) queued for viewport checks with intercepted statement responses. Production, shared STAGE, bank connections and payments unchanged. Next verify zero client status submissions, responsive layout, exception-only mode and clearing a statement preview.

## 2026-12-16 · Phase layout, assignment and board verification

[Frankfurt Preview](https://sportclubevo-webapp-stage-oqqxdkhyx-mds-projects-462da62c.vercel.app/vereinsleitung/vorhaben-und-umsetzung?ansicht=umsetzungsphasen) · c49200005f55fd82e9969ba54f04389e9f11892a. Local 61 tests across nine suites and scoped TypeScript passed. Phase controls wrap below the heading in narrow cards. Task lists open on demand, showing waiting and cancelled tasks. Cancelled tasks remain historical at closure. Date edits now validate partial ranges before activation.

Isolated Chromium at 390 / 1440 / 3440 / 320 px showed no detected horizontal overflow, no heading overlap and zero initial layout shift in this sample. No board requests before expansion, one after. LCP 6256 / 1388 / 576 / 700 ms in order. Cold entry remains below target. Verified high priority, removing and reassigning the synthetic user, keyboard phase ordering and board moves against the database. One 390 px drag initially missed. A focused repeat with the handle in view passed at 390 and 320, as did the status selector in both directions. Physical touch dragging remains unverified. Synthetic records and role removed. Next review Finance usability. No STAGE or production change.

## 2026-12-16 · Phase close verified in isolation

[Frankfurt planning Preview](https://sportclubevo-webapp-stage-gjxsfu16q-mds-projects-462da62c.vercel.app/vereinsleitung/vorhaben-und-umsetzung?ansicht=umsetzungsphasen) · 821aeb05e96d4da1087dc2b1ad893cfbf38c7039. At 390 / 1440 / 3440 / 320 px, selected a common target and one exception. Four successful POSTs took 364 / 245 / 517 / 305 ms from click in Chromium. Confirmed the saved phase, both transfers, completed task placement and report totals in synthetic QA. Fixtures and temporary access removed. The initial harness collapsed an already expanded phase and was corrected before the successful run.

LCP on rerun 2612 / 448 / 540 / 1468 ms, first mobile visit 5964 ms. Desktop shift 0.108 and a narrow mobile phase title colliding with actions need work. Next stack phase actions to respect the actual card width, shorten the mixed target placeholder and verify priority, assignment, ordering and board movement. No performance sign-off.

## 2026-12-16 · Umsetzungsplanung phase completion

Local panel bc56f55a6 fetches eligible phases only when transferring tasks. Choose a common destination, override individual tasks, see the assigned count and retry loading if needed. Only a valid close report confirms completion. The service now reads and writes the snapshot in one serializable transaction, checks source counts and groups transfers per destination. A concurrent write conflict requests a reload.

45 focused tests and scoped TypeScript passed. In a mocked 100-task move to a single new destination the service used one destination lookup, one source removal and one batch insert. This measures database calls in tests, not elapsed time or multi-user capacity. Next check real synthetic assignments, ordering, transfers and close in isolated Preview.

## 2026-12-16 · Pendenzen refresh and sprint board recovery

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-g2ojh7axi-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) at 1b94ccca8. At 390 / 1440 / 3440 / 320 px reference and owner search, empty results, closed items and all items passed without overflow. One panel read per run including typing. Sum of observed shifts during interaction fell from 0.358 / 0.0173 / 0.0037 / 0.161 to 0.0232 / 0.0051 / 0.0013 / 0.0229. LCP 5496 / 1648 / 1168 / 1756 ms in run order. First visit still exceeds target. Test fixtures removed. 26 focused checks and scoped type check passed.

Local Umsetzungsplanung board now restores the prior column on disconnect or missing confirmation, refreshes once on success and suppresses overdue labels on finished cards. 11 focused tests and scoped type check passed. Next verify the workflow in isolated Preview with assignment, priority, sorting and phase closure.

## 2026-12-16 · Isolated meeting search and registration check

[Frankfurt Preview](https://sportclubevo-webapp-stage-o4olh2u6a-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) at 11b6b4da6. At 390 / 1440 / 3440 / 320 px the printed reference, owner, no-result, closed and all filters passed. Confirmed a synthetic same-club person matched on registration detail. No horizontal overflow. Removed isolated fixtures and access. This run did not test cross-tenant data in Preview.

First meeting session LCP 7748 ms on 390 px. Layout shift over the interaction sequence was 0.358 on 390 px and 0.161 on 320 px. Investigate before sign-off. The refreshing indicator remained visible during search. Local follow-up decouples parent snapshot callback identity from fetching, and uses the existing parent refresh token after edits instead of also issuing a second load. Five focused tests passed including a rerender regression. Next run focused types, verify one initial fetch and no repeated requests while filtering, check mobile shifts and tune the controls before another combined isolated Preview. No production changes.

## 2026-12-16 · Meeting follow-up search and trial email fallback

Pendenzen supports searching loaded, authorized rows by title, responsible person or the PM/PA reference from the minutes, with or without separators. The open/all selection still applies. No extra fetch per keystroke. Existing task limit of 50 still applies. Nine focused tests and scoped TypeScript passed. Next verify synthetic search and filter interactions on phone, desktop and ultrawide in the same isolated Preview as registration scoping commit f40f41816. No promotion.

FC Allschwil website branch codex/brand-trial-notification at aee84e7 fixed 17 px overflow at 320 px when embedded styles are stripped. Fourteen tests passed. Sixteen offline Chromium scenarios passed with synthetic data and local logos across 320, 390, 1440 and 3440 px, including long strings and blocked images. No real emails or mailbox tests. Website and SCE are separate checkouts.

## 2026-12-16 · Registration identity matching

The legacy identity lookup predated tenant-scoped persons. Both individual and batch candidate queries now require the resolved club ID before matching names, phones or email addresses, including the create-person warning. Missing scope fails closed. 186 local tests passed across 29 files and the focused type check passed. No customer data inspected. This is a local fix pending isolated Preview and release. Review before promoting registration changes.

For the preceding Preview, targeted Vercel invocation records show 469–709 ms of cold startup and function TTFB 1072–1200 ms, versus browser first byte 2844–2856 ms. These measurements may overlap. Do not attribute the entire gap to the database or Preview protection.

## 2026-12-16 · Registration editor, permissions and startup

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-hfb32sb7p-mds-projects-462da62c.vercel.app/dashboard/registrations) at 7c356a62fdb77091a6af0eed914002aa7fea2ed0. Narrowed the editor picker to eligible team and season labels. Isolated QA can now use the smaller reader for the selected registration projections. Full client for writes. No production changes.

181 focused tests and TypeScript passed. Synthetic QA on 320, 390, 1440 and 3440 px. On every width, verified assignment, removal, reassignment, contacted and archive via UI with saved data checks, reloads and five audit entries. Read-only PATCH returned 403 on every width. Temporary roles and registrations removed, audit history retained. No email sent. The two-line remark remained visible on opening all 12 views. Waiting list triggered React 418 at all widths shortly after Swiss midnight. Verify the follow-up tenant time zone fix on a new Preview.

| CSS px | Fresh LCP p75 ms | Reload p75 ms | Confirmed cold LCP ms | Cold function ms |
| --- | ---: | ---: | ---: | ---: |
| 320 | 840 | 528 | 6116 | 1224 |
| 390 | 1812 | 496 | 6156 | 1309 |
| 1440 | 1032 | 492 | 5876 | 1287 |
| 3440 | 848 | 428 | 5836 | 1239 |

Five sessions and five reloads per width. First four sessions ran concurrently. All four were cold per Vercel request IDs. Detail CLS below 0.001. Cold functions previously took 1740–1849 ms on mobile. Cold first byte around 2820 ms and response end around 4700 ms still miss the target. Separate Preview protection and platform startup from application time. Do not count warm p75 alone as 9/10.

Midnight follow-up [isolated Preview](https://sportclubevo-webapp-stage-1jvmgf95m-mds-projects-462da62c.vercel.app/dashboard/registrations) at 025867d54bf65ee1d8cc148f8fa53e3c3e8b8a2f. Tenant timezone applied to list, drawer, timeline and workflow. TypeScript passed. 184 local tests passed including an additional team-picker regression test. Browser rerun passed on all four widths with a fixed timestamp at 00:05 Swiss time. No React 418 or other page errors. All 12 view checks, 20 editor writes with audit counts and four read-only denials passed again. Fixtures and temporary access removed.

Replacement Preview measurements in width order 320 / 390 / 1440 / 3440, five fresh contexts and five reloads each. Fresh LCP p75 676 / 1880 / 888 / 744 ms. Reload p75 400 / 464 / 404 / 396 ms. Confirmed cold functions 1097 / 1180 / 1238 / 1239 ms, browser cold LCP 6308 / 5876 / 6148 / 5864 ms. All four cold first bytes took 2844–2856 ms. Performance remains open. Next isolate first-request overhead from Preview protection, response delivery and browser work before further deployments. Continue with synthetic registration email review and meeting workflows. Do not promote.

## 2026-12-16 · Registration detail and first load

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-4p9vk0t7n-mds-projects-462da62c.vercel.app/dashboard/registrations) at d55aff8f8b117bf405dcb2d91056888de575839a. Production unchanged. The mobile header keeps one visible title, compact metadata and a back control. No unused assignment list, editor-only waiting-list options, earlier inbox status filtering and streamed related tasks. Archive scope unchanged.

Focused TypeScript passed. 153 tests passed in 21 files. Chromium with synthetic view access passed 12 checks across detail, inbox and waiting list at 320, 390, 1440 and 3440 px. The complete two-line remark now fits before scrolling at both phone sizes. Search, detail expansion, history, close, duplicate text and overflow checked. Both runs confirmed cleanup. Editor writes and email delivery were outside these checks.

Detail LCP in milliseconds, five fresh browser contexts and five reloads per width. Nearest-rank p75, no device throttling. Fresh browser does not imply cold server.

| CSS px | Fresh p75 | Reload p75 | Slowest fresh |
| --- | ---: | ---: | ---: |
| 320 | 920 | 488 | 2268 |
| 390 | 2588 | 1960 | 7312 |
| 1440 | 812 | 480 | 2244 |
| 3440 | 632 | 460 | 2296 |

Performance target still open. Both cold detail invocations were on 390 px (1849 and 1740 ms, CPU 1867 and 1800 ms). Browser response start/end for the first were 2893/6146 ms. Function time alone does not explain the delay. Prewarmed detail invocations took 1554–1786 ms. Profile route initialization and streamed delivery separately before tuning queries further. Repeat with cold instances per width. Then verify editor assignments and status transitions, registration email clients, meeting startup and Finance bank onboarding.

## 15 December 2026 · Trial remarks verified in isolated Preview

[Registration inbox](https://sportclubevo-webapp-stage-fqpgr7klb-mds-projects-462da62c.vercel.app/dashboard/registrations) · [Waiting list](https://sportclubevo-webapp-stage-fqpgr7klb-mds-projects-462da62c.vercel.app/dashboard/registrations/warteliste) · bbe5597c3f896c0602840e03311b07acc7d335a8. No production deployment or customer data access.

The first Preview rendered the text in a clipped drawer. The second placed it first but lost theme inheritance and two waiting-list clicks timed out. Final version mounts the drawer in the themed shell, keeps workflow controls scrollable, and stacks progress steps in narrow panels. Trial remarks precede workflow actions. The website source badge now reads Website.

Scoped types and 152 registration tests passed. Chromium on Frankfurt Preview at 320, 390, 1440 and 3440 CSS px, synthetic saved record with two-line website message and separate internal note. Added only registrations.view to the synthetic user's existing permissions. All 12 page checks passed including top, middle and bottom visibility after scrolling, no horizontal overflow or duplicate text. Overview and waiting list showed the remark on opening. Full detail required scrolling on both phones. Exercised search, full-data expansion, history and overview switching, and close. Confirmed fixture and temporary access cleanup. No email sent or public form submitted. Website field mapping tested separately.

One first mobile overview LCP was 6208 ms, CLS 0.056. This is not a performance sign-off. Follow up with repeated loading measurements and mobile detail header compaction. Real mailbox rendering and production rollout remain open.

## 15 December 2026 · Trial registration remarks

FC Allschwil sends notes as message on TRIAL_TRAINING. SCE stores the type as PROBETRAINING. Display the submitted message and distinct legacy remarks directly in the overview, detail page and waiting list, separate from staff notes. Exclude empty placeholders and duplicate text. No new queries, backfill or access changes. Existing records require stored remarks. Email-only submissions have no SCE record.

Scoped types passed. 151 registration tests passed, including both drawers with a synthetic remark and explicit empty dashboard audiences in the waiting-list mock. The separate website branch codex/brand-trial-notification passed 19 checks including the submission contract. No customer records accessed. See the subsequent Preview results above. Live mailbox verification pending.

## 15 December 2026 · Isolated PostgreSQL driver startup

[Frankfurt Preview](https://sportclubevo-webapp-stage-544alkp9f-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · 446c6035bd389e7bc5f32553e4c4cffa932468d8. Compare with bb7d9dfa3 below. No customer deployment or database changes.

The local selective Next build timed out in PostCSS. Its partial server artefact spent 278 ms of 403 ms requiring the Next page runtime (inclusive), without rendering or querying. This is diagnostic only. Profiling the database dependencies separately identified many small module loads. Bundle pg and PrismaPg together so the adapter recognises the external pool. The disposable Preview build runs `node scripts/qa/bundle-preview-driver.mjs` before the usual reader generation and sets `SCE_BUNDLE_PG=1` in addition to the matching isolated trial flags. Default builds retain the installed drivers. The generator checks pool identity and zero open connections. Run `node scripts/qa/benchmark-preview-driver.mjs` after generating to compare ten fresh processes per variant in alternating order. Local Node 26 median wall time 65.5 → 39 ms, process CPU 63 → 23 ms (coarse Windows timer). These samples cover driver import and pool construction only. Scoped types and 261 tests across 72 files passed with archived copies excluded.

Automated Chromium widths with intercepted same-origin QA headers. Two fresh contexts, ten repeat loads, five returns per width, ms. Nearest-rank p75. No shift in these two runs. Session probes 10/10 HTTP 200.

| Width | Fresh LCP | Repeat LCP median / p75 / worst | Return p75 / worst |
| --- | --- | --- | --- |
| 390 | 5892 / 1060 | 826 / 920 / 1204 | 350 / 417 |
| 1440 | 728 / 1020 | 616 / 680 / 1880 | 445 / 470 |
| 3440 | 840 / 964 | 740 / 768 / 1344 | 377 / 469 |

First mobile pool start 32 vs 238 ms from registration, adapter import 220 vs 310, authentication 219 vs 252, data ready 602 vs 664. First byte 2862 vs 173, response end 4845 vs 2234. Avoid attributing this gap to any one system. The invitation variant hit a desktop DOMContentLoaded timeout at 60 seconds after the server returned HTTP 200. Cleanup expired, reran successfully and confirmed temporary meeting and role removal. A second run timed out during mobile screenshot capture after fonts loaded, with cleanup confirmed. Increased only the screenshot timeout for another run.

The next setup lost its database connection on the first transaction. Confirmed all three earlier runs had no residual test roles or meetings. Final invited-person test passed with no sends and cleanup confirmed. Mobile / desktop / ultrawide fresh LCP 2800 / 1872 / 1244, repeat p75 780 / 884 / 744, single returns 1032 / 981 / 462 ms.

Vercel records for the 54 requests in the three completed runs showed two cold mobile starts (452 and 405 ms, CPU 1241 and 1257 vs 1355 previously), 51 hot (p75 CPU 126 vs 122), one prewarmed (CPU 1460). No confirmed cold desktop or ultrawide sample. Keep 9/10 open. Local savings did not consistently reduce full page latency. Next compare browser network and Vercel request timings from a stable independent runner before further changes. Keep the driver opt-in.

## 15 December 2026 · Meeting CPU and connection startup

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-9firshrve-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · bb7d9dfa39f969ecad4e9db99c0304c06abdfb3a. No production change. Split the bounded pool from Prisma. Use one speculative checkout instead of two on isolated capacity trials. Starting both imports together (89b0a3920) left just 3 ms between pool start and adapter import. First mobile LCP 5940 ms, including 2857 ms to first byte. Replacement begins the handshake before importing Prisma without waiting on network I/O. No user lookup at registration. 95 focused tests and scoped types passed.

Same synthetic Chromium procedure as eee765dfd, mobile first then reversed. Two fresh contexts, ten repeat loads and five list returns per width. Times in ms. Browser interception affects caching. Desktop and ultrawide fresh contexts did not test cold functions.

| Width | Fresh LCP | Repeat LCP median / p75 / worst | Return p75 / worst |
| --- | --- | --- | --- |
| 390 | 3136 / 976 | 754 / 976 / 2084 | 427 / 428 |
| 1440 | 872 / 1324 | 580 / 664 / 1856 | 454 / 483 |
| 3440 | 808 / 1016 | 726 / 776 / 1072 | 416 / 467 |

Against eee765dfd the first connection began 238 vs 283 ms after registration and 215 vs 160 ms before auth. Auth 252 vs 259 ms. Data ready 664 vs 558 ms after auth started. First byte 173 ms, response end 2234 ms, LCP 3136 vs 3180 ms. Repeat p75 changed by +40 / +8 / −112 ms. No reliable cold improvement.

Matched all 54 document requests to Vercel records across three runs. One cold invocation (startup 457, duration 1349, CPU 1355 vs baseline 437 / 1217 / 1206). Three prewarmed (duration 1212–1227, CPU 1230–1249). Fifty hot (p75 duration 120, CPU 122 vs baseline 121 / 108). Earlier handshake did not reduce measured CPU. Separate invited-person run repeat LCP p75 828 / 1256 / 840. No sends. Participant navigation, assignment cancellation, agenda, guided mode and overflow checks passed. Zero observed shift, 13 successful session probes, synthetic fixtures removed.

9/10 pending. Keep early startup isolated. Next capture a CPU profile of the compiled meeting route in a fresh process to locate costly imports before another deployment. Repeat independent cold samples across all widths and test a constrained phone.

## 15 December 2026 · Vercel function initialization

[Isolated Preview](https://sportclubevo-webapp-stage-ba0227b5n-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · eee765dfd5ee362d3d586354992ddad35abc8694. No production, project settings, shared database or access changes. Inspected project and deployment via the signed-in Vercel CLI. Node 24, Fluid Compute enabled, project default iad1, isolated Preview pinned to fra1. Vercel documents [runtime-only VERCEL_REGION](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_region) and [production-only bytecode caching](https://vercel.com/docs/fluid-compute#bytecode-caching). Do not extrapolate Preview latency to customers.

The previous AWS-only startup condition left pool start at auth. Allow the Vercel runtime signal, exclude builds and require explicit isolated Preview flags and matching fingerprints before importing the adapter. No additional pool, user read, timer or readiness wait. On first mobile visit, pool start moved 160 ms ahead of auth. Adapter import 282 ms, connection 400 ms overlapping auth (259 ms versus 469 previously). Auth start through data ready 558 ms versus 812. Browser LCP 3180 ms versus 5784 on f81f5e6b7. Vercel's own cold startup measurement barely changed (437 vs 440 ms). One cold observation per revision cannot establish a reliable improvement in cold latency.

Matched 54 document IDs with CLI logs function-invocations filtered to deployment and meeting detail route. One cold (function duration 1217 ms), five prewarmed (1153–1309 ms), 48 hot (70–219 ms, p75 121 ms). Prewarmed instances can still pay for application initialization. Do not sum platform, application and browser times.

Intercepted Chromium on synthetic records, mobile first then reversed. Two fresh contexts, ten repeat loads and five list returns per width. Nearest-rank p75, ms.

| Width | Fresh LCP | Repeat LCP median / p75 / worst | Return p75 / worst |
| --- | ---: | ---: | ---: |
| 390 | 3180 / 932 | 788 / 936 / 2088 | 403 / 469 |
| 1440 | 856 / 1356 | 636 / 656 / 1720 | 477 / 1151 |
| 3440 | 980 / 1164 | 844 / 888 / 2000 | 406 / 507 |

Additional invited-person run (18 loads) showed the invitation action on all widths, no sends. Participant navigation, agenda, task assignment cancellation, guided mode and overflow checks passed. Zero measured shift, all 14 observed session checks returned 200, fixtures removed. Build, scoped types and 93 tests passed. Keep 9/10 pending. The only true cold sample exceeded the 2500 ms goal. No true desktop or ultrawide cold sample. Next profile CPU during module evaluation on independent instances and repeat on a constrained physical phone before a release decision.

## 15 December 2026 · Meeting module loading and browser rendering

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-hwzyjrbvq-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · f81f5e6b7e7f378c9dc242efd1687e91210c8928. Narrowed shared page, pattern and navigation imports, split the agenda start button from the legacy panel, and deferred invitations, decision approvals and decision task controls. No production changes. Build and scoped types passed. The attendance test initially checked synchronously for the deferred button. After awaiting it, all 88 focused tests passed locally.

Two Chromium runs in opposite order with synthetic attendance already recorded. Intercepted requests, no hardware or cellular throttling. Two fresh contexts and ten repeats per viewport plus five list returns, nearest-rank p75 in ms.

| Width | Fresh LCP | Repeat median / p75 / worst | List to participants p75 / worst |
| --- | ---: | ---: | ---: |
| 390 | 5784 / 1044 | 828 / 1460 / 4360 | 967 / 986 |
| 1440 | 884 / 1240 | 708 / 836 / 1400 | 954 / 1459 |
| 3440 | 1092 / 1284 | 800 / 916 / 996 | 456 / 497 |

All 36 document IDs matched Preview logs. First mobile response started at 2861 ms and ended at 4866 ms, with 812 ms from auth start to data ready, including an overlapping 442 ms pool connection. Deployment-first LCP rose from 3632 to 5784 ms. One first visit per deployment cannot establish causality.

Follow-up with one invited participant on both 310d3d3c and f81f5e6b, mobile first, five repeats each. First mobile LCP 2640 → 2692 ms. Mobile repeat p75 1668 → 1576, desktop 808 → 880, ultrawide 912 → 780. Initial encoded scripts 554101 → 379421 bytes, mobile static transfer 743323 → 567143 bytes. No demonstrated server startup improvement. Participant controls appeared for eligible meetings only, no sends. Guided mode, assignment cancellation, agenda and overflow checks passed, no observed shifts or session throttling. Fixtures removed.

Keep 9/10 unverified. Before release investigate the variable pre-response time with provider initialization metrics, plus browser traces on a real phone with normal caching. Do not infer a cold-start win from smaller transfers.

## 15 December 2026 · Separate runtime, database and render delay

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-6i90jizb4-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · 310d3d3c386ec896cce7a94faf4cf43ba8eecaab. No live changes. The initial 35268254a trial loaded both clients because protocol submission history required MeetingLifecycleEvent. The replacement adds that model to the generated Preview reader (38 of 323) and keeps writes on the canonical client. Build, scoped types and 53 focused tests passed. No migration.

Matched all 36 document request IDs from intercepted Chromium runs to Frankfurt function logs. Four first-pool documents (three mobile, one desktop) showed compact initialization only. Client creation 61–63 ms, engine 126–161 ms, connection 398–454 ms (previous 817–878), auth 430–473 ms, auth start through data ready 712–747 ms. These periods overlap. Pool still starts at auth. No evidence of earlier warmup during instance registration.

First mobile visit in milliseconds: response started 186, completed 2528, header 2699, LCP 3632. Of the response duration from navigation start, 747 ms measured from auth through data ready, leaving 1781 ms outside that window and 1104 ms from response completion to LCP. Those residuals include network, routing, startup and rendering. Runtime logs alone cannot assign exact Vercel initialization time. Registration marks are process-relative, not request durations.

Mobile first then reverse, no cellular throttle. Two fresh contexts, ten repeats and five list returns per width. Nearest-rank p75 in ms.

| Width | Fresh LCP | Repeat median / p75 / worst | Return p75 / worst | Repeat first byte p75 |
| --- | ---: | ---: | ---: | ---: |
| 390 | 3632 / 1176 | 828 / 884 / 2268 | 423 / 432 | 86 |
| 1440 | 976 / 868 | 716 / 804 / 1832 | 461 / 943 | 85 |
| 3440 | 952 / 1048 | 624 / 660 / 848 | 440 / 470 | 66 |

No measured layout shifts. All 11 observed session checks returned 200. Participant navigation, assignee selection and cancellation, agenda, guided mode and overflow checks passed. Fixtures removed. Repeat mobile p75 increased from 772 to 884 ms despite quicker pool creation. Review on additional independent cold instances before considering rollout. Deployment-first LCP misses 2500 ms, no cold ultrawide sample. Keep 9/10 unverified. Next trace platform invocation through module loading with provider-side initialization metrics and address first paint after response. No production or shared settings changed.

## 15 December 2026 · Meeting response trace and decision reuse

[Frankfurt isolated Preview](https://sportclubevo-webapp-stage-7hcgit3g3-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · 762b524b0ecb57e4d59696650ec351d51bb91fe5. No live changes. Reused the meeting's guarded decision list for agenda-linked tasks, retaining task visibility and standalone tenant-scoped lookup. Added isolated Preview render timings without user data. Build, scoped types and 51 focused tests passed.

Chromium with intercepted requests and no cellular throttling. Mobile-first then ultrawide-first, two fresh contexts and ten repeats per width, five list returns each. Milliseconds, nearest-rank p75. First context on a new deployment only once.

| Width | Fresh LCP by run | Repeat LCP median / p75 / worst | Return to participants p75 / worst |
| --- | ---: | ---: | ---: |
| 390 | 3912 / 1328 | 750 / 772 / 2240 | 950 / 1465 |
| 1440 | 1224 / 792 | 666 / 776 / 6456 | 454 / 458 |
| 3440 | 860 / 916 | 644 / 724 / 880 | 502 / 967 |

Ultrawide first in the second run measured 724 ms repeat p75 against 2128 previously. Timing variability prevents attributing this difference to one query. All four responses exceeding 1 s to document completion marked first pool startup. Pool connection took 817–878 ms, auth 837–898 ms (overlapping), meeting data after visibility 88–129 ms. Desktop outlier waited 6007 ms for first byte. Browser and server clocks do not isolate platform queuing. Next correlate request-level platform initialization and server phases, then compare the same build across independent cold instances. Keep the 9/10 rating pending.

Both runs passed participant navigation, assignee selection and cancellation, agenda, guided mode, and overflow checks. Zero observed layout shift or session 429s. Synthetic fixtures removed. Physical-device, sustained-load and failure-path checks remain outside this sample.

## 15 December 2026 · Authenticated meeting delivery

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-d34cfb7y5-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · dcf9356adbd0cf787fd71f1138acde7fd0930171. No live changes. After visibility passes, approval, action origins and task reads now wait only for their dependencies. Tested SCE_EARLY_ENGINE=1 (isolated function startup only) with SCE_STREAM_SHELL_TRIAL=0. The combined experiment cannot establish individual effects or prove the startup hook ran remotely.

Chromium with intercepted requests, no cellular or CPU throttling. One mobile-first run with four returns per width. Then previous 327d20ddf and candidate, ultrawide first, fresh contexts plus five same-page navigations each. Largest contentful paint sampled before leaving the page. Milliseconds, nearest-rank p75.

| Width | First run LCP | Repeat p75 previous → candidate | Candidate repeat median / worst | Repeat first byte p75 |
| --- | ---: | ---: | ---: | ---: |
| 390 | 6412 | 1088 → 872 | 800 / 888 | 62 |
| 1440 | 892 | 864 → 836 | 820 / 1868 | 79 |
| 3440 | 1188 | 1708 → 2128 | 1104 / 2592 | 83 |

- Deployment first request on mobile reached first byte at 3188, response end 5448, header 5676 (previous 6039). Only one deployment-first sample. Reversed fresh contexts 2764 / 840 / 1032 in run order. Two slow ultrawide repeats reached first byte at 40 / 193 but response end at 1669 / 2113. Pool logs include 690–789 ms startup observations without queueing. Do not attribute all delay to DB or viewport. Next measure each authenticated server branch and function instance reuse before retaining early startup. Cold and repeat budgets missed, 9/10 unverified.
- Candidate list-to-participant navigation p75 over the first four returns per width 394 / 467 / 474, worst desktop 2456. Zero observed layout shift and no background 429. Initial static bytes unchanged. Navigation, assignee cancellation, agenda, guided mode and overflow checks passed. Synthetic fixtures removed.
- Preview build and scoped type check passed. 41 focused tests plus five runtime gate tests passed. The earlier three unrelated layout/menu failures were outside this run. Hardware, sustained load and full failure-path scoring pending.

## 15 December 2026 · Meeting startup and background checks

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-o4mm669tw-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · 327d20ddf9bb990bb0295f77d3a24f90e7b39d84. Shell streaming trial enabled on this Preview only. No live changes.

- Overlap actor and tenant reads and skip empty decision vote lookups. Coalesce rapid route checks, honour Retry-After and preserve confirmed impersonation controls when a check fails. Server permissions and rate limits remain unchanged.
- Matched Chromium runs against 46899d103. Six returns per width measured from meeting list click through opening participants. Overall median 507 → 464 ms. The four-return burst went from 13 background HTTP 429s to zero. All 18 observed probes across three runs returned 200.
- Header visibility measured by nonzero DOM height in fresh contexts, in milliseconds. First two runs mobile first, third reversed. These are viewport simulations with request interception, without physical device or cellular throttling.

| Width | First run | Second run | Reverse run | Median return, matched runs |
| --- | ---: | ---: | ---: | ---: |
| 390 | 6039 | 1172 | 1096 | 468 |
| 1440 | 1081 | 1155 | 1110 | 464 |
| 3440 | 1036 | 1133 | 2455 | 467 |

- First mobile navigation regressed from 5502 to 6039 ms. First byte 2905 ms, response complete 5495 ms, first contentful paint 6088 ms. Reverse run started with a slow response on ultrawide. Only one first visit to the new deployment. The 9/10 target remains open. Next compare independent cold deployments with and without shell streaming, tracing server initialization and time to complete the authenticated response.
- Build and scoped types passed. 66 tests passed including three new session checks. Three existing layout/menu assertions also failed on the baseline. All widths passed participant navigation, assignee search and cancellation, agenda and guided mode, and overflow checks. Synthetic fixtures removed.

## 15 December 2026 · Meeting rendering and repeat navigation

[Isolated Preview](https://sportclubevo-webapp-stage-cdxb7hnl0-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · 46899d1039cc2cc3944b283e73a9829b695fa704. No production or shared data changes.

- Removed the meeting route loading boundary, retaining list link feedback. The deferred Pendenzen panel owns task form rendering. Agenda actions and guided mode load on demand. The timer stops polling outside an active session and preserves the initial countdown.
- Compared a7fe61ef5 and this revision in Chromium using isolated synthetic data. Two fresh contexts per width per build, one full reload each and six returns per width from the meeting list through opening participants. Median times (ms), header measured at first nonzero DOM height, not full interactivity.

| Width | Fresh header | Reload header | Return and open participants |
| --- | --- | --- | --- |
| 390 | 4560 → 4099 | 940 → 366 | 967 → 720 |
| 1440 | 1377 → 830 | 954 → 382 | 1025 → 515 |
| 3440 | 1279 → 591 | 1341 → 745 | 980 → 486 |

- Overall median reload 953 → 435 ms, return 980 → 507 ms. First static transfers down only 3429 bytes. Request interception can affect caching. Mobile always ran first. Slowest return 2544 ms. Both extended bursts hit HTTP 429 on the background impersonation check. Keep live checks intact. Repeat-navigation goal met on medians, cold-start and tail latency remain open.
- Build and scoped types passed. 218 distinct tests passed across runs, 7 skipped. A local interruption timed out two files, both passed on retry along with the timer tests. All widths passed navigation, person search and cancellation, agenda opening, guided mode entry and exit, and overflow checks. Fixtures removed. Next isolate fresh mobile server startup and background session rate limiting before a broader performance rating.

## 15 December 2026 · Meeting startup

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-7nzlw3pha-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · a7fe61ef55489bfa72272860b3d4f3e193885afa. No changes to production, STAGE or schema.

- Reuse the verified tenant and user for the task context and the already-read actions for initial counts. The inline task form uses a single eligibility check for both read and create, without an additional list/count or preloading all eligible users. The picker searches on demand. Route loading state contains no meeting data.
- Scoped TypeScript and Preview build passed. 203 tests passed, 7 skipped. Chromium at 390, 1440 and 3440 px verified meeting loads and reloads, Pendenzen, task form, person search and selection and cancellation. No task submission. Synthetic fixtures cleaned up.
- Compare e38eb4265 and a7fe61ef5 using two runs at each width (6 fresh contexts + 6 reloads per build, sequential, not guaranteed cold functions). Median first content 3290 → 2002 ms, first visible-size header DOM observation 2863 → 2339 ms. Median reload header 371 → 748 ms. The DOM observation does not measure interactivity. Static transfers essentially flat (~746–764 kB). The busiest baseline run overlapped local checks, so avoid attributing the whole difference to this patch. Paired rerun first content improved at all three widths but header timing varied.
- Next isolate loading boundary cost vs data fetch changes and client hydration under repeated comparable conditions. Performance target remains open. Manual acceptance pending.

## 15 December 2026 · Meeting minutes, references and first load

[Isolated Preview](https://sportclubevo-webapp-stage-akjvd9eiq-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · e38eb42652f9acc9b315aa0d004c8669988ade55. No STAGE or production changes.

- Compact meeting status and menu, one guided start button. Defer closed sections, split out follow-up and details code and avoid loading close snapshots in planning. Linked agenda, responsive attendance and follow-ups, print/PDF toolbar and weekday in minutes. PM (Massnahme) and PA (Aufgabe) references derive from the original record ID. These display fingerprints stay stable across filtering and sorting but have no database uniqueness guarantee. Never use them for authorization or writes.
- Updated six obsolete assertions against connected creation controls, permission gates and current navigation. Scoped type check, Vercel build and 162 tests passed, seven skipped. Synthetic Chromium checks at 390/1440/3440 passed 9/9, including opening meeting sections, menu and agenda creation, matching action references, navigating minutes and opening planning. No page overflow. A4 PDF generated at desktop. Draft checked on 1598ab648, completed minutes on e38eb4265. Synthetic records removed.
- First meeting navigation on mobile took 6195 ms (2821 ms to first byte), then desktop 2743 ms and ultrawide 914 ms. Minutes 980/1767/721 ms, planning 652/257/330 ms. Sequential samples, no device comparison or sustained speed claim. Next isolate server cold start vs browser asset costs with repeated fresh sessions. Performance target and human sign-off remain open.

## 15 December 2026 · Phase planning and meeting detail

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-7vito5drt-mds-projects-462da62c.vercel.app/vereinsleitung/vorhaben-und-umsetzung?ansicht=umsetzungsphasen) · a65633f74754999f095e9c2b60c9a24c865006db. Production unchanged.

- Select a phase task to edit ownership or priority. Planned boards load on expansion. Move tasks in one transaction and refuse stale selections. Start and close a phase inline, recording the review and a snapshot of unfinished work.
- Meeting detail uses the breadcrumb for return, a single agenda creation action beside the time budget, warm section navigation and the existing lifecycle menu.
- Chromium with synthetic data at 390, 1440 and 3440 px. Verified phase order after reload, backlog scheduling, priority, removing and assigning a person, transfer and stale rejection, completion to backlog and to a future phase. Checked persistence and open task status. Opened meeting actions, participant and agenda sections and the agenda form with zero and six participants. Temporary fixtures removed. No invitations sent.
- Preview build and scoped type check passed. Focused suite 142 passed, 7 skipped, 6 existing failures also on e98174664 in the CD-04 PO corrections and CD-04R4 readability/navigation assertions. Full local type check ran out of memory. Rapid reloads hit 429 on impersonation-context in the first run. Final assignment run had no 429, document response times 323–2559 ms. No production performance claim.
- Next check narrow mobile header density, first-load latency and legacy navigation assertions. Manual visual acceptance pending.

## 15 December 2026 · Release candidate for 14–15 December

[Isolated Preview](https://sportclubevo-webapp-stage-d0hazrrb2-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=ziele) · 2024505ebf3475cd4c4be23dc6f5f3b54a02ac78. Includes the performance, rescheduling, navigation and Vereinsentwicklung work since d3f334363. STAGE is Vercel's production branch. Never promote the synthetic Preview itself.

Equal-time goals now have stable ordering. After a save, focus moves to the new goal board. Chromium at 390, 1440 and 3440 px preserved order across owner changes. Creation, history, KPI readings, task moves, planning filters and access checks passed. Cleanup confirmed. Mobile goal flow shift fell from 0.397 to 0.0003 in the final sample. Desktop 0.088 and ultrawide 0.054 still show insertion movement. These samples are not a performance guarantee. End-to-end phase scheduling, reordering and closing remain separate follow-ups.

[Spielbetrieb queue](https://sportclubevo-webapp-stage-d0hazrrb2-mds-projects-462da62c.vercel.app/dashboard/spielbetrieb/anfragen) uses the shared page shell. Visually checked all three widths, keyboard switched Offen → Verlauf → Offen, confirmed settled headings and no overflow. No live decisions made. Recorded exact new route and updated counts without changing the baseline. Updated older component assertions for contextual inline creation, workspace panels, project task labels, meeting shortcut and detail links. Focused tests 105 passed. Route suite 44 passed. Design suite 470 passed and 2 skipped. The two governance suites overlap and ran with a local 30-second test timeout.

Approved migrations only: 20261215083000_tenant_move_policy, 20261215084500_direct_move_history and 20261215141000_club_target_owner. All policies default to approval required. Legacy migration history differences predate this release. Do not reset, reconcile other data or use Preview credentials in production.

## 15 December 2026 · Implementation phases and goal board

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-2rxnrd6pn-mds-projects-462da62c.vercel.app/vereinsleitung/vorhaben-und-umsetzung?ansicht=umsetzungsphasen) · 16e877188163fb6e1219f1c49010690252649ab6. Production and shared STAGE unchanged.

Phase creation uses the shared responsive panel with date validation, weekday labels, tenant-scoped owners, avatar display and external names. Search by title, goal or owner and filter by phase status. Inactive views defer work. Creation buttons wait for interaction readiness. Board moves give immediate feedback and restore the previous state on failure.

102 tests passed. Lint had three unused imports in VorhabenAufgabenWorkspace. Chromium at 390, 1440 and 3440 px verified separate strategy creation, goal under a seeded strategy, linked task, progress history, owner update, stale-write rejection, four status transitions, simulated rollback, phase creation, date correction, draft protection and filters. Drag checked on the two wider screens. Restricted account received 403. Synthetic records and temporary access cleaned up. No background planning requests while inactive.

Planning ready in 562 / 500 / 490 ms respectively in this run. First mobile strategy ready in 3048 ms. Normal mobile repeat passed saves but goal rows still shifted after owner change and insertion (0.198 and 0.397). No performance sign-off. Next reproduce with row positions and ordering across refresh, then verify task assignment to phases, reorder and phase completion. Broader creation adoption remains in the [inventory](../design/SCE-CREATION-INVENTORY.md).

## 15 December 2026 · Creation save verification

[Isolated Preview](https://sportclubevo-webapp-stage-af3vt7m1q-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=strategie) · d701a0a402ed9ad21fe13857d401e6b34a56ce6c · [creation inventory](../design/SCE-CREATION-INVENTORY.md). Replaces the incomplete f87770015 build. Shared STAGE and production unchanged.

Strategy, goal and task saves passed at 390, 1440 and 3440 px in Chromium. Each width created a strategy, added a goal to a seeded strategy and saved a task against that new goal. Checked stored links, single strategy and task records, draft retention, mobile last-field clearance, 44px actions, board transitions, wide-screen drag, filters, owner persistence, history, backdated readings, stale update rejection and independent restricted-user denials. Cleaned up synthetic data and temporary grants. 71 focused tests passed. ESLint, diff check and Preview build passed.

The goal panel now closes with the refreshed board. Mobile shift remained 0.0014 from pre-submit through measurements in two runs. Warm strategy paint 888 / 748 / 964 ms, board ready 328 / 355 / 294 ms. Initial mobile paint reached 5800 ms and board shift reached 0.245 in the first run, then 0.042 in the repeat. First run wider tests stopped on duplicate task selectors after reusing the seeded goal. Repeat used a distinct new parent per task. Cold startup and intermittent board movement still need investigation before performance sign-off. Manual UAT remains open.

## 15 December 2026 · Creation panels and goal tracking

[Frankfurt Preview](https://sportclubevo-webapp-stage-gjbohe06n-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=strategie) · e8c3b2a0d881bf4272a16b511d867cea058416a3 · isolated synthetic tenant only. See the [creation standard](../design/SCE-CREATION.md). No production or shared STAGE changes.

Chromium at 390, 1440 and 3440 px. All three toolbar forms opened with cancel first and copper submit last. Strategy and task forms were opened and closed only. Goal creation persisted the strategy link, preserved a draft on cancelled dismissal and opened the new board. Verified owner assignment and removal, reload, strategy and unassigned filters, stale update rejection (409), restricted account owner and history denials (403), four status changes through completion and reopening, mouse drag on both wide sizes, mobile status picker, two recorded readings and retained latest value after backdating. Activity history reflected changes. Temporary records and grants cleaned up. 71 focused tests across 20 files, lint and Preview build passed.

Observed initial strategy paint 2868 / 704 / 1048 ms, goals navigation 376 / 288 / 311 ms and board ready 924 / 294 / 279 ms. One run per width, mobile first. No horizontal overflow. Mobile shift rose from 0.001 to 0.397 between goal submission and first measurement dialog and held steady through both saves. Previous build did not reproduce it consistently. Trace the list refresh and board expansion next. Check mobile footer clearance, strategy and task save paths, real portraits and larger datasets before sign-off. Remaining modules tracked in the backlog. Manual UAT open.

## 15 December 2026 · Vereinsentwicklung performance decision

The owner accepts 9/10 as the performance threshold for Vereinsentwicklung. Design and workflow targets remain 9.5/10 each. The last strategy board assessment remains 8.7/10 for performance. Retest mobile startup and board opening against the existing timing budgets on the next pass.

## 15 December 2026 · Strategy, goals and task boards

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-om5ypm33k-mds-projects-462da62c.vercel.app/vereinsleitung/strategie-und-ziele?ansicht=strategie) · 16053c2e496160c6ffec5759622f7668e0b5d435. Only sce_staff_preview received the nullable owner column. No production or shared STAGE changes. Synthetic test records removed.

Chromium 390, 1440 and 3440 px. A strategy opened two of three goals. All strategies showed three. The unassigned filter excluded the assigned goal. Person selection, stale change rejection (409), persisted owner on reload, removal and a separate restricted user's denial (403) passed. Each viewport moved an assigned task from open to in progress, waiting, done and back to open. Verified 100% delivery with goal still active and the reopened state persisted. Initial test used a superseded filter label. Corrected run passed all widths. Avatar evidence is initials in Preview and local portrait tests. 52 focused tests passed in 14 files. Targeted TypeScript and ESLint clean.

First and second run strategy LCP ms by width 3152/800, 992/752, 688/588. Goals ready after navigation 282/356, 389/286, 239/244. Board readiness 926/303, 922/301, 393/1904. Worst observed shifts through completion 0.073, 0.017 and 0.006. No horizontal overflow. Lab observations only. Design 9.2, tested workflow 9.4, performance 8.7. Profile mobile first paint and slow board requests. Verify creation from scratch, multiple initiatives, real portrait loading and large boards before 9.5 sign-off.

## 15 December 2026 · Vereinsentwicklung and navigation · isolated Preview

[Overview](https://sportclubevo-webapp-stage-ozxby8y4w-mds-projects-462da62c.vercel.app/vereinsleitung/club-entwicklung) · 8d2f3cc2670e6c874f5ceeaab6e24013e961e48d. No STAGE or production changes. Synthetic records removed after each run.

One heading, urgent work first and direct overdue task links. Strategy, goal and task previews read independently after access checks. The empty reference track collapses across all three tables. Visible task header and title positions match at 1440 and 3440 px. The menu links single destinations directly and distinguishes Projektaufgaben from the general task list. Confirmed mobile search, desktop keyboard navigation, Finance links and hidden Finance for a restricted user on retry after the panel timed out.

Three task avatars per viewport with initials in the fixture. Real portrait path and selection submission checked in local tests. Active same-club photos only for newly enriched assignment rows. No goal owner inferred. The personal attention row showed the personal scope badge without an owner in this fixture. App-wide coverage remains open.

Two Chromium lab runs per width. First visit LCP in ms for 390 / 1440 / 3440 was 6104 / 1040 / 868 and 2812 / 1096 / 844. Repeat 744 / 888 / 564 and 708 / 656 / 1268. Menu click to visible 408 / 138 / 149 and 398 / 130 / 109. Zero observed shifts or horizontal overflow. Mobile ran first on each pass, so server startup and device effects remain coupled. Earlier baseline 8300 / 1084 / 2340 was one sample. No field performance claim.

All three task detail titles verified. Mobile initially matched hidden breadcrumb text. A visibility-based check after the Preview rate limit cleared found the visible H1 and correct title. Extra mobile LCP 4356 / 648 ms, menu 377 ms.

57 focused tests passed in 13 files with the additional assignment regression test. Targeted TypeScript clean. ESLint reported two existing unused declarations in AufgabenTaskList. Manual acceptance pending. Follow up on first mobile visit and menu responsiveness, then verify strategy through task completion.


## 15 December 2026 · Vereinsentwicklung · Overview first pass, local

Show Handlungsbedarf first when work needs attention. Overdue personal tasks open their detail page. Group empty strategy, goal and task sections on wider displays. In the three-goal preview, apply visibility and department scope before selecting the newest three for progress computation. Full strategy lists retain their original behavior. Removed a duplicate task context lookup.

16 focused tests passed including 1,000 synthetic goals and ordering ties. Local static component renders at 390, 1440 and 3440 px showed no horizontal overflow with and without an overdue task. Limited design review 8/10. Full records, keyboard interaction, real navigation and page timings in isolated Preview still pending. Next trace strategy → goal → task with a linked initiative and a direct task. Rate design, workflow and performance independently against 9.5/10.

## 15 December 2026 · Spielbetrieb · Tenant approval settings

[Frankfurt Preview](https://sportclubevo-webapp-stage-7mu7qfpas-mds-projects-462da62c.vercel.app/dashboard/spielbetrieb/anfragen) · eba674b4c69ed0d52c7f75b3e421323e317705d9 plus the direct history database constraint applied to isolated QA. Both migrations are needed before rollout. Production and shared STAGE unchanged.

Two synthetic users and 1,000 invitees. At 390, 1440 and 3440 px all four switches responded, the reviewer could not edit settings, and the layout fit. Verified stale save and invalid payload rejection. Mobile and ultrawide club events moved directly and wrote audit records. A desktop pitch and changing room booking rejected a forced direct request and moved only after coordinator approval. Returned all settings to on. Temporary test roles and bookings removed. Other types have unit coverage, with independent end-to-end runs pending. Cold phone settings ready in 5.93 s, repeat desktop and ultrawide about 1.28 s. Performance below target. Targeted types and lint clean. 59 of 60 tests passed, with a legacy training page layout expectation outstanding. Manual review pending.

## 15 December 2026 · Spielbetrieb · All-day and multi-day moves

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-ga8ud5hei-mds-projects-462da62c.vercel.app/dashboard/veranstaltungen) · dd55b45a2355d2cce749db483915185b1e6f0d0d. Show weekdays and inclusive dates on suggestions and decisions. Preserve local day boundaries across clock changes. Keep approval mandatory by a different coordinator. Availability includes occupied facilities even when the booking began before the search window. Fixed tournament schedules remain locked.

Two synthetic users and 1,000 invitees at 390, 1440 and 3440 px. All-day and timed multi-day club requests, approvals, history, direct edit denial and weekday checks passed at each width. Late participant and ongoing pitch conflicts blocked approval on mobile. Rejection, withdrawal and protected source checks passed on ultrawide. Cleanup verified. A rate-limited test login passed on retry. Approval took 304–445 ms. Cold mobile editor took 6.1 s to show the button. Desktop suggestions reached 2.2 s once. Warm repeated suggestions took 143–326 ms. Keep performance open. UI review 9/10, timed ranges occasionally wrap the final clock onto its own line. No manual sign-off.

Focused tests, including both Zurich clock changes and ongoing occupancy, passed. Targeted type check clean. Lint had warnings only. Broader run 569/578 passed with eight baseline failures and a login redirect failure that passed in isolation. Production and shared STAGE unchanged.

## 15 December 2026 · Spielbetrieb · One occurrence of a club series

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-aqkapjjy9-mds-projects-462da62c.vercel.app/dashboard/veranstaltungen) · 1ad0982b03a6727aead5256b592637f8b846141d. Managers can request a move for a future manually scheduled, timed, single-day occurrence in an active club series. The editor explains that other dates stay unchanged. The queue marks the request as Einzeltermin der Serie. Approval updates the materialized event by id and version, retaining the original date key and series rule. The write rechecks active status, cancellation exceptions and sibling conflicts. No schema change, whole-series edit, outbound message or production deployment.

Two synthetic accounts, 1,000 direct invitees per occurrence, three separate series, Chromium widths 390 / 1440 / 3440. Verified original reservation until approval, independent approval, unchanged sibling times and recurrence rule, preserved occurrence key, history, replay and self-approval protection, participant search and paging. On mobile verified archive, cancelled date and late same-series collision without shared invitees or facilities. On ultrawide verified rejection, withdrawal and SFV protection. Cleaned up fixtures and temporary access. No physical device or owner sign-off.

First LCP 7992 / 1860 / 1276 ms. Suggestions visible 797 / 728 / 300 ms. Approval plus database check 458 / 369 / 614 ms. Simulated scroll frame p95 16.8 / 16.8 / 33.4 ms. No overflow, CLS below 0.022. Performance 9/10 unverified. 26 focused tests passed. Scoped TypeScript and changed-file lint clean. Broad suite 566/574 with eight baseline failures.

## 15 December 2026 · Performance target and Members & Teams handoff

Owner lowered the [performance minimum](PERFORMANCE-MANIFEST.md) to 9/10 for all SCE critical paths. UI and usability remain at 9.5/10. Timing budgets, evidence requirements and critical failure rules are unchanged. Earlier results retain their original context. Club editor profiling is deferred without a performance pass. No runtime change.

Members & Teams baseline at 24f948df0 · 61 local Vitest checks passed across member import, guardians API and youth communication safeguards. Import fixture includes 1,000 members and 1,200 team assignments. Browser verification and manual acceptance remain separate.

## 15 December 2026 · Editor startup instrumentation and streaming trial

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-huyo1nmt2-mds-projects-462da62c.vercel.app/dashboard/veranstaltungen) · 24f948df009889b2aee51be9d3ca8a193c21a129. Resolve permissions and tenant concurrently from the same cached session. Await both before event reads. Reuse capacity trial instrumentation for phase timings. SCE_STREAM_SHELL_TRIAL=1 only for this deployment. No production or shared settings changed. Keep shell trial off by default because this did not consistently improve startup.

Mobile reference fb416fb81 measured 2774 ms to first byte, 4606 ms to observed HTML delivery, 5159 ms to visible editor. Candidate first visit 94 / 2896 / 3589 ms, LCP 3716 ms (previous run of fb416fb81 also saw 3296 ms). Browser network event times include transport and buffering. First pool connection 1158 ms, client setup 481 ms, engine startup 446 ms and authentication 1183 ms overlap. Permission and tenant phase completed 1399 ms after the auth timer began, editor reads at 1498 ms. Runtime process age is not deployment startup time. This is a lab comparison without forced restarts or a controlled causal attribution.

390 / 1440 / 3440 px first LCP 3716 / 1192 / 1128 ms, repeat 476 / 1392 / 772 ms, suggestions 1699 / 374 / 604 ms, approval 374 / 309 / 364 ms. First participation tab 1934 / 1955 / 1421 ms, scroll frame p95 16.7 / 33.3 / 16.8 ms. CLS below 0.027. Two synthetic users, 1,000 invitees, search retention, late conflict, approval and history passed. No overflow. Additional repeat probe originally targeted an SFV-protected event and timed out. Reran on eligible fixtures and verified cleanup. Three more fresh Chromium contexts each on the running deployment, first / repeat LCP in ms by pair, mobile 2340/756, 1748/764, 972/732 and ultrawide 1116/832, 1036/748, 792/824.

23 focused tests passed, lint and scoped TypeScript clean. 564/572 broad checks, same eight failures. No 9.5 sign-off. No live UAT.

## 15 December 2026 · Club editor startup and desktop scrolling

[Frankfurt isolated Preview](https://sportclubevo-webapp-stage-dtld9f8mu-mds-projects-462da62c.vercel.app/dashboard/veranstaltungen) · fb416fb81aa3416c759f8d5f3a3605acfec46b6e. Read the event and participation settings together, query tenant-scoped allocations in parallel and defer mounting Teilnahme and Kommunikation until first visit. Visited panels retain state. Scroll the chalk play with the editor from 1024 px.

Synthetic 1,000-person club events, two accounts, fresh Chromium contexts at 390 / 1440 / 3440 px in that order. First LCP 3296 / 984 / 1268 ms, repeat 444 / 880 / 1192 ms, suggestion display 517 / 324 / 569 ms, approval check 367 / 345 / 549 ms, first participant tab 910 / 901 / 942 ms. Simulated scroll p95 intervals 16.8 / 16.7 / 16.8 ms. No horizontal overflow or header collisions. CLS under 0.018. Search persisted across tabs. Roster counts, paging, 1,000 responses, approval, late conflict, history, withdrawal, rejection and cleanup verified. No separate communication workflow or physical devices tested.

First mobile TTFB 87 ms, document completion 3356 ms, last script 3257 ms. Three further fresh mobile contexts rendered in 636 / 656 / 728 ms on the warmed deployment. Diagnostic revision 55c02a484 had 2782 ms TTFB, 605 ms authorization and tenant phase, 87 ms editor reads and 5776 ms first LCP. The timings can overlap. No forced cold server or isolated database startup measurement. Temporary instrumentation removed. Initial mobile and repeat ultrawide budgets missed. No 9.5 claim. Broad suite 564/572, identical eight baseline failures. Changed-file lint clean. STAGE and production unchanged.

## 15 December 2026 · Large club event audiences and editor startup

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-nmdaanpui-mds-projects-462da62c.vercel.app/dashboard/veranstaltungen) · 4b548ebd8cd113fe4a5488b471de01c464ef9ae6. Editor reads event metadata in parallel after authorization and streams operational sections. Reuse the audience and response reads when filling missing answers. Send compact participant tuples to the roster. Search and page audience entries in groups of 20 without restricting availability checks. Show the extra schedule summary during edits. Stack header actions on mobile. The chalk play scrolls with the editor from 1920 px.

Reference 9183267da with 1,000 synthetic direct invitees per booking at 390 / 1440 / 3440 CSS px. LCP 2100 / 1164 / 2180 ms and suggestions visible in 1865 / 273 / 270 ms. The earlier 5244 ms observation had no invitees. First iteration mobile shift 0.169 with header overlap, rejected. Second iteration fixed overlap but ultrawide scroll p95 frame time reached 50 ms. Browser-only isolation measured 16.8 ms with scrolling chalk. Single-run lab measurements use a fresh Chromium context per width in that order, then revisit with ordinary cache. No forced server restart or device hardware measurements.

19 targeted checks passed. Broad regression suite 564/572 with the same eight failing names as before. Scoped TypeScript passed. No lint errors, one existing unused submitting warning. No STAGE or production changes.

Final measurements for 390 / 1440 / 3440 px in ms. LCP 2880 / 1088 / 2148, revisit 520 / 764 / 560, suggestions visible 595 / 354 / 295, approve and verify 337 / 378 / 319. Mobile document first byte 80, response end 3256. No proof of consistent cold startup improvement. Highest selection time 160 ms. Simulated 5.3 s scroll p95 frame interval 16.7 / 33.4 / 16.7 with no long tasks. CLS below 0.013. Header and action rectangles separated, artwork present, no horizontal overflow.

Two synthetic accounts verified pending, duplicate and self-approval protections, original time, approval, history, ranges, 1,000 responses, keyboard paging, empty and last-person search on each width. One person alone (last synthetic invitee) blocked approval on mobile. Rejection, withdrawal and external schedule protection passed on ultrawide. Cleaned up test events, people and temporary grants. This is not a concurrent user load test. Physical device testing and manual sign-off pending. Performance 9.5 not established.

## 15 December 2026 · Coordinated tournament and club event moves

[Isolated Preview](https://sportclubevo-webapp-stage-989iahg9b-mds-projects-462da62c.vercel.app/dashboard/spielbetrieb/anfragen) · 9183267da540b2228cbc75003ea733fae6c7349c. A manager can propose a new time for a future, manually scheduled, single-day tournament or club event with explicit start and end times. The original booking stays in force. A suggestion is not an exclusive hold. An independent Spielbetrieb coordinator rechecks availability at approval. Keep duration and meeting offset. Declines and withdrawals leave the original in place. Recurring, all-day, multi-day, external and fixed tournament schedules remain outside this workflow.

Six focused checks passed. The broader run passed 551 of 559. All eight failures reproduced on the preceding revision in infoboard eligibility, audience mocks and the old combined date/time expectation. Matchcenter first-load work paused at the accepted 9.3 rating. No shared STAGE or production changes.

Two synthetic accounts in Frankfurt Chromium Preview at 390, 1440 and 3440 CSS px per activity. Verified ±2/7 day searches, time filters, pending status, separate approval, meeting offset, history, duplicate and self-approval protection. Late pitch conflict checked on mobile, rejection, withdrawal and SFV protection on ultrawide. Direct time edits returned 400 and did not change the booking. Tournament fixture included seven people and a pitch. Club fixture had pitch and dressing room but no invitees. Initial tournament login throttled, retry succeeded. Synthetic bookings and temporary grants removed.

No horizontal overflow. Observed layout shift below 0.013. First measured mobile LCP 5.244 s for club events and 2.100 s for tournaments. Subsequent mobile LCP 348 and 364 ms. Slot selection 39–153 ms and approval including database read 235–319 ms. Single samples, not field percentiles. Manual sign-off pending.

## 15 December 2026 · Inactive tabs and shared navigation

[Frankfurt isolated Preview](https://sportclubevo-webapp-stage-mys3ncfdy-mds-projects-462da62c.vercel.app/dashboard/matchcenter) ec51c46f3d69eb2effe4bf3de576f18b8a56c514. Matchcenter defers Aufgebot and Kommunikation until first visit, then retains drafts across tab changes. Task panels stream separately but still run server reads. The shared navigation resolves its profile independently of ordinary page content. Impersonation continues to wait for the linked identity. No production change.

The existing match thread API checks registrations.view or registrations.edit for reading and registrations.edit for writing. The UI follows this rule and retains the event management requirement for composing. No new grants in live environments. Consider dedicated match discussion rights separately.

366 focused checks, scoped TypeScript and ESLint passed. Two synthetic users, both screen orders. No background squad or discussion requests on overview in six runs. First panel switches took 55–84 ms before data completion. Verified squad GET, authorised comments load, unsent draft retention and no extra requests on revisit. Without registration grants, the tab was absent, deep links made no thread calls and direct thread reads returned 403. All six independent approvals, 30 selections, conflict, rejection, withdrawal and protected-source checks passed. Temporary matches, role grants and empty threads cleaned up. No comments sent.

Chromium viewport first / repeat LCP in ms by test order
- Authorised 390 px 3156 / 284, 1440 px 1880 / 620, 3440 px 2268 / 640.
- Restricted 3440 px 2408 / 660, 1440 px 604 / 648, 390 px 516 / 312.

No horizontal overflow. Maximum observed shift 0.0191. The first mobile visit exceeds 2500 ms. The earlier intermediate build reached 5588 ms. No claim of reliable cold-start improvement. Next compare server startup and initial delivery with controlled cold instances and equivalent grants.

## 15 December 2026 · Matchcenter startup and squad access

[Isolated Preview](https://sportclubevo-webapp-stage-h7yfivy3d-mds-projects-462da62c.vercel.app/dashboard/matchcenter) db271a478b466c5a9f9ca86e78910e34dfb3bc6c. Run fixture and squad context reads concurrently after tenant authorization. Fetch historical resource names only for missing codes. After event, team, season and tenant validation, reuse render-scoped tenant permissions for tab visibility. Retain trainer and admin fallback and independent live squad authorization. A single tenant permission snapshot replaces three separate permission calls per full squad check. No production, shared data or schema changes.

Diagnostic build 445cd0504 measured 597 ms for session and permission checks and 140 ms for the slowest parallel match read (742 ms page data in total). Browser first byte took 2808 ms and response completed at 5027 ms. These timers have different origins and do not isolate all framework or hosting delays. Temporary timing markup removed before final verification.

333 focused tests passed, scoped TypeScript and ESLint passed. Two synthetic users in Frankfurt Preview completed six requests and approvals, all 30 time picks (32–83 ms), conflict, rejection, withdrawal, history and protected-source checks. Temporary fixtures cleaned up. The Aufgebot panel had already requested data before the click on settled pages. Verified the rendered panel on each viewport. No horizontal overflow, max observed layout shift 0.013.

First / repeat LCP in ms, Chromium viewport simulations in test order
- 390 px 2960 / 1524, 1440 px 1720 / 652, 3440 px 812 / 640.
- 3440 px 2420 / 680, 1440 px 1880 / 644, 390 px 492 / 392.

Time to visible suggestions ranged from 219 to 1805 ms. No consistent first-load improvement established. The 9.5 target remains open. Next measure shared shell startup and readiness, and defer unnecessary hidden tab reads without dropping instant tab feedback. Recheck across independently cold instances.

## 15 December 2026 · Matchcenter startup and time selection

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-gr86w08aa-mds-projects-462da62c.vercel.app/dashboard/matchcenter) at 9ff73c0a314dd603e3a75287bfb20c6d4bdce3c8. No production changes. Match detail starts independent reads after authorization, combines active room and pitch options into one ordered tenant query and reuses formatted slots. A busy region reserves space during range changes. Changing filters clears the chosen time. Keep the original reservation until independent approval.

138 focused local tests passed. Two synthetic browser runs with opposite viewport order completed request, approval, history and cleanup. Tested late conflicts, duplicate requests, rejection, withdrawal and protected matches. All 30 recommended selections stayed visible (47–80 ms click to selected), ±2/7 day changes worked. No overflow, maximum measured layout shift 0.0192. Mobile range interaction shift fell from 0.135 on 9db7f4376 to 0.0095 or less.

First navigation LCP / repeat in ms, ordered by run
- 390 px 2848 / 2524, 1440 px 672 / 812, 3440 px 904 / 644.
- 3440 px 2412 / 620, 1440 px 1596 / 668, 390 px 480 / 392.

The first navigation was slowest both times. On the first 390 px visit the first byte arrived at 78 ms but response completion took 2594 ms. These observations do not establish cold process state or field percentiles. Keep the 9.5 performance target open. Next isolate streamed response waits by measuring tenant resolution, match details, crest lookup and squad access on first visits.

## 15 December 2026 · Match rescheduling and central reservations

[Matchcenter](https://sportclubevo-webapp-stage-cdxxr03cw-mds-projects-462da62c.vercel.app/dashboard/matchcenter) · [Spielbetrieb](https://sportclubevo-webapp-stage-cdxxr03cw-mds-projects-462da62c.vercel.app/dashboard/spielbetrieb/anfragen) · isolated Frankfurt Preview f14283ac71023e3b4341b5e0eabce6b02ad420f2. No production changes or schema migration. Synthetic fixtures are temporary.

The match header groups both crests, kickoff or score, match status, date and location on a warm white card. Save appears for unsaved operational edits. Move opens an inline selector on demand. The planner and Matchcenter send standard-plan time edits for locally managed, upcoming scheduled matches through the same request path. Combined resource and time edits are split. Provider matches stay read-only for kickoff changes. A team season is required.

The queue combines training sessions with matches. Existing TrainingMoveRequest.sessionId stores a training ID or a namespaced match:<eventId>. The tenant and session partial unique index enforces one pending request. No speculative hold on the proposed slot. The original reservation remains active until a different tenant-wide Spielbetrieb coordinator with allocation permission approves. Approval rechecks eligibility, version, timezone, resource summary, roster, Staff, squad and planner conflicts. Decisions share the tenant lock and approval counter with training. Time moves preserve duration, original end-time policy, meeting-point offset and existing response cutoff. Dashboard invalidation follows approval. No external messages sent.

The resource read runs before the short write transaction. The tenant lock serializes queue approvals, not unrelated direct writes from other tools. No external opponent calendar or individual confirmation is inferred. For live rollout verify external notifications, the full planner drag workflow and concurrency with independent non-queue resource edits. Extend to tournaments and club events separately.

Local verification included 92/92 focused checks, scoped TypeScript and no lint errors. Combined run 333/334. The unchanged PlanningHubActivityDetailSurface at baseline 997a8c9a5 lacks data-sce-theme expected by sce-planner-ux-08-07-responsive. No test exemptions added.


Two synthetic users in Frankfurt Preview completed request, separate approval and history at 390, 1440 and 3440 px. Tested late conflict, duplicate, self-approval, rejection, withdrawal and protected source. Cleanup verified. No horizontal overflow. Initial 390 px paint 5600 ms and a recommended-button visibility timeout. Two subsequent runs showed visible choices after selection. Repeat match paint 2164/1656/1104 ms, suggestions 359/221/176 ms, approvals 297/265/293 ms in width order. Single-run observations only. Cold mobile performance and intermittent selection visibility need more evidence before 9.5 sign-off.

## 14 December 2026 - First-visit Dashboard and delivery

[Isolated Preview](https://sportclubevo-webapp-stage-3gi2l0k8q-mds-projects-462da62c.vercel.app/dashboard) at e541fa15bbb5f9576bd65066ef52a07dd443c7a8. [Measurements](dashboard-e541fa15b.csv) in ms. No live change. Prior resource trial 1a107e66f removed an unused hero lookup and excluded tests and docs from style generation. Compressed CSS fell from 78101 to 77766 bytes. First desktop LCP rose from 3136 to 4104 ms. No consistent cold gain established.

108 protected Chromium measurements (new, same tab and reverse order) lacked a populated programme. A separate private meeting fixture on 1a107e66f still showed unavailable 18/18. On e541fa15b with SCE_PERF_DASHBOARD_02_SYNC_REBUILD=1 in isolated Preview only, 18/18 loads avoided that state. The first desktop display took 6496 ms. Repeat new-tab p75 was 500, 624 and 616 ms at 390, 1440 and 3440 px. No recorded layout shift. In three additional visits selecting Nächster Termin exposed the expected private meeting at every width. The agenda column counts matching meeting titles before selection except visit29 where measured afterwards. Synthetic accounts removed.

Successful inline rebuilds skip duplicate queue work. Failures queue recovery. 281 targeted tests and four first-visit tests passed. One existing lint warning on dashboardContext. Prefer preparing snapshots before first visit. Verify queue worker, permission refresh, cold full pages and signed-in UAT before adoption. Keep 9.5 open.

## 14 December 2026 - Dashboard shell streaming trial

[Frankfurt isolated Preview](https://sportclubevo-webapp-stage-d1aggprr7-mds-projects-462da62c.vercel.app/dashboard) at 9eee8d2531e890e53bce253bf99bd45467495dc5. [Measurements](dashboard-9eee8d253.csv). Production untouched. The follow-up local commit requires both isolated capacity mode and SCE_STREAM_SHELL_TRIAL=1, off by default. This deployment retains the experiment.

A neutral Suspense fallback allowed the browser to request assets while the nested layout authenticated. A session cookie only hints at scheduling. No private content belongs in the fallback. Anonymous Preview request returned 307 to login. All 54 synthetic visits passed rendering and overflow checks with zero measured CLS, and all mobile drawer checks passed. Accounts removed. 266 local checks passed before the opt-in change. Four layout tests passed after it, including stale cookies and trial off.

Same Chromium protocol as the startup comparison below. First visit in a fresh context per width followed by five repeats. Values in ms. Shell and greeting columns in CSV reflect DOM observation, not paint. Only one observed first pool connection.

| SHA | Tab | Width | First LCP | Median repeat | p75 repeat | Worst repeat |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 9eee8d253 | new | 390 | 832 | 1620 | 1648 | 1872 |
| 9eee8d253 | new | 1440 | 5928 | 632 | 756 | 1052 |
| 9eee8d253 | new | 3440 | 1332 | 688 | 752 | 924 |
| 9eee8d253 | same | 390 | 796 | 200 | 472 | 632 |
| 9eee8d253 | same | 1440 | 960 | 468 | 524 | 540 |
| 9eee8d253 | same | 3440 | 904 | 564 | 600 | 604 |
| 9eee8d253 | new repeat | 390 | 1180 | 756 | 908 | 992 |
| 9eee8d253 | new repeat | 1440 | 2128 | 488 | 652 | 728 |
| 9eee8d253 | new repeat | 3440 | 1104 | 636 | 696 | 1024 |

Cold desktop request started at 2753 ms, fallback observed at 4959 ms, document complete at 5258 ms, last stylesheet at 5316 ms, visible greeting observed at 5751 ms and first paint at 5928 ms. The repeat 2128 ms desktop first visit reused the pool. Same-tab p75 worsened at every width versus 06286499b. Mobile new tabs were inconsistent. Do not enable by default. Next compare actual chunk arrival, CSS discovery and browser long tasks with lower interception overhead. Require balanced repeated cold samples and retest sustained load before 9.5 sign-off.

## 14 December 2026 - Dashboard startup isolation

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-81avwdogf-mds-projects-462da62c.vercel.app/dashboard) at 06286499bd29dc8a30f6b60322a1f11a36c66691 compared with [previous Preview](https://sportclubevo-webapp-stage-npqv9ogdo-mds-projects-462da62c.vercel.app/dashboard). Production unchanged. [Sanitized measurements](dashboard-06286499b.csv).

The isolated path starts Prisma engine readiness alongside authentication and existing bounded pool warmup. It records the first pool event from warmup start, including scheduling time. Verbose login tracing was off for this candidate, so this comparison covers both changes. No additional database connections were configured.

- Browser launch, context and tab setup took 409, 171 and 233 ms on the first candidate desktop sample. They precede navigation. Request start shifted from 2824 to 57 ms between builds. Request start to document end stayed almost flat at 2286 vs 2299 ms. The first visible improvement cannot be credited to faster server execution.
- The first candidate process registered at process clock 7983 ms. The gap to authentication was 270 ms including scheduling. Neither is a measurement of total platform startup. The first connection took 762 ms, overlapping client initialization (329 ms) and engine readiness (289 ms). From authentication start, authentication finished at 788 ms, greeting at 921 ms and panel authorization at 972 ms. Authorization precedes panel rendering. Reused process marks are historical. Only the first desktop sample in the initial run captured a new pool.
- Across the following 17 new-tab run samples, median greeting was 26 ms, document end 142 ms and largest contentful paint (LCP) 952 ms. These are separate clocks. Investigate streamed HTML delivery, asset scheduling and browser main-thread work before changing pool size.

Chromium with cache enabled, protected Preview interception and synthetic accounts. Each block starts with a fresh context at each width, then five visits sharing that context, either in new tabs or the same tab. Reverse run checks candidate first. Width order was 1440, 390 with touch, then 3440. First context does not imply cold server. Times in ms, nearest-rank p75. Repeated setup values describe the same launch or context.

| Revision | Tab | Width | First LCP | Repeat median | Repeat p75 | Worst repeat |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| a39b85592 | new | 390 | 884 | 552 | 588 | 972 |
| a39b85592 | new | 1440 | 6180 | 864 | 936 | 952 |
| a39b85592 | new | 3440 | 1412 | 1064 | 1132 | 1220 |
| a39b85592 | same | 390 | 764 | 304 | 328 | 336 |
| a39b85592 | same | 1440 | 1884 | 400 | 420 | 468 |
| a39b85592 | same | 3440 | 1004 | 312 | 316 | 384 |
| 06286499b | new | 390 | 956 | 764 | 864 | 1216 |
| 06286499b | new | 1440 | 2936 | 1040 | 1296 | 3040 |
| 06286499b | new | 3440 | 984 | 952 | 972 | 1028 |
| 06286499b | same | 390 | 600 | 168 | 208 | 216 |
| 06286499b | same | 1440 | 556 | 400 | 440 | 456 |
| 06286499b | same | 3440 | 980 | 360 | 424 | 448 |
| 06286499b | reverse new | 390 | 764 | 628 | 636 | 1132 |
| 06286499b | reverse new | 1440 | 3224 | 748 | 780 | 1020 |
| 06286499b | reverse new | 3440 | 788 | 904 | 932 | 968 |
| a39b85592 | reverse new | 390 | 532 | 528 | 760 | 1244 |
| a39b85592 | reverse new | 1440 | 3740 | 632 | 996 | 1172 |
| a39b85592 | reverse new | 3440 | 1112 | 832 | 1008 | 1024 |

The second new-pool desktop visit took 3224 ms to LCP. Browser request start was 415 ms, document end 2303 ms and first paint 2912 ms. The registration-to-auth gap was 274 ms, first connection 734 ms, client setup 304 ms and engine readiness 286 ms. Authentication finished at 755 ms, greeting at 905 ms and panel authorization at 959 ms. Both cold visits exceed 2500 ms. Same-tab p75 stayed below 1000 ms. Desktop new-tab p75 varied from 1296 to 780 ms, so the repeat target is still open.

The protected comparison sign-in returned 429 before account creation on the reverse run. A cooldown and normal retry succeeded. New-tab p75 beat the control at all three widths on this run, but regressed on desktop and mobile in the initial run. The two runs do not establish a consistent speedup. All recorded navigations passed visibility, rendering, error and horizontal overflow checks with zero observed layout shift. Mobile drawer checks passed on the last repeat. Temporary grants and accounts removed. 260 targeted checks and three startup tests passed locally. Physical devices, field INP and sustained load were outside this trial. No 9.5 sign-off.

## 14 December 2026 - Dashboard request reuse and startup trial

[Frankfurt Preview](https://sportclubevo-webapp-stage-npqv9ogdo-mds-projects-462da62c.vercel.app/dashboard) at a39b855922c319123f6765a1f577d5ed5dc3293f. [36 browser observations](dashboard-a39b85592.csv). Production unchanged. Performance remains below the release target.

Reused active membership in the same render with the database client, tenant and user as keys. Personal-context lookups now share primitive identity keys. The authenticated account artwork overlaps tenant resolution. Sporting fixtures no longer wait for the crest lookup after access checks. The Preview used SCE_MEETING_READER=0 to measure the full client alone. No shared configuration change. The changes were tested together, so individual contributions are unknown.

| Navigation | Width | First LCP | Prior repeat p75 | Repeat median | Repeat p75 | Worst repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| new tab | 390 | 1032 | 1144 | 760 | 904 | 908 |
| new tab | 1440 | 11112 | 1296 | 876 | 1032 | 1156 |
| new tab | 3440 | 1140 | 1456 | 916 | 1140 | 1392 |
| same tab | 390 | 908 | 368 | 336 | 364 | 376 |
| same tab | 1440 | 1532 | 496 | 388 | 400 | 444 |
| same tab | 3440 | 1712 | 592 | 680 | 692 | 916 |

Times in ms. Chromium, protected Preview, browser cache enabled, synthetic login, no throttling. Fresh browser context per width and scenario. Desktop first, phone and ultrawide afterwards. One visit and five repeats each. All pages rendered with zero CLS and no overflow. Both mobile drawer tests passed. No JS transfers on repeats. Temporary access removed. Historical comparison against 5b7ad5e4e, not randomized.

First desktop LCP was 11112 ms. Browser request start was 7269 ms, response began at 7352 ms and the document ended at 9680 ms. The greeting painted at 11112 ms. Request start to document end was 2411 ms vs 2523 ms previously. This does not isolate runtime startup from network, authentication, rendering or database work. A fresh context with a warm deployment is not evidence of a cold server. No score until verified cold instances, first-load and new-tab budgets, and device interaction checks pass.

Local checks: 8/8 personal-context checks passed. The initial 466-check run found 23 failures. The prior revision reproduced all 23. Fixture-only fixes and a targeted rerun cleared 16. Seven remain open across the runs, including two event disclosure checks blocked on an incomplete event mock, one training fixture and four UI expectations. Do not treat those cases as verified. Next measure request and stream phases on independently cold instances with separate browser startup traces.

## 14 December 2026 - Dashboard startup and browser cache

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-816gwg8qr-mds-projects-462da62c.vercel.app/dashboard) at 5b7ad5e4e601717f40bcd330c85cf38e954768b8. Production unchanged. Rating pending. [Browser measurements](dashboard-5b7ad5e4e.csv).

The four sections now receive one cache key per render. Legacy secondary data loads just the news and activity with the same permissions. Preparing the create menu overlaps independent reads. The mobile explorer loads on demand, with pointer and focus warmup. CSS references the chalk SVG through the build so it has a versioned static URL. No shared caching of authenticated HTML, identity, permissions or personalized data.

Playwright Chromium, de-CH, Europe/Zurich. Temporary synthetic login removed after each run. Protected requests used a Preview-only header with browser caching enabled. A fresh context per width, first visit then five full navigations in a new tab or the same tab. Same-tab uses normal document navigation, not hard reload or in-app routing. Order was desktop, mobile, ultrawide. Only the first document in each run encountered a potentially idle server. No controlled instance reset, network throttling, physical device or field INP. Tests were sequential, not randomized.

| Revision | Navigation | Width | First LCP ms | Repeat median | Repeat p75 | Worst repeat |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| bc73a41ca | new-tab | 390 | 920 | 960 | 1040 | 1044 |
| bc73a41ca | new-tab | 1440 | 7004 | 920 | 956 | 1216 |
| bc73a41ca | new-tab | 3440 | 1452 | 1052 | 1052 | 1336 |
| 5b7ad5e4e | new-tab | 390 | 1544 | 904 | 1144 | 1200 |
| 5b7ad5e4e | new-tab | 1440 | 3928 | 1276 | 1296 | 1312 |
| 5b7ad5e4e | new-tab | 3440 | 1568 | 1356 | 1456 | 1504 |
| 5b7ad5e4e | same-tab | 390 | 1316 | 364 | 368 | 380 |
| 5b7ad5e4e | same-tab | 1440 | 3476 | 480 | 496 | 680 |
| 5b7ad5e4e | same-tab | 3440 | 1440 | 588 | 592 | 740 |
| bc73a41ca | same-tab | 390 | 952 | 428 | 528 | 620 |
| bc73a41ca | same-tab | 1440 | 4552 | 512 | 552 | 848 |
| bc73a41ca | same-tab | 3440 | 1316 | 584 | 604 | 732 |

36/36 candidate pages rendered with CLS 0, no horizontal overflow and both phone drawer checks passed. Measured script transfers dropped from 424383 to 421405 bytes on first visit, with zero transferred on all 30 candidate revisits. The baseline also reused scripts. New-tab repeat p75 missed 1000 ms at every width. The earlier cache-disabled run cannot be used as a like-for-like baseline. Server first-byte timing alone misses streaming delays. Candidate desktop new-tab request started at 109 ms, headers arrived at 125 ms and response ended at 2632 ms. A pool listener installed after pool startup can measure the next connection long after a page is done, so its elapsed time cannot establish request latency.

Dashboard and proxy suite 211/211 locally, including current layout and permissions tests. The broader run initially failed 15 of 628 assertions, all reproduced on the previous Preview source. One obsolete Dashboard assertion now expects a single coordinated workspace and four shared contexts. Fourteen navigation checks are still outstanding. Before promotion profile per-request database client initialization and the slowest streamed section and retest fresh visits and new tabs.

## 14 December 2026 - Dashboard stability and Matchcenter regression review

[Frankfurt QA Preview](https://sportclubevo-webapp-stage-lxdai0quo-mds-projects-462da62c.vercel.app/dashboard) at bc73a41ca762dd19a08e436913161334d73a9d89. Production unchanged. Synthetic tenant only. Performance target still open.

Dashboard checks active membership and effective permissions before granting capabilities, skipping role and group reads unused by these panels. The greeting streams separately. The grid reveals together so empty optional panels cannot move visible rows. This trades early partial rendering for stability. Finance overlaps timing and event reads. Matchcenter overlaps the schedule with teams, crest and facility reads. Omitted schedule inputs fall back to supplied matches, explicit empty lists stay empty, and unknown kickoffs show Zeit offen.

[54 browser loads](preview-pages-bc73a41ca.csv) in Chromium, protected requests with routing and browser cache disabled, no mobile CPU or network throttling. First per width and route then five repeats. All rendered, no horizontal overflow. Max CLS 0 vs 0.56 previously. LCP within 2500 ms on 41/54 vs 43/54 previously. No repeat met 1000 ms. Separate runs, no controlled cold instance or physical device evidence.

| Width | Route | First LCP ms | Repeat median | Repeat p75 | Worst repeat |
| --- | --- | ---: | ---: | ---: | ---: |
| 390 | /dashboard | 1348 | 2572 | 3040 | 9532 |
| 390 | /dashboard/finance | 1204 | 1504 | 1608 | 2728 |
| 390 | /dashboard/matchcenter | 1260 | 1412 | 1636 | 1688 |
| 1440 | /dashboard | 6552 | 2296 | 2884 | 2912 |
| 1440 | /dashboard/finance | 2524 | 1776 | 1828 | 2176 |
| 1440 | /dashboard/matchcenter | 1040 | 2004 | 2024 | 2616 |
| 3440 | /dashboard | 1912 | 1688 | 2328 | 3356 |
| 3440 | /dashboard/finance | 1932 | 1536 | 1688 | 3084 |
| 3440 | /dashboard/matchcenter | 3084 | 2056 | 2416 | 2580 |

[Separate diagnostic trace](preview-network-bc73a41ca.csv) includes request start and document end measured from navigation start. On the first desktop Dashboard request, 3008 ms preceded the request, first byte arrived at 3041 ms, document finished at 5292 ms and LCP was 7220 ms. Do not extrapolate this breakdown to the 9532 ms mobile outlier. Browser interception and concurrent local tests can affect these timings. Compare with native browser cache and request-correlated runtime traces before scoring.

651 scoped tests passed locally after updating date fixtures, German provider, server-only slots and checks for current tabs, readiness controls, result links and filters. Breadcrumb ownership checked in source. These tests do not verify a populated fixture or a write in Preview. Next verify the populated match workflow, measure cold initialization independently and profile the slowest Dashboard panel before release.

## 14 December 2026 · Loading and interaction roadmap

[Frankfurt Preview](https://sportclubevo-webapp-stage-euckpyc0h-mds-projects-462da62c.vercel.app/dashboard) · d5b2abe81 · synthetic tenant only. No promotion.

- Dashboard streams the greeting before the actor finishes loading. Widgets still await permission resolution.
- Finance reuses the tenant's local date, skips unused budget and forecast summaries in the workspace context and retains the decision model.
- Matchcenter can read season and match policy together. Only results request the designated team setting. The preparation panel imports the allocation helper directly. An experimental deferred panel broke immediate keyboard expansion and was removed. An acknowledged pitch selection survives a refresh until a different server snapshot arrives.

### Remaining work in order

1. Profile first document response and main-content paint in separate, fresh browser and application sessions. Check Dashboard greeting, Finance summaries and Matchcenter scripts before widening rollout.
2. Triage inherited Matchcenter failures against expected fixture dates, statuses, team filtering and interactions. Keep checks intact. Confirm pitch assignments on a populated synthetic season.
3. Recheck 1,000-member search, multi-team import and the 800-member fee run with representative data. Exercise cross-club access, payment reconciliation and the two-person supplier workflow.
4. Check navigation, scrolling and saves on physical mobile and desktop devices. Repeat mixed traffic, verify recovery and review the remaining module backlog before release.

### Verification

[54 authenticated Chromium observations](preview-pages-d5b2abe81.csv). One navigation plus five repeats per route at 390, 1440 and 3440 CSS pixels. Each page reached its expected route and finished rendering the checked content without a page error or horizontal overflow. One 390 px Dashboard observation had CLS 0.56. Record shift sources before assigning a cause. The browser intercepted requests for origin-scoped Preview access, which disables normal HTTP caching. No physical-device claim. The pages used a synthetic QA identity and a small dataset. Temporary access removed. No production changes.

| Page | First desktop LCP | Phone p75 repeat | Desktop p75 repeat | Ultrawide p75 repeat |
| --- | ---: | ---: | ---: | ---: |
| Dashboard | 5972 ms | 2132 ms | 1996 ms | 2820 ms |
| Finance | 3280 ms | 1868 ms | 2172 ms | 2304 ms |
| Matchcenter | 3104 ms | 2244 ms | 2048 ms | 2652 ms |

43 of 54 paints were within 2500 ms, zero of 45 repeats within 1000 ms under interception. Previous Preview 37b6d0060 first desktop Dashboard 6908 ms, Finance 2352 ms and Matchcenter 1052 ms. The order and environment varied, so an overall improvement is unproven. Matchcenter transferred 702621 bytes on first desktop load versus 715827 on the previous reverse-order sweep. Profile the slowest page using resource waterfalls and layout shift attribution, including a cache-enabled check. The 9.5 target is open.

Dashboard, Finance and Matchcenter suite comparison against 37b6d0060 found the same 60 failing test names among 651 (591 passing). MatchcenterDetail required a rerun in the main checkout due to import resolution in the archive. Includes timing, operational state, rescheduling, view model, overview and detail failures. All 24 focused preparation and responsive tests passed. Do not promote while the performance and regression review is open.


[Current SCE requests, evidence and blockers](SCE-BACKLOG.md)

This is the current page-by-page work plan alongside the [v1 product roadmap](01-roadmap.md). The order below is a recommendation for the quality review. It does not change the agreed product milestones.

## Club product catalogue · 13 December 2026

[Invoice products](../finance/CLUB-INVOICING.md) are available inside Positionen alongside per-member tariffs. Nine local invoice tests passed, including isolated Postgres checks for tenant boundaries, stale writes and changes to the product list. Browser fixtures at 320, 390 and 1024 px covered catalogue editing, removal and independent line pricing. A mocked submission included a camp supplement alongside one tariff for each of 800 synthetic members. Scoped types, lint and design governance passed. No shared migration, deployment or mail. Next verify the migrated catalogue across two authenticated clubs and a reopened invoice creator in Preview.

## Membership tariffs and background invoice runs · 13 December 2026

The [club billing workflow](../finance/CLUB-INVOICING.md) now supports multi-team tariffs under one membership fee. A desktop/mobile fixture with mocked submission grouped 300 Kinderfussball, 300 Junioren and 200 Senioren into CHF 150,000 at illustrative prices. Actual club pricing remains unset.

An independent opt-in PGlite run generated 800 synthetic invoice PDFs at CHF 220 with 800 distinct references, CHF 176,000 total and a simulated permission interruption after ten. Resume, replay of the first chunk, stop, isolation and payload cleanup passed. Local suite duration 475 seconds. This exercised the worker directly without hosted scheduling. Scoped type, lint and design checks passed. Apply the pending migration and verify cron delivery, real permissions, reopening after browser close and tenant branding in a deployment before live use. No shared data or mail changed.

## Single invoices and batches · 13 December 2026

[Invoice creator](../finance/CLUB-INVOICING.md) now separates the title from editable positions, calculates one invoice per selected contact and uses a quieter header. Local creator browser fixture passed at 320, 390, 768 and 1024 px. 36 invoice and Swiss QR tests passed. A local 800-person browser fixture at four widths removed a 100-member team, undid the change and reached 80 mocked requests containing 800 unique contacts. No real membership fees issued. Vercel access and a matching deployment are missing. Fresh synthetic club SCOR and QRR payloads and QR images passed SIX QR 2.3 after correcting the checksum edge case. See the linked invoice specification for reports. 102 focused tests passed. Next verify tenant settings and a branded PDF on Preview. Cross-bank checks remain separate.

## Club account and invoice branding · 13 December 2026

Added one shared [bank and invoice design form](../finance/CLUB-INVOICING.md) to Finance settings and invoices. Local Chromium fixture at 390, 768, 1024 and 1440 px covered validation, colour entry, review and a mocked save. Disposable database tests covered permissions, tenant boundaries and conflicting edits. Both branded QR reference variants decoded locally. Scoped TypeScript, lint and design governance passed. Next check real club crest delivery in authenticated Preview and validate both PDFs externally with SIX before release. No live account edits or mail.

## Club invoicing phase 2 · 13 December 2026

From `7cfaca9ac`, added [membership tariffs and itemised CHF invoices](../finance/CLUB-INVOICING.md). Fixed family reductions require explicit eligibility confirmation per person. Recalculate each invoice from current data before issuing and reject changed prices. No shared migration, live invoice or delivery.

Local verification included five focused tests with disposable PostgreSQL, scoped TypeScript, design governance, ESLint and Prisma schema validation. Checked 320, 390, 768 and 1024 px with mocked server actions. Four synthetic members totalled CHF 850 with two shirts each and one CHF 30 discount. Reviewed the CHF 190 itemised QR sample. Short review lists now show all recipients. Visual estimate 9.5/10 for the review example. Next check authenticated tariff editing and concurrent changes before rollout. Follow with reminder scheduling and delivery recovery.

## Club invoicing · 13 December 2026

Starting at `aa1f209ab`, replaced the demo with a tenant receivables workspace. [Research, product decisions, workflow and rollout checks](../finance/CLUB-INVOICING.md). Includes member batches, sponsors, manual payers, stored CHF QR PDFs, confirmed individual dispatch, reminders and manual settlement. The shared payment section now uses numeric amounts with the currency printed separately.

Local evidence only. 124 tests in 24 suites passed, scoped TypeScript, design governance and lint passed. Validated Prisma and generated the local client. Applied the migration in disposable PGlite only. Verified tenant separation, deduplicated membership and sponsor lookup, duplicate issue protection, provider uncertainty, settlement and QR data extracted from both account types. Reviewed the PDF and exercised a four-member example in Chromium at 320, 390, 768 and 1024 px with server commands mocked. Visual estimate 9.5/10 for the reviewed list, creation and confirmation layouts. No release sign-off.

Next verify real bank and sender configuration, external SIX validation of the updated shared slip, authenticated testing with approved test data and large-run performance. No live migration or email. Follow-up priorities are delivery recovery, reconciliation and partial payments.

## Inbox, recipient picker and populated documents · 12 December 2026

Local pass from `fa8e0573c`. Search the current team list by title, filename, uploader or file type. Hide document actions when management permission is lost. Clear pending picks on denied discovery and omit already committed recipients. Inbox selection and starring are locked during bulk actions. Participant and uploader data currently support initials only.

Local visual estimate 9.5/10 for the three reviewed component examples after correcting clipped names and mobile search height. Chromium at 320, 390, 768 and 1024 px had no horizontal overflow. Simulated permissions and local fixtures only. Scoped TypeScript, lint and design governance passed. 93/94 tests passed. BG-01R2 expects 583698df while the PNG in the starting checkout and local origin/STAGE hashes to 785536d9. Resolve the approved artwork before release. No change to that assertion or asset.

### Remaining review order

1. Finance and invoices including approvals, payment status, PDF branding and attachments.
2. Sponsoring including contracts and renewals.
3. Club development including meetings, agendas, decisions and tasks.
4. Website and InfoBoard including media, publishing and display.
5. Administration and release review including permissions and authenticated checks of earlier work.

## Communication, preferences and team documents · 12 December 2026

Local changes from `6d7b25cf0`. The registration composer shows the resolved name, initials and address. Its recipient contract has no photo field. Keep recipient permissions and resolution unchanged. Multiple dropped email attachments use the same validation and upload callback as the file picker. Team documents remain single-file. Reject a batch visibly and prevent duplicate submissions from nested drop zones.

Account preferences support German event search, counts and save feedback. Revert only the failed toggle on HTTP or network failure and retain previously saved choices. No change to notification delivery.

From f4d3bd763, expanded the 41 focused tests to 173 passing checks across 22 suites, including recipient resolution, attachment handling, permissions and team document services. Updated two stale upload adapter mocks. Storage and delivery were simulated. Scoped TypeScript, lint and design governance passed. Local Chromium examples at 320, 390, 768 and 1024 px showed no horizontal overflow. Visual estimate 9.5/10 for the recipient and attachment controls, preference sample and empty team upload view. Full authenticated workflows remain unscored. Next inspect the populated document list, inbox and recipient selection with limited permissions. No live email, upload or settings change.

## Training, Matchcenter and tournaments · 12 December 2026

Local work from `bedd552bf` on `codex/sce-dashboard-live-data`. Training series use the club crest. When more than 12 players are available, search the full player list, clear the query or expand and collapse the roster. Match squads and training use shared avatars with initials as fallback. On phones, show the fixture time or result above the two crests so team names have room. Keep the participating club distinct from the tournament organiser, including when the latter is unknown.

Local Chromium component review at 320, 390, 768 and 1024 px found no horizontal overflow. The initial 320 px fixture split Allschwil mid-word. The revised fixture shows both sample names intact. Visual estimates for the reviewed rows only (training 9.5, match 9.5, tournament 9.5 out of 10). Verified 48 focused tests, scoped TypeScript, changed-file lint and design governance.

Pending signed-in review of /dashboard/training, /dashboard/matchcenter and /dashboard/tournamentcenter with manager and read-only permissions. Check actual photos, opponent logos, long names, empty and error states and action menus. Local examples used fixture data and mocked controls. No live actions or owner sign-off.

## Teams, members and organisation · 12 December 2026

From `e5752a83f`, Teams supports multi-term search by team name, short code, age group, category or competition within the selected season. Registration actions require team management permission. Use the tenant crest and distinct compact team labels.

Members now lists actual PersonMembership records for the active club. Keep the tenant administration gate and require PEOPLE_VIEW before querying. Both the person and the membership must belong to that club. Count records, including ended memberships, rather than distinct people. Search names and membership numbers, filter by stored status and page through 30 results at a time. Photos fall back to initials. Open the canonical person profile for existing workflows. No new membership writes, admissions, dues or resignation workflows in this pass.

Organisation opens archive links in list view for managers and keeps the active list reachable from an empty archive. Use live manage permissions, compact mobile totals and available person photos in inspector and preview rows.

Local assessment of directory presentation is 9.5/10 for each reviewed list. Chromium used synthetic rows at 320, 390, 768 and 1024 px, with the local FC Allschwil crest and fallback states for Teams and Members. The 320 px organisation overflow was fixed. Ten suites passed 51 tests, including scoped access and paging with mocked data, after aligning two stale navigation expectations with the existing Documentation link. Scoped TypeScript, lint and design governance passed. Next verify real tenant crests, profile access, archive navigation and photos with signed-in read-only access. No deployment or shared data changes.

## Tasks, notifications and personal account · 12 December 2026

From `524833ebe`, show task filters as links with a current state, keep the type guide below the list, and distinguish an empty filter from a cleared inbox. Notification changes refresh the bell on success, expose failures and keep destinations reachable. Clearing the last unread row on a later page returns to the previous page. Profile edits show unsaved changes. Cancelling a password edit clears the fields and restores masking. Mismatched passwords stay local.

Local design review estimates 9.5/10 per reviewed surface for hierarchy, mobile fit, feedback and recovery. Chromium checked task inbox and notification list fixtures at 320/390/768/1024 px and account sections at 320/390/768/1024/1440 px. Account checks included draft retention, password masking and mismatch, invalid files, drag and drop, crop, retry and removal with stubbed requests. Five suites passed 40 tests plus scoped TypeScript, lint and design governance. No live writes or credential changes. After deployment, verify role-specific task counts, notification persistence and account presentation in an authenticated session. Keep live checks read-only.

## Authenticated navigation, dashboard and personal calendar · 12 December 2026

From `525d998fd`, keep the desktop text header compact and mark the active route with a copper edge. Mobile uses domain icons, full labels and safe-area spacing. A search from the domain list now reveals the matching modules. Clearing it restores the originating pane. An empty dashboard day offers a localized jump to the next occupied date in the loaded window and moves focus to that date. The personal month view uses a full-width phone filter, clearer selected dates, closer activity markers and separated desktop entries.

Local design assessment against layout, legibility, focus and task completion is 9.5/10 for each surface. Chromium exercised the shell at 320/390/768/1280 px, including mobile search, clear and Escape. Dashboard fixtures covered four scenarios at five widths. Calendar fixtures covered four widths with keyboard selection and six events. Navigation used sample permissions and stubbed identity services. Dashboard renders used a sample navigation row. Six suites passed 21 tests, plus scoped TypeScript, lint and design governance. The tenant dashboard redirected to login. Verify actual identity, role-specific links and real event density after deployment with an authenticated session. No shared changes.

## Icon studies and login artwork · 12 December 2026

On `codex/sce-dashboard-live-data` from `a783205ac`, compare [ten prototypes per product icon](../design/icon-studies.html) and the [rating method](../design/SCE-ICON-LIBRARY.md). The active library contains the 105 selected drawings. Local Chromium verified the catalogue, the winners filter and the login at nine widths. The desktop authentication background uses a static chalk play in the open margin. It stays hidden in forced colours, below 1024 px width or below 720 px height. Keep dense working surfaces clear. Signed-in visual sign-off is pending.

The [utility comparison](../design/utility-studies.html) adds 2,550 variants across 255 names. Local checks covered 61 focused tests, scoped TypeScript, design governance and mobile gallery layout. Lint retained one download navigation warning. The initial rounded estimates put 33 product selections and 68 utility names below 9.50.

Second pass from `9fef43a28` refined all 101. Product selections average 9.71 and all 105 display at least 9.50. Utility selections average 9.63 with 21 names below 9.50. Keep sparse controls recognizable and avoid adding ink solely to raise scores. Local Chromium checked dashboard fixtures and a sample navigation row at five widths, calendar expansion and keyboard navigation at four widths, and both galleries. Four focused tests passed. Next review the signed-in navigation and remaining controls in context before visual sign-off.

## Visual direction · 12 December 2026

Use the shared dark-to-light warm canvas across login, authenticated navigation and light pages. Use copper gradients for primary actions, sand gradients for summary panels and warm white for reading surfaces. Leave status colors, vector icons and avatars intact. Keep text on solid or low-contrast surfaces and check both ends of the gradient. For new pages reuse the shared shell and the `sce-gradient-panel` and `sce-gradient-paper` utilities in app/globals.css. Check narrow widths, focus, disabled states and forced colors. Avoid full dark panels.

Local visual review covered login at nine widths, four dashboard scenarios at five widths and organizer/read-only participant fixtures at three widths. The dashboard harness loads SCE fonts and checks the current two-column desktop grid. These are isolated renders. The shared CSS reaches additional pages whose individual layouts still need review.

## Meeting changes · 12 December 2026

From `a2068984e`, managers can approve the current proposal after comparing times. [Delivery and calendar notes](proposals/INVITATION-REPLIES.md) cover update notices and cancellations. Apply both additive migrations to an isolated test database before provider UAT. No shared data changed.

## Local work · Traktanden and [invitation replies](proposals/INVITATION-REPLIES.md)

On `codex/sce-dashboard-live-data` from `03e56b654`. Agenda owner photos, time planning and reply choices are implemented locally. Synthetic browser checks covered agenda at 320/390/920 px and reply and email at 320/390/720 px. Local Traktanden visual assessment 9.5/10. Mocked tests cover actor binding, stale starts, revisions, sports responses and Zurich time changes. Next verify the nullable migration on an isolated database, then signed-out return and organizer review with authorized inboxes. No live writes or visual sign-off.

## Meeting organizer follow-up · 12 December 2026

From `969dd84cc`, added response filters, proposal comparison and a confirmed reminder for outstanding invitations. Local browser fixtures exercised manager and read-only layouts at 320, 390 and 920 px. See [eligibility and delivery decisions](proposals/INVITATION-REPLIES.md). Next verify receipt persistence and repeat suppression on an isolated database.

## Active roadmap · 12 December 2026

Local feature baseline `8db639509`. The inventory covers 302 page files including 25 redirects, 237 authenticated renderable pages and 40 public pages. The visual matrix covers 230 authenticated pages. All 230 passed its automated criteria, with manual evidence pending in that matrix. The older lifecycle registry separately marks three verified. Neither count is a product quality rating.

| Priority | Work | Acceptance evidence |
| --- | --- | --- |
| 1 | Personal month calendar 9.5/10 locally and provider chooser 9/10 | Long team names and times remain intelligible at tablet widths. Verify the full event and return path, keyboard use and calendar import. |
| 2 | Invitations and club mail, locally 9.5/10 for invitation layout | Check Outlook, Gmail and Apple Mail with an authorized fixture. Verify the club, sender, four choices, signed-out return and correct time. No live sends authorized. |
| 3 | Account, dashboard, login and tasks | Compare signed-in desktop and mobile with local fixtures, including restricted and empty states. Keep STAGE read-only. |
| 4 | Remaining workspaces and public pages | Follow the sequence below. Record evidence per route and role before marking completion. |

Regenerated the registry for the calendar-event and event-invitations endpoints. Normalized Windows line endings in the workflow test. All 44 route checks passed in ten suites. No deployment or owner acceptance.

### Calendar tablet and meeting follow-up · 12 December 2026

Based on b85d0eae9. Month rows adapt to their own content. Compact fixtures preserve both crests and allow two lines per team. The day agenda shows full names and time ranges even for a single event. The invitation panel now explains that adding participants is silent until the organizer confirms sending.

Local sample rating 9 to 9.5/10 for the grid and day agenda. Checked 320, 390, 640, 768, 1024 and 1280 px in Chromium with synthetic records. Checked long names, no horizontal overflow, stable row height on opening, Escape with focus return and arrow navigation. Detail navigation mocked. 28 tests in six suites, scoped TypeScript, changed-file lint and design governance passed. Next review meeting participant status, permissions and return from detail with signed-in data. External calendar acceptance and client inbox verification remain open.

### Sitzungen · Participant list and attendance · 12 December 2026

Local work based on 4b218d27e. The roster now shows German status labels, totals and named controls. The create response supplies the saved row and removes the second request. Meeting task lists combine the latest server snapshot with locally created tasks without a synchronization effect.

Isolated Chromium roster review with synthetic people and mocked requests at 320, 390 and 920 px, manager and read-only. Visual estimate 7.5 to 9.5/10 for the roster. A failed create retained the role and selection, retry added one row and the status update succeeded without an email request. 54 tests in 10 suites passed, along with scoped TypeScript, changed-file lint and design governance. No deployment, live writes or owner acceptance. Next inspect the full agenda → decision → task → minutes workflow including reopening the meeting and linked tasks.

## Person avatars · 12 December 2026

Owner decision: always pair a person's name in SCE identity displays with a circular avatar. Use [PersonAvatar](../../components/shared/PersonAvatar.tsx) with the authorized profile image. Show initials for name-only records and failed images. The adjacent name remains the accessible label. Preserve person identity and photo across search, selection, saving and reopening. Use existing tenant-scoped queries and batch reads, never a name match. Do not copy portrait URLs into historical meeting records.

This pass covers the shared admin avatar, person and assignee pickers, roster and meeting owners, minutes on screen, team and match lists, task assignments, registration controls, and tenant access views. Printed minutes retain their text layout. Verify additional custom displays during each route review. Club switching and complete signed-in coverage remain pending.

Local roster review at 320, 390 and 920 px with synthetic identities and mocked requests. Verified search, selection, failed save, retry, attendance changes, missing and failed portraits. Visual estimate 9.5/10 for the reviewed roster. 126 tests passed across 33 suites. Scoped TypeScript, changed-file ESLint and design governance passed. Also fixed delayed search focus stealing keyboard selection, updated an outdated meeting test fixture and made minutes section numbering deterministic. No deployment or live writes.

## Released to STAGE

[Personal account](PERSONAL-ACCOUNT.md) · [STAGE page](https://fcallschwil.sportclubevo.com/dashboard/account) · [commit d4eae0cfc](https://github.com/Clipse078/sportclubevo-webapp/commit/d4eae0cfc7990f956023edb6b2acc0d8378a77cc) · [Vercel deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/DhUpgEyoCA1mzLZxCPEngYY6Xq4c)

- Account-only release based on STAGE f1e342dc8. Profile photo, shared portrait, login email, password and preference changes shipped. Separate icon, invoice, branding and dashboard work remains on codex/sce-personal-dashboard.
- Prisma applied only 20261212140000_login_email_challenge to the verified STAGE endpoint. Status returned up to date. The five-column table was empty after creation. Historical database-only migrations were left untouched.
- 72 focused tests passed on the release. Design and route checks passed. A local PGlite test used the migration, real Prisma and account routes with a synthetic session and captured email. It checked wrong codes, confirmation, replay, password rotation, old credentials, reset cleanup and two audit records.
- Vercel Ready. The assigned domain returned a healthy database check. GET on the three account mutation endpoints returned 405. Signed-out Chromium redirected to login at 390 and 1280 px with no horizontal overflow.
- Live verification stays read-only. No test sign-in, delivery to real inboxes, credential changes or photo writes were performed. No owner sign-off recorded.

## Warm light design and DASH-01 · 12 December 2026

Local branch `codex/sce-dashboard-live-data` starts at 2b278771d on the account release. The reference is [SportClubEvo](https://www.sportclubevo.com/en-GB). The owner's request for less dark color takes precedence over the site's navy navigation and feature bands. Use light chrome, the site's sand gradient stops (#f7f3ed, #f0e9df, #ebe3d6), white content surfaces, copper (#a35f28) actions, Inter body copy and Barlow Semi Condensed headings. Keep enough contrast in text, controls and status indicators.

The light theme now defaults on. An explicit `SCE_WHITE_EDITION=0` retains the legacy dark shell. No environment was changed. The shared app layout covers 258 authenticated page files, including redirects. Login, recovery and password reset share AuthShell. Preview, public tournament and finance share pages use the warm canvas too. Kiosk displays and printed documents have separate layouts. Shared styles do not establish visual acceptance for every route.

DASH-01 now uses the streaming command center. The date strip filters the existing permission-scoped feed across 14 tenant-local dates with seven visible at a time. All shows the complete loaded feed. Task links, quick-access customization and permission-aware creation stay in their existing modules. Activity and news start expanded. The linked account portrait remains available.

Local verification used synthetic data. Login covered nine widths from 320 to 1920 px and a rejected mock sign-in. Dashboard covered 320, 390, 768, 1280 and 1440 px with normal, restricted, long-title and partial data. No document overflow was detected. The dashboard fixture substituted server results and omitted the navigation shell and populated agenda detail rows. Component tests covered date navigation, empty days, limits, reset and full-feed access. Visual estimates are 9.5/10 for login and 9/10 for dashboard. The next review needs populated days, real shortcut icons, navigation and light backgrounds in dense views.

No deployment, live sign-in, credentials, email delivery or shared data changes. Verify signed-in layouts read-only on the matching revision. Record owner acceptance separately.

150 tests passed across 33 focused files. Focused TypeScript, design governance and changed-file lint passed. Full build and signed-in acceptance remain open.

### DASH-01 populated agenda follow-up · 12 December 2026

On top of 38746b240, the selected day uses one date heading and divided events. The full feed keeps its date tiles. Canonical cards inherit club formatting. Match names have the full row and narrow containers stack crests above names. The time appears once. Score presentation remains in the center. Shortcuts use two columns from 380 px. An activity-only panel has one heading.

Local review used the actual training, match, meeting, navigation icon and activity components with synthetic data, fallback initials and mocked detail navigation. The initial 390 px match wrapped names one letter at a time. After two refinements both clubs fit at 320 and 390 px. No document overflow across five widths from 320 to 1440 px in normal, long, restricted and partial fixtures. Local visual estimate 9.5/10 for the reviewed content. 117 focused tests passed across 25 files including the club timezone, date tile and kickoff regressions. Focused TypeScript, changed-file lint and design governance passed.

Pending signed-in review of the complete shell, actual crests, permitted actions, event detail and return navigation. No deployment or owner acceptance. Next check the personal account against this light theme, then calendar and task continuity.

### Account, calendar handoff, personal inbox and copper icons · 12 December 2026

The warm SCE palette and [Tulip Digital vector library](../design/SCE-ICON-LIBRARY.md) are complementary. Keep Tulip artwork on matching domain concepts, copper vectors on SCE extensions and contextual colours for disabled, destructive and status controls. The catalogue was rebuilt from this branch.

- Account groups the club portrait, photo drop zone and login contacts. Settings retain the existing profile, security and messaging flows. Narrow screens put channel labels beneath each category. Local visual estimate 9.5/10 for the profile.
- The dashboard calendar link carries the selected tenant-local month and day through Mein Programm. The calendar only accepts days inside its month. Month changes reset stale selections. Phones use the shared indicator grid and selected-day agenda instead of clipped labels. The active source filter has a readable warm background.
- Personal tasks use the shared icon library, taller filters and wrapping titles. Calendar and inbox component previews are provisional. Review real busy days, completed tasks, deep links and return navigation in a signed-in session before module acceptance.
- Local fixtures covered profile editing, drag and drop, retry, cancellation, removal and unlinked accounts at five viewport widths. Calendar and task samples rendered at 320, 390 and 1280 px. No real uploads, messages or credential changes. The combined test run passed 213 of 214 with one timeout. The isolated geometry suite then passed 7 of 7. The final targeted rerun passed 23 tests including mobile selection. Focused TypeScript, lint and design governance passed.
- No deployment or live sign-off. Next verify task detail and return navigation, plus the permission-aware controls in an authenticated app shell.

### Task returns and mobile detail · 12 December 2026

- From Dashboard, Meine Aufgaben or the personal month calendar, open a task and return to the source. Preserve the inbox filter or the calendar month, selected task day and filters. Carry the return destination through parent and subtask links. Accept only canonical personal queries and existing safe internal paths.
- Local review on codex/sce-dashboard-live-data, based on ceacc8d0a. Mobile header and controls scored 7/10 before (the status covered the title at 320 px) and 9.5/10 after separating the title and improving action targets and keyboard focus. Warm surfaces and copper vector controls retained.
- 67 tests across 11 files passed, plus focused TypeScript, lint and design governance. Isolated browser review at 320, 390 and 1280 px used synthetic permissions, stubbed completion and a simplified modal shell. Checked action visibility and Escape focus return. Auxiliary panels and persistence remain outside that evidence.
- Next check the signed-in routes read-only with limited access and real calendar data, including browser Back and direct links. Live completion and owner sign-off remain open.

### Personal calendar · 12 December 2026

- On /dashboard/mein-programm in month view, desktop and tablet users can reveal and collapse the rest of a busy day's filtered events. Keep the date selector, overflow button and detail links separately focusable. Mobile retains the full daily agenda. Larger labels and times also apply to shared programme tiles.
- Local review on codex/sce-dashboard-live-data based on bd03eae0e. Busy-day access rated 6/10 before (two of six reachable on desktop) and 9.5/10 after. Chromium samples at 320, 390, 768 and 1280 px checked the last link, date arrows, Enter on overflow where present and horizontal fit. Long titles still truncate on tablets. Sample links used stand-ins for navigation and the activity detail integration.
- 170 tests in 26 files passed, including team visibility, calendar and task regressions. Focused TypeScript, lint and design governance passed. Signed-in STAGE review and owner acceptance remain open. Next check long titles and real mixed event types, then People and Teams.

### Tenant branding and calendar redesign · 12 December 2026

- Personal month view on codex/sce-dashboard-live-data, based on 2f23f1729. Prior busy-day score covered access only. Visual review of the expanded grid scored 5.5/10. Revised local sample scored 8.5/10. Long names can still truncate on tablet and real mixed schedules need signed-in review.
- Use the active tenant's cached crest and name in the header. Respect activity ownership, home/away order and tournament organiser when supplied. Use domain icons for missing artwork and tasks, with ClubCrest fallback on image errors.
- Desktop previews three entries and tablet two. Overflow opens a daily dialog without stretching the week. Mobile retains the selected day below the month.
- Chromium at 320, 390, 768 and 1280 px with local FC Allschwil artwork and sample training sessions checked event access, keyboard movement, Escape and grid stability. Routing and detail links were simulated. 14 focused tests passed including crest order, task neutrality and broken artwork. Focused TypeScript, lint and design governance passed. The broader run was interrupted.
- Pending signed-in read-only review of real matches, tournaments, long names, club switching and activity detail return. No deployment or owner acceptance.

### Mixed events and calendar export research · 12 December 2026

- Based on b22ed21a3. Mixed fixture review at 320, 390, 768 and 1280 px exposed clipped time ranges and a repeated opponent. Compact cells show kick-off, both teams in fixture order and larger time labels. Full times remain in the accessible name and agenda. Mobile removes duplicated club titles.
- Subjective local rating 8.5 to 9/10. Long tablet labels can still truncate. Synthetic sample only, including an away match with missing host artwork. Activity detail navigation was simulated. 114 tests in 17 files, focused TypeScript, lint and design governance passed. Live acceptance remains open.
- [Add to calendar](proposals/CALENDAR-EXPORT.md) · 12 December 2026. The owner chose a single event action, **Zum Kalender hinzufügen**. Keep file handling behind provider choices and subscriptions separate. Implemented locally in 531044ece. Provider acceptance remains open.

### Add to calendar · 12 December 2026

- Based on e6c3f12b8. One provider chooser for training, matches, tournaments, meetings and club events. Match previews show both crests, using existing club and opponent records. Restored a semantic heading in the training detail.
- 58 tests in 8 files passed, scoped TypeScript and design governance passed. Lint had eight existing unused code warnings in SceTrainingCard. Four Chromium widths checked the local Allschwil and Therwil sample, both crests, keyboard dismissal and a simulated download. Chooser review 9/10, pending real club data, independent file import and provider acceptance. No external writes. Invitation emails followed in f9ad3b28f.

## 2026-12-12 · Branded event invitations

Local branch `codex/sce-dashboard-live-data` builds on `531044ece`. Organizers preview and confirm a separate invitation send from meeting participants or the participation editor. See [calendar decisions](proposals/CALENDAR-EXPORT.md). The email includes club identity and both available match crests.

Local verification passed 42 tests in eight suites with mocked delivery, scoped TypeScript, changed-file ESLint and design-system governance. Meeting and match HTML reviewed at 320, 390 and 720 px. Provisional visual rating 9/10. No live mail or deployment. Next check with an approved test inbox and a deployed revision, including signed-out return, Outlook desktop and Apple Mail rendering, time zone and duplicate prevention. Manual acceptance pending.

### Sender identity and email review

Show the sending account's active club profile, with the account name as fallback and a neutral invitation if no human name is available. Use the trusted SCE profile photo or initials and retain the club name and crest or both match identities. Keep the sender name in plain text and HTML independently of image loading.

Local Chromium review reached 9.5/10 for layout. Tested 18 combinations covering meetings and matches at 320, 390 and 720 px with a synthetic avatar, initials and images plus embedded styles removed. Checked five link targets against plain text, minimum 44 px link height and horizontal overflow. The focused workflow run passed 43 tests and the overlapping email run passed 33. Scoped TypeScript, lint and design checks passed. Actual Outlook, Gmail and Apple Mail rendering remains unverified pending test inbox access or client captures. No mail sent.

### Shared email header

For club mail, place the SCE wordmark left and the escaped club name with the tenant crest right. In the body keep the invitation sender and any match identities. Use the same header in membership invitations, notifications, registration and club messages, billing correspondence and invoices. Keep Tulip Digital on invoices. Account-wide recovery and login have no reliable tenant. Do not guess a club for them or for ambiguous billing links.

Verified locally with 60 passing tests across 14 suites, scoped TypeScript, lint and design governance. Reviewed the event layouts in Chromium including a 320 px phone. Client inbox rendering and delivery are still pending.

## Next review sequence

| Order | Scope | Exit criteria |
| --- | --- | --- |
| 1 | Account acceptance | Inspect the signed-in profile, avatar, security forms and notification controls without saving. Track real delivery, session renewal, club switching and persistence separately until a dedicated test is authorized. |
| 2 | Personal dashboard | Compare the actual STAGE page against DASH-01. Keep the updated dashboard and sidebar checks passing. Check day navigation, priorities, tasks and shortcuts with limited permissions, empty data and long names. |
| 3 | Shared design and branding | Reconcile the outstanding feature branch against the account release. Check icons, sign-in and recovery, branded emails, invoices and blue favicon independently. Preserve accessibility and existing sign-in behavior. |
| 4 | Calendar and tasks | Review daily planning and task completion from the dashboard through detail and back. Verify filtering, date context and keyboard use. |
| 5 | Remaining modules | Work through planning, people and teams, communication, documents, finance, sponsoring, club development, website, InfoBoard and administration against the route inventory. Follow the v1 roadmap for feature delivery. |

## Definition of done

Verify each workflow functionally as well as visually. Reproduce failures, implement in-scope fixes, add regression coverage and retest. Distinguish simulated actions from confirmed persistence or delivery. Keep live checks read-only unless separately authorised. Record each route, role, environment and revision. Inspect desktop and mobile, loading, empty, error and permission states. Score usability, visual hierarchy, accessibility and workflow completion before and after each change. Aim for at least 9.5/10 with evidence. Separate local ratings, automated tests, deployment status and owner approval. A successful build alone leaves acceptance open.

### Finance · 2026-12-13 · local work

1. Club banking, branded QR invoices and line items implemented locally.
2. Batch selection, membership pricing and background invoice runs implemented locally.
3. Added balance filters, eligible reminders, history and reviewed statement matching. Local evidence includes nine invoice tests with synthetic transactions, scoped type checks, design rules and desktop/mobile browser fixtures. See [club invoicing](../finance/CLUB-INVOICING.md).
4. Next verify migrations and access in isolated Preview, then check anonymised bank files, 800-member UX, approved test inboxes and club sign-off before rollout.
5. Proposed separately: partial payments, credits and bank connectivity. No deployment or manual acceptance recorded for this change.

### Finance overview · 2026-12-13 · local

Updated /dashboard/finance separately from the invoice register. The approved budget and forecast share a zero baseline for result, income or expenses. Actual results retain their own reporting cutoff. Compare favourable and unfavourable drivers by absolute change on a shared scale. Show timing coverage as a ring only for a reported ratio. Keep authorised links and the existing event timeline. No new financial calculations or data writes.

Local checks: 212 tests across 22 suites, scoped TypeScript, lint and design checks. Chromium with synthetic data at 320, 390, 768 and 1280 px covered all three measures, an opposite-sign result and hidden budget. Next check authenticated Preview with club data and permissions, including populated event timelines. Live verification and sign-off pending.

### Finance overview charts · 2026-12-13

Select a month to inspect posted income, expenses and result. Compare the equivalent period only if one tenant year matches the prior dates and has entries. Gaps mean no postings. The latest partial month uses the dashboard cutoff. One optional previous-year read supplements existing authorised figures. Expand reporting groups for account shares and spending against the approved annual budget. These are accounting groups, not department allocations.

The forecast breakdown includes only definite future movements contained in a single month. Overallocated schedules suppress this breakdown. A bank balance projection still requires verified opening balances and the separate FIN-09 workflow.

Local checks: 215 passing tests, scoped TypeScript, ESLint, design checks and synthetic browser fixtures at 320, 390, 768 and 1280 px. Verified monthly selection, category expansion, over-budget display and hidden actuals. Next: validate populated schedules and aligned real fiscal periods with read-only Preview data. No deployment or live sign-off.

### Finance workspaces and bank connections · 2026-12-13 · local

The six Finance workspaces now share overview navigation and interactive breakdowns using their current snapshots. Structure groups active accounts. Reports switch among authorised measures and open account investigation. Budget and forecast charts follow current draft values. Actuals use the selected period. Commitments reuse the currency aggregation for active counts, skip two redundant detail reads and link counts to status filters or the approval inbox. Existing editors and approval boundaries stay in their own workspaces.

[Club banking](../finance/CLUB-BANKING.md) documents the bexio comparison and the gated SIX adapter. No live bank access or shared migrations. Local suite after chart integration passed 1,590 tests. Final targeted rerun passed 240 tests including two simulated bank providers and a disposable database. Scoped types, lint, design checks, desktop and mobile component fixtures passed. These are component checks, not authenticated end-to-end or production validation. Next validate all six routes in Preview with real role restrictions and complete SIX QA before enabling a bank.

### 13 December 2026 · Shared receivables

[Receivables reuse under evaluation](../finance/CLUB-INVOICING.md#shared-receivables-roadmap) for SCE clubs and potential Tulip Digital Admin use. No cross-product integration authorised. [Pilot](../finance/BLINK-PILOT.md) now targets FC Allschwil / Raiffeisen and Tulip Digital / UBS. Synthetic two-issuer reconciliation and reminder suppression passed locally. Defer cross-product extraction pending a second consumer. SIX eligibility and bank access pending.

[Finance display review](../finance/FINANCE-DISPLAY-REVIEW.md) recommends prioritising the editable tree in Finanzstruktur. Validate before rating a redesign.

13 December 2026 · [Finance navigation and comparison](../finance/FINANCE-DISPLAY-REVIEW.md#first-implementation--13-december-2026). 36 focused tests passed. Changed-file TypeScript diagnostics clean across 25 files. Full project exceeded 6 GB heap. Standalone planning preview reviewed at 1180 and 390 px. Authenticated QA pending.

13 December 2026 · [Seven-tab review](../finance/FINANCE-DISPLAY-REVIEW.md#seven-tab-review--13-december-2026). Local components and targeted tests passed. Authenticated desktop and phone checks pending. No live bank connection.

13 December 2026 · [Central onboarding](../finance/CLUB-BANKING.md#central-onboarding--13-december-2026) prepared locally. 16 focused tests passed, 15 TypeScript files clean. Next: isolated migration and authenticated pilot QA, then confirm provider route with Raiffeisen. [Supplier ledger proposal](../finance/CLUB-INVOICING.md#open-proposal--supplier-and-customer-records--13-december-2026) remains open.

### Finance · 13 December 2026 · local
[Customer and supplier registers](../finance/CLUB-INVOICING.md) and monthly comparison colours implemented. Green means favourable including lower expense, red means unfavourable or negative prior result. Local Chrome fixtures at 320/390/1180 px exercised navigation, search, approval filter, contact and invoice forms, payment entry, simulated save failures and computed colours. Targeted TypeScript passed before final polish. Wider run 255/256 with one database timeout, isolated invoicing rerun 16/16 passed. Next verify migration, permissions and persistence across sessions with two test users in isolated Preview. Then link supplier bills to commitments and actuals without double counting. Bank pilot remains separate. No live data or deployment.

13 December 2026 · [Period controls and research](../finance/FINANCE-DISPLAY-REVIEW.md#time-range-selectors--13-december-2026). Both registers prioritise the earliest open due date, with filter reset and overdue cues. Local synthetic approval simulation, register navigation and period changes passed at 320/390/1180 px. 22 focused tests passed, final five changed TS files clean. Vercel access denied, branch local only. Next verify isolated migration and persistence in two authorised Preview sessions. No shared data changed.

13 December 2026 · [Finance periods and season roadmap](../finance/FINANCE-PERIOD-ROADMAP.md). Dynamic club season, month controls, separate annual context and date filters implemented locally. 340 tests passed. Next verify the linked season and two authorised users on an isolated Preview.

## Training moves · 13 December 2026

Local component review at 320, 390, 1440 and 3440 px. Second pass added pinned original time, grouped history controls and status badges. Visual estimate 9/10 for fixtures. Target 9.5 pending signed-in workflow, large queue review and measured server response. Scoped type and lint checks clean. See SCE-BACKLOG.md.

Training moves · 794ad3a34 authenticated Preview at 320, 390, 1440 and 3440 px, 9/10 visual assessment. See [results and gaps](SCE-BACKLOG.md#training-rescheduling--isolated-preview--13-december-2026).

Clock entry · 3d711389c · 9.5/10 visual estimate for the tested training clock controls. Cold page performance still needs review. See [Preview evidence](SCE-BACKLOG.md#clock-preview-verification--13-december-2026).

Pitch and venue selector · 9.5/10 local visual estimate for the light component fixture only. See [results](SCE-BACKLOG.md#pitch-and-venue-selection--13-december-2026).

Pitch controls · c6934aef8 · signed-in training Preview reviewed. Visual estimate 9.5/10 for icons, 9/10 for the narrowest layout. See [evidence](SCE-BACKLOG.md#pitch-preview-verification--13-december-2026).

Pitch and venue controls · 7a3208a42 · 9.5/10 visual review for the tested training controls including 320 px. See [Preview results and first-load issue](SCE-BACKLOG.md#narrow-training-layout--13-december-2026).

Training performance · b6d17cea7 · warm HTML responses improved in the paired QA sample. Cold navigation still below target. See [timings and scope](SCE-BACKLOG.md#training-performance--13-december-2026).


## Clubcorner source preview — 14 December 2026

Route /dashboard/mitglieder?import=1 → Clubcorner-Dateien, authorised import administrators. New two-file upload and paginated source review implemented inside the existing importer, with current tenant/SFV seasonal mapping, person avatars, role totals and no write action. Reuses MemberUpload panel/tokens; team labels uppercase italic. CI and Vercel verification for this increment pending. Twenty-seven earlier core/planning checks remain green; new action/privacy/mapping/UI interaction tests added but not yet run.

Visual, UX, performance and overall scores: Unverified (target ≥9.5 independently). No screenshot, actual browser layout check or owner acceptance. Test 320/390/768/1180/1600 and ultrawide widths, keyboard/file errors/loading/empty/populated/permission denial, long names and pagination once the matching Preview is ready. Source namespace, explicit mapping and execution remain incomplete. No real imports or shared migrations.


## Clubcorner team-review controls — 14 December 2026

Baseline c864f66 has green Clubcorner/route/design-system CI and Vercel deployment AHG1YVjyM8pkiuBK2gt3z6Dsgoo3. Browser navigation reached the preview sign-in page, not the authenticated importer. New explicit team dropdowns, stale-preview feedback, reset, pagination with choices and server revalidation implemented; current revision awaits CI/build. Local 34 native checks passed, including 7 mapping cases. Rendered inspection and four quality scores remain Unverified. Sign-in is needed to inspect actual mobile/desktop/ultrawide states; no manual UAT acceptance recorded.


### Member importer — authenticated review and detail mapping increment (14 December 2026)
Authenticated feature preview at 8b2fc19: 53 synthetic members/players, three team mappings, dirty feedback/recheck reducing review rows from 53 to 6, page 2 of 2, invalid source recovery and reset after file changes. Screenshots/DOM width checks at 320x900, 390x844, 768x1024, 1440x1000 and 3440x1440 showed no horizontal overflow. No records were written; synthetic upload fixtures were removed.

Deployed f8240e0: visually checked generic CSV and Clubcorner views signed in at desktop 2179px width. Both inherit the shared fixed tactics background. Its full requested responsive matrix remains outstanding.

Current detail mapping increment: explicit membership category and entry-date controls, bounded existing guardian search/selection, source slot preservation, fresh tenant validation and visible existing-record conflicts. 44 native checks passed, including seven new metadata/planning cases. New UI/action/snapshot/projection tests and build await CI. The new controls have not yet been reviewed on a deployed revision. No measured performance score or final >=9.5 quality acceptance is claimed. Continue with deployed responsive review, remaining access/state matrix and documented performance measurement.


### Member import — build failure correction and new review controls
Revision f2dc20f passed import and governance CI but failed Vercel TypeScript at ClubcornerDetailReview.tsx:35 (TS2367). Diagnosis came from the authenticated Vercel build page; connector log access remained denied for the team. Corrected the empty-membership array branch and added rendered importer components to the dedicated typecheck.

New guardian creation drafts and explicit staff/function choices are implemented with 54 local native checks passing. Added UI validation/metadata tests, projection and active-unit snapshot tests, and actual database tests for shared guardian creation, late-error rollback and replay. These checks and deployment remain pending for this increment. New controls have not yet been reviewed in a deployed browser or measured for performance; final 9.5 gates remain unverified.


### Member import — final confirmation increment
Baseline 15871df preview build succeeded, 40 Vitest import tests and actual PostgreSQL checks passed. Dedicated component typecheck needed types/next-auth.d.ts; included that existing augmentation.

Implemented final review counts, approval checkbox, stale-review reset, disabled/unavailable execution and committed/replayed success. Changes to files, mappings or contact drafts clear approval; final requests reauthorize and validate the complete graph. Scope notice identifies additional export contact/address fields not yet synchronized. Acceptance-only execution is gated by explicit tenant/source/database binding; no live binding was configured.

65 native checks passed locally. Public action, UI and full CSV confirmation/database tests are added for CI. New screens have not yet been inspected on a deployed revision or performance-measured. CI/build and responsive/accessibility state matrix remain pending; all final >=9.5 quality/performance gates remain unverified.


### Member import — contact sources and history increment
Baseline 1003f63 database CSV confirmation, replay and rollback checks passed; 42 Vitest cases passed but the new action suite failed its hoisted mock declaration. Fixed that test setup.

Implemented explicit contact fill policy and protected contact-source versions. The shared schema uses region and free-form international address/postal values; source-specific canton naming stays in the adapter. Source values from both exports remain labelled rather than overwriting manual profile fields. The person contact workspace loads extra sources only on demand and hides stale results on person/permission changes. History uses the shared date tile, tenant time zone, 24-hour timestamps and count-only records. It includes empty, unavailable, denied, loading and legacy-summary states.

72 native cases passed. Added Vitest action/UI privacy cases, real database contact fill/preservation/rollback/tenant FK cases and exact additive DDL verification. New CI/build, responsive rendering and measured performance remain pending. No new >=9.5 acceptance is claimed. No real import, shared migration or production release was performed.


### Member import — null timezone and canonical approval fixes
At 247c7ac, all 53 import UI/action tests and actual contact migration/graph PostgreSQL exercises passed. Dedicated typecheck reported two string|null timezone boundary errors; design governance reported a raw approval checkbox. Added UTC fallback for unset timezone, canonical SwitchToggle approval and nullable-timezone fixtures. The import-card rule preserves the DS switch thumb's size. Full CI/build verification is pending. Local whole-governance execution could not load clsx because the snapshot has no installed dependencies. New deployed/rendered quality and performance remain unverified.


### Verified baseline 49d4bd3 and consent-core scope
Import CI, route/design governance and Vercel passed after nullable-timezone and canonical-approval corrections. This confirms automated checks, not deployed visual or performance acceptance.

Added a non-visual consent decision core with twelve passing native cases. Public forms, guardian verification, persistence, media dashboard, accessibility/rendered states and delivery are still planned. No legal-compliance or >=9.5 quality score is claimed. Original-source CSV figures remain unverified because local download was blocked by DNS.


### Consent form component — acceptance pending
- Revision: current feature/clubcorner-consent package; prior 3c0da6f CI green. New component not exposed by a public route.
- Frequent task: answer independent media purposes for one verified subject, review, then save. Compared with a bulk switch, explicit radio choices avoid preselection and retain an independent sponsor purpose.
- Implemented: shared white-paper primitives, avatar/name pairing only after verification, exact approved wording, 44px+ controls, keyboard-native radio groups, progress/review, expired/denied/retry/saved states, session-change draft isolation and withdrawal-only mode.
- Added eleven DOM interaction cases, pending CI. Local pure answer checks pass.
- No deployed screenshot, rendered width evidence, keyboard/zoom check or loading/interaction measurement obtained. Visual/UX/performance/overall scores: Unverified.
- Required later: tenant logo/public shell and verified form route; widths 320/390/768/1180/1600/2560/3440/5120, long text/name, radio keyboard navigation, zoom/focus, image fallback, slow retry, expiry/race and realistic request timings. Do not treat DOM tests as visual acceptance.


### Public verification-code handoff safety — 20 December 2026
- On STAGE d50d605f, reproduced stale recipient handoff after the code preparation commit using a fake delivery callback. The fix adds a fresh bounded relational read transaction before the callback; stale bindings, revoked or shortened links, invalidated codes and read failure reject generically. 12/12 local native tests pass; disposable PostgreSQL integration added. CI and exact Preview pending.
- Node 24.24.0 local mock-only comparison (500 alternating samples per revision after 50 warm-ups): baseline/candidate median 0.025/0.032 ms, p95 0.153/0.240 ms, max 8.918/5.260 ms; two/three transaction calls per normal issue. Not hosted SQL, network, provider or UI latency; no performance or release score claimed. No external handoff atomicity guarantee; verification still checks current binding.
- No UI change, no data access, credentials or actual delivery. Existing visual scores unchanged. Recheck isolated combined hosted form/withdrawal/receipt and retry performance separately before release, with approved access only.

### Consent synthetic preview route
- Added /sce-preview/consent for normal, review/save, withdrawal, verification-required, expired and retry states. All people/wording are fictional; no real saving or mail.
- Reused warm/tactics layout, shared Card/Button/PersonAvatar and corrected title font to --font-display from the root layout.
- Two preview DOM cases added, pending CI. Public HTTP native checks pass; generated route-governance check passes locally.
- No actual deployed screenshot or width/keyboard/performance measurement obtained. All visual/UX/performance/overall ratings remain Unverified. Use the existing required width matrix for the next rendered review.

### Returning mailbox authority assessment — 20 December 2026
- Red reproduction on STAGE d50d605f confirmed an earlier approval could survive a changed recipient. Verified mailbox hashes and exact historical/current challenge evidence now bind reuse to the reviewed address. Normal resend to the same address is allowed; a different address, missing evidence, incompatible secret version, expired or invalidated current session stays held. No new authority or consent is granted by the comparison.
- Local 16/16 native tests; disposable PostgreSQL integration added. Node 24.24.0 mock-only 500 alternating samples per revision, after 50 warmups: returning p95 0.0146→0.0264 ms (1→2 bounded delegate reads), unreviewed 0.0012→0.0023 ms (1 read unchanged). No hosted SQL/network timings, no visual changes or newly claimed scores. CI and exact-head Preview metadata pending; do not revive revoked QA access.

## Dashboard performance · 14 December 2026 · Preview only

[Frankfurt Preview ed1a2d27d](https://sportclubevo-webapp-stage-1s485crx7-mds-projects-462da62c.vercel.app/dashboard) · isolated synthetic manager, no production change. Overlap independent dashboard reads, stream the permission-aware header after authentication and identity, defer sporting details and creation forms. Phone shortcut labels now fit. Preserve same-draft edits, reset on draft change and confirm dirty Escape synchronously before dismissal.

- Paired browser comparison 752b76f3f vs bab527809 before the keyboard refinements. 18 navigations each, six per width in alternating blocks. Dashboard script transfer 665 to 510 KiB, observed median largest paint 554 to 590 ms, nearest-rank p75 1216 to 844 ms. Cold visits remain variable.
- Final Chromium Preview sample, 390 / 1440 / 3440 px. Three full dashboard visits per width, browser cache disabled by routing, no network throttling. Largest paint in ms 3484/544/2312, 1100/516/588, 940/600/584. Zero observed shift or horizontal overflow. Short observation window through 700 ms after load. Training editor reached at each width. Customise opened. Training was the only permitted creation form. Clean Escape and immediate edited Escape with declined discard passed five times, including three on mobile. No submission. Programme unavailable for this identity. Other forms, populated programme, real devices and other modules outstanding.
- 280 focused tests passed. Wider earlier run found 79 failures reproduced unchanged on d3f334363, two new layout contract failures corrected and retested. No all-suite pass claimed.
- Performance assessment 8/10, target 9.5. Final cold dashboard request took 2486 ms to headers. Vercel reported 390 ms startup and 1737 ms to first byte inside the function. Prewarmed outlier 1800 ms inside function vs 41-91 ms hot. Next instrument server imports, first database connection and initial authenticated reads separately, then compare before expanding coverage. Keep production unchanged.

### 14 December 2026 - Shared navigation and dashboard performance

[Frankfurt Preview eef0f152c](https://sportclubevo-webapp-stage-jgrar3plc-mds-projects-462da62c.vercel.app/dashboard) on the isolated synthetic tenant. The shell reuses its permission-filtered model and waits for a domain panel to stay open for 150 ms. Dashboard and shell links opt into automatic prefetch on mouse entry or focus. Slow 2G and data saver skip it. Inter remains preloaded and display faces load as needed.

Chromium, synthetic admin, no network throttling. Alternated ed1a2d27d and eef0f152c in four blocks per width with three visits each. Observed LCP through 700 ms after load, six observations per revision per width. These are lab results, not field percentiles.

| Width | Prior p75 LCP | New p75 LCP | First visit in separate new build run |
| --- | ---: | ---: | ---: |
| 390 | 2128 ms | 652 ms | 3864 ms |
| 1440 | 924 ms | 960 ms | 2800 ms |
| 3440 | 1080 ms | 1028 ms | 952 ms |

Overall p75 1080 to 960 ms, median 862 to 888 ms. Maximum measured layout shift 0.041 to zero. Median script transfer 510 to 382 KiB. Separate mobile idle probe after 3.4 s showed 76 to 39 resources, 822 to 546 KiB and 213 to 80 KiB of fonts. No speculative phone routes remained. Desktop and ultrawide loaded only the intended weekly planner route on hover or keyboard focus during the interaction check.

286 focused tests passed and lint clean on the changed files. Verified touch, mouse and keyboard weekly planner navigation and back, customization dialog, training editor, clean Escape and draft preservation at all three widths. No overflow. The account has no personal programme. Real hardware, populated agenda and wider role coverage remain open.

Assessment 8.8/10. The 9.5 goal requires consistent first loads as well as fast repeat visits. First phone response headers took 2862 ms. Local process with the QA pool reached imports at 240 ms, client construction at 522 ms, connection at 1128 ms and first synthetic missing-user lookup at 1144 ms. Next measure these phases inside Frankfurt before changing connection lifecycle. Preserve live session checks. Production deployment unchanged.

### 14 December 2026 - First authenticated request and shared translations

[Preview d995b7df3](https://sportclubevo-webapp-stage-c6511iprj-mds-projects-462da62c.vercel.app/dashboard) on synthetic Frankfurt QA. The credentials module loads only for sign-in. The existing live permission checks are unchanged. The regression test follows requireAnyPermission into resolveRequestAnyPermission and checks both request session and effective permissions. A shared fixed German catalog now serves client and server with the server time zone. Keep locale routing and catalog selection together if languages change.

Rejected cece084b0 early engine startup. Preparing the client also ran on instances that did not connect. Cold function time to first byte was 1748 ms vs 1662 ms before. The replacement removes the trial and timing hooks. Neither deployment was promoted.

36 alternating Chromium dashboard visits, 6 per width per revision vs eef0f152c. Observed LCP through 700 ms after load. No device or network throttling. Overall median 704 to 666 ms and p75 1008 to 960 ms. No shifts in this comparison.

| Width | Prior p75 | Candidate p75 | Separate initial visit |
| --- | ---: | ---: | ---: |
| 390 | 828 ms | 720 ms | 6644 ms |
| 1440 | 968 ms | 968 ms | 868 ms |
| 3440 | 1020 ms | 960 ms | 2816 ms |

HTML transfer fell from 47 to 15 KiB while scripts rose from 382 to 414 KiB. Total median 602 KiB on both. Routed automation downloaded scripts again, so no warm browser cache savings claimed. Desktop median LCP rose from 628 to 774 ms. Separate phone run had one CLS 0.453. Cold phone response headers 5756 ms, Vercel startup 412 ms and function TTFB 2233 ms. Do not attribute the entire delay to Prisma. Verify request routing and the gap before function entry, plus mobile loading fallback geometry, before release.

358 focused tests passed, lint clean. Inspected screenshots and verified customization, training edit surface, weekly planner via tap/click/keyboard and return, training creation and Escape / unsaved draft retention on all widths. No writes to live data. Personal agenda unavailable to synthetic role. Assessment remains 8.8/10 with first visits unresolved. Production deployment dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4 unchanged.

### 14 December 2026 - Vereinsleitung and shared dashboard reads

[Preview 961ebf9c3](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/vereinsleitung) and [dashboard](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/dashboard), Frankfurt, isolated QA. No production deployment or permission change.

- Share session resolution on 26 Vereinsleitung pages. Memoize workspace access within the render only, keyed by user and tenant. Run group and role reads together after active membership validation. The dashboard quick-access helper uses the shared session resolver.
- Batch agenda, decision and task reads for initiative progress. Apply visibility before limiting overview progress to three rows. Vorhaben loads milestones and progress together. Keep the single-item path and task leaf rules. The underlying overview still loads candidates before filtering.
- Replace demo records and inactive menu buttons with actual figures, links and empty states. Intent-based navigation on overview cards.
- 401 focused checks passed across 62 files. Scoped TypeScript and lint clean. Synthetic 1,000-ID test with two tasks, one agenda item and one decision used three reads. Standalone comparison against the isolated QA database for 30 deliberately absent IDs gave identical output. Old 60 reads in 319/114 ms vs batch 2 reads in 33/31 ms. These are not full page timings.
- Local Chromium component checks with empty and populated examples at 390, 1440 and 3440 px showed no horizontal overflow. Protected Preview signed-out checks returned 307 to login for dashboard, Vereinsleitung and meetings, login returned 200. No signed-in browser result. Previous development access expired and no synthetic test account held the required role.
- Next verify signed-in allowed and denied sessions, populated dashboard first visits and layout stability. Leave the 9.5 target open. Production dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4 unchanged.

### 14 December 2026 - Signed-in Preview follow-up for 961ebf9c3

[Dashboard](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/dashboard) and [Vereinsleitung](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/vereinsleitung). Supersedes the outstanding access checks above. An isolated synthetic viewer was temporarily given tenant-only board workspace access. A different signed-in account saw 404 and zero board cards. Meetings opened by tap, click and keyboard, and Back returned to the overview. The temporary assignment and role were deleted and checked absent. On fresh sign-in the former viewer received 404 with zero protected cards. No permanent permissions or production changes.

Chromium emulation, three full visits per viewport and route, observed LCP in ms through 700 ms after load. First / second / third in chronological order.

| Width | Dashboard | Vereinsleitung |
| --- | --- | --- |
| 390 | 1844 / 576 / 512 | 2796 / 484 / 476 |
| 1440 | 648 / 808 / 832 | 548 / 452 / 428 |
| 3440 | 780 / 444 / 740 | 692 / 500 / 800 |

All 18 checks within viewport horizontally. Max observed CLS 0.065 on board, zero to three decimals on dashboard. Vercel classified only the first board visit as cold, with 296 ms startup and 1774 ms function TTFB. First dashboard request still took 1432 ms to first byte inside a hot function. The viewer had no visible strategic records and no personal programme. These are sparse data checks. Repeated visits are encouraging but the 9.5 target remains open pending populated data, cold starts and real device coverage. Production deployment dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4 unchanged.

## 2026-12-14 · Sitzungen and Traktanden performance

Use the [performance manifest](PERFORMANCE-MANIFEST.md) for every feature. The original performance target was 9.5/10. This run remains provisional.

Protected Frankfurt Preview [9337c7cb2](https://sportclubevo-webapp-stage-pgfcla2re-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) compared with [961ebf9c3](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). One fresh browser context per width and build, synthetic viewer with meetings.view, 48 private meetings, 24 agenda items and 24 actions on one meeting. Scripted Chromium scroll down and back over 5.2 seconds. Times in ms. Feedback measures click event to the animation frame after the pending indicator appeared in DOM, a proxy only.

| Width | LCP prior → current | CLS current | Prefetch requests prior → current | Feedback | Frame gap p95 / max |
| --- | --- | --- | --- | --- | --- |
| 390 | 3172 → 3140 | 0 | 13 → 2 | 47 | 17 / 17 |
| 1440 | 2312 → 2772 | 0.038 | 16 → 2 | 34 | 17 / 33 |
| 3440 | 1272 → 1164 | 0 | 25 → 2 | 10 | 33 / 50 |

No horizontal overflow or observed scroll long tasks. Frame gaps matched baseline. Desktop load was slower in this sample. Investigate both smaller widths and profile ultrawide before claiming improvement. No field INP or physical device evidence.

Both deployments failed meeting detail for viewers without tasks.view. Local 0987486db guards the task queries and panel, including linked task visibility. 326 tests passed across 85 files. Targeted types and lint clean. Automatic review blocked transferring the QA connection to a replacement Preview. Recheck detail, agenda and task visibility there, then repeat timings per manifest. Temporary grants and fixtures removed. Production unchanged.

## 2026-12-14 · Replacement meetings Preview

[ca11d3f82 in Frankfurt](https://sportclubevo-webapp-stage-jlmc08gz3-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) includes the reader fix, bounded tenant formatter reuse, deferred form loading and offscreen rendering for groups above 20 rows. Local type and lint checks and 326 tests passed. Comparing 328f14f5d and ca11d3f82 locally, 11 runs of formatting 48 dates and times had medians 8.75 and 0.17 ms. Output matched for three locales including daylight-saving transitions, a bad zone and cache eviction.

Protected Preview, Chromium emulation, one viewer with meetings.view without tasks.view, 48 private meetings, 24 agenda items and 24 actions. All 18 opens reached the detail header. No task panel or horizontal overflow. Checked agenda rendering across all widths. Temporary records and grants removed. No production changes. Initial instrumentation run discarded due to duplicate test binding.

| Width | Two fresh LCPs | Repeat LCP median / p75 / max | Open detail median / p75 / max | Max feedback | Max CLS |
| --- | --- | --- | --- | --- | --- |
| 390 touch | 1052, 2940 | 604 / 612 / 2472 | 486.5 / 561 / 988 | 64 | 0.065 |
| 1440 mouse | 576, 820 | 504 / 556 / 692 | 488.5 / 538 / 1020 | 45 | 0.038 |
| 3440 keyboard | 712, 808 | 588 / 632 / 740 | 436.5 / 474 / 746 | 13 | 0.016 |

Milliseconds except CLS. Five repeat document visits and six detail opens per width, nearest-rank p75. Feedback is click to animation frame after indicator DOM insertion. Navigation includes automation overhead through visible back link. Browser routing disabled HTTP caching. Four 5.2-second scripted sweeps per width showed 17 ms p95 intervals, worst 50 ms and zero observed long tasks. Three paired sweeps on 9337c7cb2 also reached 17 ms p95, so the earlier 33 ms ultrawide result was variable. No causal speedup claimed.

9.5 remains unverified. Trace mobile first paint and shifts across cold starts, check real devices, manager creation and permitted task visibility, server query timings and field responsiveness. Production remained dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4.

## 2026-12-14 · Meeting entry and task permissions

Protected Frankfurt Preview [92b47c149](https://sportclubevo-webapp-stage-lkxboz3pj-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) after [d15f5c25a](https://sportclubevo-webapp-stage-ipvghv8e5-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) and ca11d3f82. No production or shared settings changes. Confirmed production dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4.

The old header shifted content from y=1 to y=56 during hydration. Reserve its primary row and borders outside focus mode. Reuse tenant metadata within the request, select just card and visibility fields, defer scheduling services and mount the editor only on expansion. Local cache import loaded 102 modules instead of 251. The final Preview did not mount a hidden editor.

Chromium emulation with HTTP cache disabled by routing. Synthetic QA club with 48 private meetings, 24 agenda items and 24 actions. Each width had five fresh contexts, five repeats and six detail opens. Only the initial mobile sample had the first post-deployment server start. Other fresh contexts do not establish server cold performance. Times in ms. Nearest-rank p75.

| Width | Fresh LCP median / p75 / max | Repeat LCP median / p75 / max | Detail p75 / max | Feedback max | Editor open |
| --- | --- | --- | --- | --- | --- |
| 390 | 876 / 952 / 6592 | 548 / 572 / 608 | 663 / 668 | 32 | 384 |
| 1440 | 540 / 648 / 736 | 528 / 528 / 2264 | 452 / 471 | 24 | 439 |
| 3440 | 644 / 644 / 736 | 492 / 504 / 520 | 496 / 532 | 15 | 401 |

Zero observed list CLS and horizontal overflow across 30 visits. Each 5.2 s scripted scroll measured p95 17 ms, max 33 ms, zero observed long tasks. 18 detail headers opened, agenda inspected at each width. Feedback is the pending indicator frame proxy, not field INP.

Same synthetic user under two successive permission sets, no invitees. Reader without tasks.view had no create control, server POST 403 and neither linked task title in the detail response. With meetings.manage and tasks.view only their own task appeared, never the unrelated assignees-only task. One visible editor on opening, one private record per width (201), 17:45 Zurich stored as 15:45 UTC on 12 April 2027. Verified removal of temporary records and permissions.

384 targeted tests passed in 96 files with Node browser storage disabled for jsdom. Targeted type and lint checks passed on final changes. Ten separate AdminSidebar failures also reproduced on the unchanged ca11d3f82 archive. Keep those open. Updated the AppTopNav test to exercise the working bell and its dialog.

**9.5 pending.** First mobile LCP 6772 → 6592 across two deployments. Single samples, no reliable cold win. Browser first byte 2772, document complete 5490. Vercel first cold invocation reported 437 startup and 1864 TTFB vs 508 and 1995 on d15f5c25a. Do not sum overlapping timings. One desktop repeat had first byte 22 yet document complete 2026. Next correlate protected request IDs, response streaming, server/database spans and resource delivery to isolate the long tail. Recheck physical devices and repeated cold starts before sign-off.

## 2026-12-14 · Server startup and delivery

Use [routing Preview b247aca3f](https://sportclubevo-webapp-stage-ieblhq1lv-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Local d134d26eb has the same tree. Compare [92b47c149](https://sportclubevo-webapp-stage-lkxboz3pj-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). The proxy sets a path for the admin permission layout. Restrict it to /dashboard/admin and descendants. Eleven tests exercise the Next matcher and pathname forwarding. All 395 focused tests in 97 files passed. Targeted types and lint passed. No production or project-wide changes. Confirmed production dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4.

Frankfurt protected Preview, Chromium emulation with browser routing and HTTP cache disabled. Temporary isolated viewer, 48 synthetic private meetings, 24 agenda items and actions. Milliseconds. Each width had five repeat document loads, six detail opens and a 5.2 s scripted scroll. Nearest-rank p75. Real row means the first meeting link had a layout box, sampled by animation frame in a separate five-fresh-context comparison.

| Width | Previous repeat LCP median | Retained repeat LCP median / p75 / max | Fresh real row median / p75 / max | Detail open max | Feedback max |
| --- | --- | --- | --- | --- | --- |
| 390 | 548 | 364 / 416 / 420 | 505 / 506 / 2765 | 582 | 50 |
| 1440 | 528 | 364 / 384 / 496 | 410 / 422 / 572 | 424 | 21 |
| 3440 | 492 | 408 / 424 / 440 | 439 / 497 / 516 | 493 | 10 |

No horizontal overflow or list layout shift measured. Frame gap p95 17 ms on all widths. All 18 details opened. Feedback is click to pending indicator frame, not field INP. Reader creation hidden and POST denied with 403. No linked task titles for reader. Manager with tasks.view saw only the permitted task and saved exactly one private meeting at each width (201). Temporary permissions and test fixtures removed. A rate-limited run was cleaned up before retry.

**Cold startup is still below target.** The initial post-deployment visit was mobile first. LCP 6592 → 6344. Its first response started at 2852 and completed at 5356 for 11038 compressed bytes. Matched Vercel log reported cold startup 424, invocation 1805, TTFB 1800. Do not sum overlapping timings. Three cold invocations took 1726–1818. Later fresh mobile LCP reached 2548 and 2884 on cold instances. The browser's responseStart can indicate interim headers. Use finalResponseHeadersStart and responseEnd as well as first visible row and request ID. Warm final responses are distinct from early hints. No general claim about physical phones or production.

**Rejected experiment.** [830fb4bba](https://sportclubevo-webapp-stage-hfh1s1yrm-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) streamed a placeholder. Initial LCP 3660, first row 3463. Five fresh-context first-row medians 780 / 761 / 769, slower than the retained build at every width. Reverted the experiment. Local mock-adapter compiler comparison over five fresh processes per variant showed 549 vs 492 ms median to first simulated read. No database traffic, no compiler change. Next profile cold app initialization, session, query compilation and SSR separately on isolated Preview and repeat with physical devices. 9.5 is unverified.

### 2026-12-14 · Meeting startup trial 2d6ddb8bd

[Frankfurt Preview](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings), isolated QA, 48 synthetic meetings. Compiler wasm 3,674,727 → 1,851,580 bytes locally. Alternating five fresh processes each, median first security read 738 → 723 ms, six reads 813 → 822 ms. No model change. Concurrent direct membership, staff and group reads, with linked person shared only inside a React request by tenant, user and optional person. Preview timing logs carry durations only.

First 390 visit in ms, navigation to request start 2829, final headers 5267, row 5703, LCP 6172. Server logged cold start 456 and invocation 1656. Page session 843, scope 350, list 20. Pool milestones across instances were cumulative from pool setup, client 300–435, connected 630–785, first release 634–790. These overlap with request phases. Previous Preview first LCP 6344, insufficient paired cold samples to attribute improvement. Reordering after idle also exposed a slow ultrawide load.

Chromium lab, fresh browser n=9 per width including initial visit, repeat n=5 per width. No physical device or field sign-off. LCP milliseconds median / nearest-rank p75 / worst.

| CSS px | Fresh | Repeat | First after idle |
|---|---|---|---|
|390|856 / 1184 / 6172|384 / 420 / 472|2716|
|1440|668 / 1144 / 2756|324 / 332 / 392|2756|
|3440|712 / 1108 / 2676|396 / 412 / 424|2676|

No measured layout shift or horizontal overflow. All 18 detail opens ≤724 ms. Across all widths reader creates denied 403, editor private saves 201, restricted tasks hidden, allowed tasks visible only to editor. Synthetic cleanup verified. Focused lint, types and 477 tests passed locally including follow-up tests 4646ebe2a. Production unchanged. Cold budget missed. Next isolate pre-request connection setup with browser network timing and compare client initialization against a reduced generated client in an isolated benchmark before changing authentication. No persistent permission cache or keepalive.

### 2026-12-14 · Cold initialization comparison

Retain [2d6ddb8bd](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). [7e8f65123](https://sportclubevo-webapp-stage-fy8cq7unl-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) was an isolated trial only. Revert 427bc1eb2 restored the previous tree exactly. Do not promote the newer Preview.

Two alternating Chromium passes with opposite deployment and width order, Frankfurt, fresh browser contexts, no deliberate throttling, synthetic private list of 48 meetings. All 72 lists rendered 48 rows. Each cell is LCP ms median / nearest-rank p75 / worst over 12 visits. Fresh contexts can hit warm functions.

| CSS px | Retained | Trial |
|---|---|---|
|390|762 / 848 / 2820|854 / 1004 / 2676|
|1440|706 / 960 / 1408|782 / 1012 / 1572|
|3440|934 / 1464 / 2536|806 / 968 / 2356|

Sharing membership across guards did not reliably improve delivery. Overall median request-to-final-headers 143 → 153 ms and first row 623 → 650 ms. Mobile and desktop median LCP regressed >10%. Both exceeded cold budget. Independent initial trial visit outside comparison took 6828 ms. DNS began at 2824 ms and took 15 ms, connection ended at 2902 ms, request started at 2906 ms, final headers 5719 ms, first row 6406 ms. Server logs show 515 ms cold start and 1979 ms invocation. Time before DNS remains unattributed. Test harness and browser startup need controlled comparison on a reused network connection. No evidence to change DNS or production settings.

Local CPU profile showed substantial parameterization graph decoding. Two-model microbenchmark first-read median 2113 vs 4413 ms under variable machine load. Cannot substitute for all 322 models and would still require full initialization. Separate full-schema alternating runs (five per version) 7.7.0 median 880 ms vs 7.10.1 990 ms. No dependency changes. Trial passed 480 tests. Reader denied at three widths, initial editor login rate limited. Fixtures cleaned.

Retained Preview after cooldown passed all three widths, viewer POST 403, private editor saves 201, no restricted tasks shown, no form overflow. Editor opened in 453 / 489 / 1032 ms. QA cleanup verified. Production deployment unchanged.

### 2026-12-14 · Connection reuse and pool trial

Keep [2d6ddb8bd](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Do not promote [f0072c798](https://sportclubevo-webapp-stage-l3npbwdk0-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Trial limited pg to five connections in this isolated Frankfurt Preview, verified by startup logs. 349 focused tests passed. Revert 332d77a35 matches 4b398682d exactly. Production ID unchanged.

[84 synthetic observations](meeting-startup-2026-12-14.csv). Chromium at 390, 1440 and 3440 CSS px, 48 private meetings per list, no deliberate throttling, no device or field sign-off. All lists returned 48 rows. Fixtures removed. Navigation offsets in ms, response wait is final headers minus request start. Sequence identifies round for socket tests and visit group for pool tests. Some concurrent visits registered layout shifts. Shared test machine load affects browser timings.

- 24 separate contexts, alternating fresh vs same-origin static SVG first. CDP confirmed connection reuse only for the latter. Median request start 56 → 16 ms, median response wait 120 → 127 ms. The static request itself is outside these timings. A fresh connection alone does not explain the long startup.
- Earlier pool connection before Prisma construction failed to improve median first QA read (1592 → 1706 ms). A temporary four-connection limit shifted the cost to the second burst. No keepalive or speculative connection added.
- Alternating deployed trials below used the static SVG and verified connection reuse. Individual tests rotated the first width. Concurrent groups navigated three contexts together using one QA identity. Each cell is LCP median / nearest-rank p75 / worst in ms.

| Scenario | Retained | Five connections |
|---|---|---|
| Individual, 18 per revision | 694 / 832 / 2444 | 768 / 872 / 4828 |
| Concurrent, 12 per revision | 2204 / 2816 / 4152 | 1944 / 2720 / 3872 |

Trial slow visit showed session 792 ms, scope 1812 ms and list 48 ms. Scope includes actor, tenant context and search parameters. Other scope readings 197–212 ms. Association does not establish which operation caused the delay. Next split timing for membership, effective permissions, assignments and tenant context, including pool checkout wait, preserving all active checks. No score awarded.

### 2026-12-14 · Shared membership and cold start

[908ab7a8a, isolated Frankfurt Preview](https://sportclubevo-webapp-stage-are8u4f70-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) vs [2d6ddb8bd control](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Keep the candidate under evaluation only. No promotion. The workspace gate, actor loader and request permission resolver can now share one live active membership lookup per database, effective user and tenant in a server render. This reduces cold database work. Direct resolver calls still use independent checks. No shared grants, persistent cache, database schema or pool changes. Slow Preview diagnostics separate actor scope and tenant reads.

[120 observations](meeting-scope-2026-12-14.csv) in Chromium, 390/1440/3440 CSS pixels, 48 synthetic private meetings, alternating deployments in two orders. Static same-origin SVG before each visit, verified reused connections. Individual groups rotate widths. Parallel groups use three synchronized contexts for the same synthetic identity, not distinct users. Shared host, no deliberate throttling. All lists returned 48 rows. Timing starts with list navigation. Each cell reports LCP median / nearest-rank p75 / worst in ms.

| Scenario per revision | Control | Candidate |
|---|---|---|
| 390 individual, n=12 | 684 / 736 / 3056 | 664 / 768 / 3752 |
| 1440 individual, n=12 | 668 / 784 / 1324 | 624 / 744 / 2552 |
| 3440 individual, n=12 | 834 / 1080 / 2752 | 934 / 1180 / 2212 |
| Individual, n=36 | 700 / 844 / 3056 | 676 / 968 / 3752 |
| Parallel, n=24 | 1996 / 2384 / 3132 | 1734 / 2588 / 3360 |

Candidate parallel median response wait 274 vs 301 ms. Vercel confirmed parallel cold starts at each width in both orders. Candidate cold LCP pairs were 2588/3068 mobile, 2728/2832 desktop and 3360/2500 ultrawide. Corresponding server cold initialization times 341/305, 345/285 and 328/300 ms. Slow samples showed tenant reads 95–146 ms and session reads 692–1031 ms. Database client creation to first release took up to 904 ms including connection setup. Overlapping spans are not additive. First and second runs disagreed on ultrawide. Tail delays and the concurrent 2.5 s miss block 9.5. Next benchmark session initialization and browser work after the response independently, keeping the prior deployment as control.

388 focused checks passed. The wider run reproduced 47 failing tests on archived control plus a new source assertion mismatch. Test-only a873112cc completed missing user and override fixtures and asserted both resolver branches. All 355 wider tests then passed. Suites overlap. Targeted type check passed, lint reported one existing unused helper. After login cooldown readers were denied creation (403), editors saved private meetings (201), restricted tasks stayed hidden, no form overflow. Editor opens 498/577/960 ms. Fixtures removed. Production remained dpl_9m7D4QXw7WQTZG3gcV5S7fECojq4.

### 2026-12-14 · Meetings rendering comparison

[908ab7a8a](https://sportclubevo-webapp-stage-are8u4f70-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) remains the development reference, with [2d6ddb8bd](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) as the earlier control. Do not promote c40f6d067 or 6f145cb39. Revert 46a9a2c5b restores the pre-trial runtime and keeps coverage for all links in a 49-row list. All 309 meeting tests passed after rollback, plus focused types and lint.

[189 anonymous observations](meeting-render-2026-12-14.csv), isolated Frankfurt Chromium with 48 synthetic private records and reused connections. CSS widths 390, 1440, 3440. Version base is 2d6ddb8bd, scope is 908ab7a8a, new is c40f6d067 for split and 6f145cb39 for initial. Single groups rotated widths and deployments. Parallel groups started all widths together for one QA identity. Repeated parallel initial in reverse order. Every run showed 48 rows. Host load varied. Compare variants within each experiment. No field or hardware claims.

- Local interception of SVG versus cached lossless WebP did not give a consistent paint improvement. Kept vector artwork.
- Split hydration in groups of eight reduced HTML but pushed the median first rendered link to 711 ms vs 466 ms for scope and 450 ms for base across 18 individual visits each. Rejected.
- Initial stylesheet and synchronous list cut decoded HTML from 257849 to 222779 bytes. LCP medians for individual 390/1440/3440 visits were 812/772/728 ms vs scope 626/632/860 and base 854/608/838. Parallel first-row medians 1769 vs 1491 and 1157 ms respectively. Parallel LCP p75 3592 vs 2716 and 3060 ms (18 per revision). First parallel cold LCP 3688/3228/3692 ms. Correlated Vercel cold starts 432/356/451 ms with function durations 1548/1400/1762 ms. These measurements overlap. The cold target remains open.
- Both trials opened the final row by keyboard at all widths. Initial trial had no measured overflow or layout shift, reader denial 403, private editor saves 201, restricted tasks hidden. Editor opened in 564/643/1217 ms. Temporary fixtures removed. Original production deployment confirmed unchanged.

Next isolate cold session initialization from browser contention with separate load generators and a single foreground measured browser. Keep the existing access guards and first visible row as completion criteria.

### Meetings · foreground browser with HTTP load · 2026-12-14

[Measurements](meeting-isolated-load-2026-12-14.csv) compare retained [scope 908ab7a8a](https://sportclubevo-webapp-stage-are8u4f70-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) and [base 2d6ddb8bd](https://sportclubevo-webapp-stage-9k95g8q8g-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). No application or production change.

Import measureMeetings from scripts/qa/measure-meetings.mjs. Pass { page, origin, peers, expectedRows: 48 } with a fresh signed-in Playwright Chromium page, exact isolated Preview origin and zero or two independent authenticated APIRequestContexts. Close all contexts after each sample. Use only synthetic fixtures. Four rounds alternate deployment and load order, rotating viewport order. The probe primes transport with a static file, dispatches peers on navigation and samples 700 ms after load. One host and one synthetic identity. This tests concurrent reads, not different users or device hardware.

All 48 visits and 48 peer reads returned 48 links. Zero observed layout shift or horizontal overflow. Cleanup verified. All 96 requests matched Frankfurt invocations. CSV uses ms, shift in thousandths, overflow and width in px, parallel=1 for two peers, peers is their max elapsed, cold=-1 when absent. Row measures first link with layout, after is LCP minus responseEnd. IDs omitted.

- Scope median LCP alone / with peers 626 / 658 ms, p75 1144 / 748 ms (12 per condition, nearest rank). Loaded medians 658 / 610 / 708 ms at 390 / 1440 / 3440 px. Base loaded median 744 ms. Different startup mixes limit comparison.
- Prior simultaneous three-browser scope LCP median 2130 ms. Single rendering with peers had 438 ms post-response median vs 1113 ms previously. Consistent with local contention. No application speedup inferred.
- Scope cold mobile with peers and desktop alone waited 1923 / 1815 ms for headers, LCP 2580 / 2188 ms. Session 759 / 781 ms, tenant 135 / 97 ms, scope 283 / 179 ms and list 14 / 25 ms. No confirmed cold foreground ultrawide.
- Even hot ultrawide and desktop invocations waiting 1223 / 1175 ms reported database connected at 655 / 709 ms within session 750 / 796 ms. Overlapping timings must not be summed. Next trace first connection per process and client reuse independently of function startup. Keep authorization request-scoped. 9.5 remains unverified.

### Independent meetings sessions · 2026-12-14

[60 foreground visits](meeting-independent-2026-12-14.csv) plus 72 concurrent document reads on protected Frankfurt Previews. Control scope [908ab7a8a](https://sportclubevo-webapp-stage-are8u4f70-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Run 12 tested [da751e9e0](https://sportclubevo-webapp-stage-5arglq2ij-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) and run 13 tested [6200e81dd](https://sportclubevo-webapp-stage-58zgocawc-mds-projects-462da62c.vercel.app/vereinsleitung/meetings). Both experiments withdrawn locally. No production change.

- Three distinct synthetic sign-ins with the same read role, each owning 48 private meetings. Checked expected owner markers and absence of other owners in browser text and peer responses. All passed, zero observed shift or overflow. Fixtures and grants removed. Same host, CSS viewports, no physical-device or field evidence.
- Use measureMeetings with a fresh context per foreground visit. Browser mode launches all widths together. HTTP mode measures one browser with two independent authenticated peers. Rotate actors and widths, alternate deployment order and reverse starting order between runs. Sample 0 had confirmed cold invocations across all widths. CSV follows the isolated-load units, i denotes the synthetic actor index, elapsedMs is membership duration. Missing diagnostics are blank. Overlapping timings must not be added.
- Run 12 sent the signed actor read before Prisma construction and joined membership checks. Median cold session 743 → 458 ms but scope 184 → 500 ms and header wait 1776 → 2136 ms. Run 13 also started the engine concurrently. Median cold header wait 1742 → 2531 ms. Rejected both changes on full request evidence.
- Retained control LCP in ms at 390 / 1440 / 3440. Warm HTTP medians 838 / 662 / 738. Concurrent cold 2640 / 2476 / 2864 and 4752 / 2932 / 3596. Rendering contention affects concurrent LCP. Only one of six cold visits met 2500 ms. No 9.5 sign-off.
- Next measure a smaller route-specific database client against the same control, keeping the shared pool, live actor checks, active tenant rules and override semantics. Validate the full route before any release.
- Retained code passed 441 tests across 53 files, including a new simultaneous signed-subject regression check.

### Meetings compact client · 14 December 2026

[Anonymized results](meeting-reader-2026-12-14.csv) · [capacity decision](CAPACITY-READINESS.md) · [isolated candidate](https://sportclubevo-webapp-stage-1m884a7j1-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · [control](https://sportclubevo-webapp-stage-are8u4f70-mds-projects-462da62c.vercel.app/vereinsleitung/meetings)

Run 14 (1422fb873) and 15 (fc2d68e48) initialized both clients. Adding the club-admin count alone was insufficient. Run 16 (2d67016c0) includes season and participation navigation. Only the compact client initialized on the three confirmed cold meeting reads, taking 19 / 16 / 17 ms at 390 / 1440 / 3440 px. Session timings 286 / 272 / 314 ms. Effective scope 236 / 204 / 204 ms. Use the same units and modes as the [independent sessions benchmark](meeting-independent-2026-12-14.csv). Scope is 908ab7a8a. Sample 0 cold and 4 warm used simultaneous browser contexts. HTTP samples used two independent peers alongside one foreground browser.

- Median cold function duration 1402 → 1028 ms. Start duration 217 → 416 ms. Response header wait 1691 → 1829 ms. Timings may overlap. Three simultaneous browser LCP observations 3972 / 4628 / 3596 → 3148 / 3008 / 3608 ms. One cold observation per width per version. Warm HTTP median LCP 832 → 844 ms across widths. Shared Chromium host. No field or scale claim. 9.5 target missed.
- 90 visits plus 108 peer reads across three comparisons. Three independent synthetic readers, 48 private records each. No owner-marker leakage, shift or overflow observed. Creation rejected with 403, revoked account got 404 on all three widths in each trial. Temporary rows and grants removed. 445 focused tests passed. Production ID unchanged.
- QA only. Run the generator after install and before the normal build on a disposable isolated Frankfurt Preview with SCE_MEETING_READER=1 and verified isolated database fingerprint. The generated schema is for client generation only. Never migrate it. Do not promote this broad model dispatcher. Other pages may request excluded relations or depend on full-client transactions. Default builds use the canonical client.
- Next narrow the reader to typed operations and measure cold delivery and rendering on separate devices. Test capacity and recovery before wider rollout.

14 December · [P0 capacity trial](CAPACITY-READINESS.md). Single-user Preview verified. 100 paced synthetic local users passed on two repeats. Simultaneous demand exceeded one runtime. No release sign-off.


## 20 December 2026 — Initial consent invitation response-stop gate

Baseline STAGE d50d605f; candidate is the response-stop branch based on that revision. Synthetic local Node v24 mock-delegate benchmark: 50 warmups and 500 alternating single-delivery samples per variant; proposed p95 budget <=300 ms, no critical correctness regressions. Baseline median/p95/max 0.046/0.182/13.02 ms; candidate 0.050/0.168/8.13 ms. Candidate performs two bounded exact-subject decision reads, one additional ownership CAS, one additional authorization check and a second read transaction per explicitly selected initial delivery. No provider or database/network latency measured. 114 native consent checks passed; five initial red regressions reproduced unsafe handoff at baseline, and six pass on candidate. Added rollback-only disposable CI PostgreSQL case for two fictional subjects sharing one mailbox after one submits a refusal. The fake handoff may be invoked only for the unanswered subject. Real database p95, hosted isolation, concurrent and cross-device measurements remain Unverified; no numerical quality/performance score or release clearance. No UI changes.

## 20 December 2026 — Response-held campaign renewal

Final handoff clock baseline `e5b6cc11453e01c54c2850e281119695b3c025e3`: after the prior validated handoff sample, duplicate reads inside the provider try block could cross the expiry/retry deadline, falsely consuming an uncertain attempt before calling the provider; the later samples also did not recheck lease and approval deadlines together. One shared final observation validates all four deadlines immediately after the last ownership write, and clock failure/regression waits without spending an attempt. Native red/green matrix: both original and reminder, four deadline types, immediately before/at deadline (16 combinations); plus invalid/regressed final clock, prepared/uncertain (8 combinations). All 43 focused outbox tests pass. No external requests or delivery. No guarantee of atomicity with a remote provider; existing lease/idempotency protections stay in effect.

Linux Node 24.24 local synthetic in-memory delegate/provider stub, 50 warmups, 500 alternating single handoffs per variant; p95 lab budget <=2 ms. Original baseline→candidate median 0.077→0.079 ms, p95 0.527→0.526 ms, worst 4.189→5.191 ms. Reminder median 0.166→0.163 ms, p95 0.901→0.828 ms, worst 14.059→8.468 ms. No extra delegate query; two redundant clock reads removed. No SQL, browser, real provider/network or hosted measurement; combined acceptance and independent final score remain unverified.

Original invitation handoff additionally revalidates the exact live recipient, tenant/subject/responder, approved template and wording, current self route or existing association, authority holds, response, reviewed queue entry and immutable approval after claiming. The ownership CAS binds the reviewed queue and lease fields. Changed evidence holds; unavailable reads wait without spending an attempt; existing uncertain attempts remain recorded. Synthetic regressions cover a changed mailbox and removed association in disposable rows and other stale-bindings in native tests. This narrows (not eliminates) the external handoff race; no provider is activated.

Baseline #1056 e45a0eff, candidate renewal increment (same branch). Local Node 24.24.0 mock-delegate read benchmark: 25 deliveries, actual queue decryption, 50 warmups + 500 alternating samples per variant, p95 budget <=300 ms and no per-person query loop. Normal queue baseline/candidate median 0.382/0.387 ms, p75 0.585/0.548 ms, p95 1.739/1.626 ms, max 3.722/34.177 ms. With 24 durable response-held entries baseline/candidate median 0.387/0.398 ms, p75 0.523/0.540 ms, p95 1.572/1.426 ms, max 4.918/6.057 ms. Normal queue stays at three mock reads; held queue adds exactly one bounded grouped decision read. These are local lab measurements only (no database/network/provider timing, no physical-device/interaction test). 91 focused native tests pass versus 87 baseline; reproduced fresh approval rejection before fix. UI retains existing Copper White components and shows a separate answered/no-further-send label. Added synthetic UI tests for explicit confirmation and a disposable PostgreSQL regression for renewal audit scope and independent sibling handoff; CI pending. Signed-in environment, responsive layout, accessibility and hosted performance remain Unverified; no rating/release clearance.

## 20 December 2026 — Provider evidence bounded response

Baseline accepted an oversized declared or malformed UTF-8 suppression absence and read an entire oversized stream before rejecting. Use a 256 KiB byte cap before and during reading; cancel excess streams and require valid UTF-8 JSON. Keep exact consent recipient, no-copy, delivery and suppression checks unchanged. 17/17 scoped native checks, no provider request. Node 24.24.0 local fake three-response comparison (250 alternating per revision after 30 warmups) median 0.075/0.075 ms, p95 0.437/0.372 ms, max 2.550/2.902 ms. Not actual provider/network performance or release score; CI pending.

Duplicate-member follow-up (`b909abb6`): synthetic contradictory suppression, original/latest message recipient/CC/BCC/event/ID fields and nested repeated keys previously allowed delivery; all now fail closed. 20/20 focused native checks passed, including valid quoted text, separate nested objects, split UTF-8 and exact byte-limit evidence. Node 24.24, 10 warmups/40 alternating complete mocked three-response checks; 200-char body median/p95/worst 0.308/0.768/2.572 → 0.280/1.238/3.182 ms; 250,000-char body 2.383/6.897/9.651 → 3.559/7.053/14.567 ms. No extra calls, real provider/network, hosted or release scoring. Exact CI pending.

## 15 December 2026 - Consent approval history and cancellation recovery

Baseline: 3227b081 (all CI passed). Candidate: approval-audit/recovery increment in PR #1044. Local synthetic component harness, headless installed Chrome, 25 deliveries, one scenario per mode/width at 320, 390, 1440 and 3440 px. Eight of eight: no horizontal overflow or runtime error; sending disabled; recovery hides addresses, approval and reminder controls. Actual components and CSS modules with mock actions/base utility styles; not the full Tailwind build or signed-in deployment. Audit entries and recovery controls were visually inspected. 234 native and 44 UI/service checks pass locally. No network throttle, physical touch, Core Web Vitals, cold/warm p75, scroll-frame trace or database latency evidence was collected; independent visual/UX/performance scores remain Unverified and release blocked. Approval/event history reads stay bounded; use deployed datasets and the manifest thresholds before assigning a score.

## 20 December 2026 — Current source contact coverage, campaign review

Additional-address source membership, baseline `6730df5410541fc8f94892005512c586581f65a3`: a composed source address and a distinct decomposed READY mailbox wrongly counted as a covered pair. The new native regression fails on the baseline and passes after using the actual delivery normalizer. The internal single-address check shares the latest v2 review and snapshot validation, holds changed review references, legacy/substituted/purged snapshots and absent/held subject-address pairs, and does not create or authorize a responder. 10/10 native checks locally; added assertions to the existing disposable PostgreSQL graph scenario (CI pending). No real data, credentials, provider requests or delivery.

Linux Node 24.24, in-memory synthetic delegate fixture, 20 warmups and 100 alternating measurements per operation. 724 people / 1,448 associations, selected 25 / 50: coverage p95 3.910 → 3.382 ms (baseline/candidate worst 6.366 / 6.763); single-address check p95 1.649 ms, worst 2.443. 2,000 people / 74,000 associations, selected 25 / 925: coverage p95 16.384 → 17.496 ms (worst 25.584 / 23.199); single-address check p95 4.079 ms, worst 22.312. Three delegate reads per operation, same as baseline coverage; local calculation budgets p95 100 ms for coverage and 10 ms for the single-address check passed. No SQL/network/browser or hosted claims. Additional-address authority and campaign integration, final independent performance score, and isolated hosted acceptance remain unverified. No release.

Current-source coverage also verifies each requested subject's exact snapshot-ID/fingerprint binding against the accepted review's version 2 manifest. Equal-count historical snapshot substitution, changed fingerprint, missing reviewed subject and malformed/legacy evidence show unavailable rather than claiming coverage. This remains aggregate-only and cannot authorize an address, guardian, import, or delivery. Native and disposable PostgreSQL regressions cover the equal-count substitution.

Baseline STAGE `d50d605f`: no reliable current-source association and no coverage comparison. Candidate preserves the Copper White card/controls and existing permission and preparation paths. Review-only counts distinguish known per-subject addresses, existing READY matches, unverified addresses and selected people outside the latest source review. Legacy, superseded and purged proof is unavailable. No new responder, grant, invitation or delivery.

Linux Node 24.24 local synthetic data, no database/network: five native tests passed including 25 subjects and 925 linked snapshots, stale/malformed/misbound proof, subject-scoped shared mailboxes and three bounded Prisma delegate reads (not a measured SQL count). With 40 warmups and 100 alternating samples each, 25 subjects / 50 snapshots had median / p75 / p95 / worst 0.30 / 0.41 / 0.97 / 3.00 ms; 25 subjects / 925 snapshots 6.49 / 7.50 / 9.49 / 27.47 ms. Local CPU-only target p95 below 100 ms; deployed API p95 below 300 ms remains unverified. The prior planner and candidate ran 45 calls each with 724 synthetic people, 42 repeated registrations and 15 pages: median / p75 / worst 56.50 / 80.48 / 128.72 ms versus 42.86 / 55.68 / 202.74 ms. Both had three calls beyond 100 ms; the larger candidate outlier prevents independent performance clearance. No role or coverage-count regression in that fixture. New rendered and disposable PostgreSQL tests are required in CI; isolated signed-in staff review and phone/desktop/ultrawide measurements are pending. No final score, actual import, release or sending.

## 22 December 2026 — Bounded onboarding review (D19 / D26)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. The scheduler selected the first ten NEW subjects in ID order, even when contact review held every one, so an unchanged blocked prefix could starve later eligible new members. Rotate a bounded, up-to-25-subject candidate window by elapsed onboarding hours, reuse the existing tenant-scoped review and prepare at most ten READY rows per setting run. One review call maximum (unchanged count); no additional queries, no new schema, no new authority, no automatic first-send approval. The rotation is a best-effort review window, not a durable fairness ledger; changing populations or delayed cron execution may affect time to review. Actual consent, contact verification and delivery guards remain authoritative.

Local synthetic Node 24.24: 231 assertions passed; fixed 724/2,000-person pools covered over a full uninterrupted hourly rotation, no within-window duplicates, held prefix no longer monopolizes later READY subjects, preparation cap maintained, invalid clocks fail closed. Local in-memory calculation only, two synthetic pool sizes, 50 warmups and 1,000 samples per baseline/candidate: p95 0.0018→0.0063 ms (724) and 0.0010→0.0048 ms (2,000), both below the provisional 1 ms calculation budget. Worst candidate 1.38/0.29 ms. Baseline reviewed ten rows; candidate at most 25, so this is not comparable PostgreSQL/provider latency. No live data, credentials, mail, database schema or production configuration touched. Full Vitest/CI, signed-in Preview, real query plan and scheduler throughput remain pending. Independent performance score unverified; distribution, automatic reminders, scheduled sends and onboarding activation remain disabled.

D20 (version and renewal) still requires explicit approved renewal policy and same-tenant review; D21 weekly notifications require actual delivery and retry acceptance; D28 bounce correction needs supplier/retention policy and operational verification. Do not use a historical decision as authority to send a new version. Contact reconciliation and both approved test emails remain pending signed-in access. #1085 is a separate audience continuity change.

## Consent initial load · 22 December 2026
STAGE baseline 44e7be88, signed-in dashboard, 746 profiles, 1348×936 viewport. Five browser-control reload-to-visible samples (ms): 1260, 803, 745, 685, 649 (median 745; nearest-rank p75 803; not LCP). Vercel route GET initial bucket TTFB p75/max 2083 ms (2 invocations); warm bucket p75 75/57 ms (6/4 invocations), max 379/58 ms; mean function output 57,732 bytes per warm invocation. Budget: initial TTFB ≤800 ms, LCP ≤2.5 s; warm TTFB ≤800 ms and warm visible proxy ≤1 s; unchanged contact counts, read-only scope and no dispatch. Candidate defers unrelated member import, directory, guardian and template modules, preserves independent permissions, runs associated profile/history/CSV reads concurrently, selects only matching template IDs, omits empty NEW reports (retains mail state and all existing details). STAGE-only bounded count/timing diagnostic; no new collection of identity data. No schema, distribution, provider, invitation or source changes. Independent score remains unverified pending same-deployment measurements, CWV, query/concurrency and other viewport checks; missing metrics are not assigned passing scores.


### Administration access/UX candidate · 2026-12-23
Roles, seasons, facilities, people-access, reference clubs, competitions, provider mapping, and sender settings: active-first review, clearer filters and read-only controls. See [access review](MODULE-ACCESS-REVIEW.md). Target 9.5/10 UX/UI; device, signed-in and timing evidence pending. No verified score assigned.

### 2026-12-23 — Sponsor Finance handoff (feature/sponsor-finance-handoff)
Draft: dedicated structured billing address and email, recipient-source review, permanent Finance inbox, internal request/question notifications, non-payable PDF preview before issuance, grouped gross revenue by event/sponsor/calendar billing year. Legacy free-text addresses are retained and never inferred. Existing eligibility and permissions retained. Synthetic QR/PDF, fake transport, replay and tenant-scope checks added; CI and signed-in synthetic workflow verification are release gates, not claimed complete. No live migration, invoice creation or dispatch.


## 23 December 2026 — People and Teams draft #1117

| Entry route | Baseline | Candidate | Verification |
| --- | --- | --- | --- |
| /dashboard/persons | Reader saw create actions that the API would reject. Weighted score unverified. | Create controls and sheet follow the existing POST permission contract. | d5768dfa passed all four workflows. Signed-in reader, manager and admin review pending. |
| /dashboard/teams | Existing filters work together but only offer one global reset. Accent-sensitive name search. Weighted score unverified. | Removable filter controls preserve the search and other filters. Accent-insensitive memoized search index. Dense team links avoid speculative prefetch. | DOM and eight-width Chromium fixtures cover 48 synthetic teams, long names, keyboard, actual filter scope, reset and empty state. CI, signed-in rendering and comparable performance pending. No access, team status, visibility or roster changes. |

Team filter interaction target is visible feedback within 100 ms with dense data, with no extra requests during filtering. Teams retains existing STAGE theme styling until the shared Copper White tokens are available on the branch base.


## 23 December 2026 — Registration results keyboard focus

| Canonical entry | Baseline | Candidate | Evidence |
| --- | --- | --- | --- |
| /tenant/[tenantSlug]/cockpit/registrations | Shared 30-row window could move keyboard focus to an off-screen new result. | Focus transfers after commit and scrolls the first newly revealed row into view. | Local synthetic Chromium baseline failed and candidate passed at 320 px, 65 records over two load steps. Full signed-in and larger browser checks pending. |
| /tenant/[tenantSlug]/cockpit/registrations/warteliste | The default active-only result scope was subtle. | Explicit matching versus total counts above the paged view, with active-scope label. | Source inspection. Route-level responsive and role review pending. |
| /tenant/[tenantSlug]/cockpit/registrations/archiv | Uses the same window. | Same keyboard behavior. | Shared local fixture passed. Actual archive state pending. |

Redirects under /dashboard/registrations remain unchanged. Existing tenant route gates, locked recipient, email workflow, terminal send restrictions and delete permissions are unchanged. No changes to recipient identity, app data or sending. User interaction target: visible feedback within 100 ms, app-specific measurement pending.


## 23 December 2026 — Membership directory canonical name and validity

On /dashboard/mitglieder the existing 30-row read excludes preferred display name and term dates. Candidate searches and displays the established preferred name when set and shows exact beginning and end from the membership record. The tenant scope, status meaning, eligibility, prefetch policy, permission checks and consent/import entries remain unchanged. No additional queries, just three fields on the existing bounded page projection. Existing tests exercise reader gating, page clamps, filters and empty states. Added eight-width Chromium fixture and focused read/formatting test. CI, signed-in comparative and performance evidence pending. Target: 100 ms visible feedback and 300 ms warm results under comparable conditions.


## 23 December 2026 — Invoice recipient pagination focus

/dashboard/finance/invoices uses a bounded 25-row picker with separate page and matching-all selection, selection outside filters and explicit review. The candidate focuses the newly displayed results after intentional pagination and identifies the range. This avoids losing keyboard focus when the next or previous button becomes disabled on the last or first page. Selection scope, hidden and edited recipients, undo, eligibility, billable group rules, invoice creation and confirmation code are untouched. Extended Chromium fixture checks paging focus and identical selection in the 1001-recipient case, across 320–5120 px. CI and actual signed-in comparative measurement pending. Interaction target: visible feedback ≤100 ms with no extra network or mounted recipients.


## 23 December 2026 — Tenant roles overview metadata

/dashboard/administration/roles already hides archived roles by default and uses the tenant read and delegated manager controls. Candidate counts tenant role assignments with active tenant membership in the database instead of returning every join-row ID to the application. Shows precise assignment labels and last update on both desktop and phone. Date uses the club workspace's Europe/Zurich format. Role gates, assignment policy, management controls, sort options and locking semantics are preserved. Added focused count projection test and an eight-width Chromium fixture. CI, signed-in reader/manager and realistic data performance are pending. Compare warm role list reads with 1000–5000 assignments against 300 ms budget, and confirm stable 100 ms scope feedback.


## 23 December 2026 — Task management results pagination

Show the result range above the current list when multiple pages exist. Page links retain existing query filters, point to the result count, and load when selected. The current page label and a one-page result avoid redundant controls. The exact component and filter navigation passed a local Chromium fixture at eight widths, including a keyboard transition after page 30. The fixture uses native links in place of the Next.js adapter. Follow-up exact GitHub CI, signed-in Next.js navigation and desktop/phone/ultrawide timings are pending.


## 26 December 2026 — Organisation, operations and private records

Feature branch only, code through a5a892db. Local synthetic evidence under controlled adapters. Follow with the signed-in STAGE checks below.

- Organisation. Local production-mode React static render of SeasonAssignments for 250 synthetic teams with one primary assignment each and 80 units. Same fixture in ddf3e096 and the new single editor. HTML dropped from 1,159,299 to 19,313 bytes, options from 21,000 to 334 and forms from 500 to 2. One cold sample and 25 subsequent renders per version on the same host. Cold 91.65 to 8.12 ms, warm median 39.38 to 1.13 ms, p75 71.42 to 2.55 ms, p95 95.49 to 3.78 ms. Component only. No Next payload, network, TTFB or field measurements. Local Chromium inspected 320 through 5120 px, conflict resolution and keyboard use. Two browser contexts at 320 and 1440 px exercised the real editor and save handler with a temporary SQL adapter. One stale edit was rejected. Primary, secondary, promotion and order persisted across rereads with four audit records.
- Material and forms. Synthetic Chromium form controls with actual server handlers against temporary PGlite covered a stock item, submission, handback with reason, correction, approval with issue, partial return and fresh reads at five widths. Session and directory adapters were synthetic. SQL scenarios checked stock competition, duplicate prevention, rollback, stale templates and scoped queues.
- Private cases. Synthetic Chromium with a local action bridge and PGlite at 390 and 1440 px exercised ten revisions and four reloads through assignment, recorded outcome, closure, archive and reopening. Separate actor and tenant denials passed. Synthetic list and detail checks over 300 cases with ten revisions each measured 25.51/84.05 ms and 4.76/26.69 ms respectively for median/p95 on the temporary database. No hosted latency claim.
- Sponsor documents. Inline retries retained the selection on conflict. Synthetic UI checks at eight widths, tenant and sponsor isolation, pending rejection, fixture clean scan, restricted retrieval and archive/restore passed locally. No real scan evidence. Keep pending files inaccessible.

Next check the exact candidate build, signed-in access, persistence after real route reloads, tenant and role boundaries, keyboard and phone layout, and response timings on the isolated STAGE alias. No public-site release, dispatch or scanner activation.


## 26 December 2026 · 01h Zurich · Overnight candidate 0f17da6a

Local verification only. Synthetic inputs, stubbed identities and temporary PostgreSQL via PGlite. Target score 9.5/10. Hosted UX, accessibility with the full shell and end-to-end performance remain unverified. Do not infer a score from passing component checks.

- Organisation. Chromium component checks at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 px for team/site selection, audiences and unit functions. Site approval and seasonal SQL checks include two writers, stale projections, duplicate save, independent approval, opt-out, secondary promotion, ordering, audit and rollback. Unit function lifecycle tested with mocked Prisma. No public rendering or messaging. Recipient counts tested with synthetic eligibility, guardian and preference inputs.
- Website picker performance. Synthetic 80 units and 250 teams with nothing selected. Same local static-render driver with one cold and 25 warm samples per version. Budget under 55,000 bytes, one form. Earlier picker 70,593 bytes, cold 55.47 ms, warm median 6.40 ms, p95 25.62 ms. Candidate 5,491 bytes, cold 3.38 ms, warm median 0.99 ms, p95 3.09 ms. HTML only. Props, Next serialization, hydration and transport remain unmeasured.
- Materials and forms. Chromium plus synthetic SSR/action adapter at five widths for create, draft, submit, request correction, edit, resubmit, approve with one stock issue, partial return and fresh reads. SQL checks for invalid or duplicated batches, rollback, reviewer binding, private drafts, dated returns and conflict protection. Eight-width component checks for field order, preview answer exclusion, keyboard selection, ambiguous controls, retries, stale lock and consent subject reset. No legal signature or canonical consent change.
- Discipline. Chromium plus PGlite at 320, 390 and 1440 px with 14 revisions including create, edit, start, assignment, delegated result, correction, independent confirmation, note, close, archive, selective access withdrawal and reopen. Removed account denied on detail/history and write, zero list results. Other-tenant and unrelated-account denial, competing revisions, deactivation and impersonation checked separately. Repeated synthetic seed kept nine cases and 31 revisions in temporary storage. No hosted seed. With 300 cases and ten revisions each, final 25 paired reads had list p50/p95 19.08/31.90 ms and detail 2.34/5.00 ms. Local timings vary, no hosted latency inference.
- Sponsor details. Synthetic SQL and eight-width UI checks for restricted retrieval, retained selection after failed save, active/archive filters, deduplication, pending lock, exact digest fixture scan, sponsor and tenant scope, archive, restore and inactive sponsor. No real scanner execution. Keep pending files locked.

Next verify the integrated Next build, authenticated shell and permission boundaries on the isolated STAGE domain. Include real browser reloads, focus and screen reader behaviour, responsive layouts, and request timing. Do not replay migrations or expose case contents.


## 26 December 2026 · 02h Zurich · Organisation and private workflows

Local evidence for feature code e7ab86b8, with synthetic data, mocked session and shell boundaries. The 9.5 target remains unscored pending authenticated checks.

- Organisation. Verified seasonal saves, competing revisions, promotion, inactive primary, audit and rollback. Team search opens the correct editor through collapsed ancestors. Chromium includes 70 units and widths from 320 to 5120. Website preview checked opt-out, missing ancestors, repeated sibling labels, changed source records, stale approval, carry-forward as draft, independent review and seven revisions across seasons. The website consumer remains unverified. No publication. With 80 units, 250 teams and no selection, isolated SSR markup length fell from 70,593 to 5,669 against the earlier local baseline. Across 25 warm renders the new median was 0.78 ms and p95 1.25 ms. This excludes navigation and app layout.
- Forms and stock. Checked private draft archive and restore, stale edit and submit, target scoping, same-reviewer changes, withdrawn consent, reviewer revocation and inactive applicant. Checked oversubscription, atomic approval, duplicate commands, partial return, repairs, due extensions, zero count with outstanding stock and unchanged count. Seven server-rendered states × eight widths from 320 to 1440 × two palettes with repository styles, no horizontal overflow detected in 112 Chromium checks. The form list SQL retained the same 325 summaries as an earlier baseline and omitted answers and notes. Serialized JS length 63,783 vs 1,082,463. PGlite query median 7.87 ms and p95 12.01 ms across 35 timed pairs after five warmups.
- Vorfälle & Disziplin. Local Chromium and PGlite at 320, 390 and 1440, 14 persisted revisions with reload, edit, assignment, hand-back and independent completion, closure, archive, reopen, access withdrawal and history search. Removed user denied reads and writes, zero visible count. Foreign tenant and unrelated user denied. Synthetic seed executed twice only in temporary local storage, nine cases and 31 revisions. With 300 synthetic cases and ten revisions each, 25 paired reads gave list median/p95 8.63/12.62 ms and detail 1.68/4.68 ms. Local samples vary between runs.
- Private sponsor documents. Verified metadata denial on mid-read revocation, content denial on mid-download clearance loss or archive, isolation, deduplication, pending lock, restricted link, restore and eight widths. Clean result simulated for fixture bytes only. Keep files blocked without a trusted scan.
- 143 focused tests across 37 files passed. Local esbuild linked six server entries across 56 files with 69 other local dependencies external. Checked 17 client roots with action stubs and found no unexpected direct server imports. This leaves the full application build, generated types, live session boundaries, authenticated keyboard and screen reader paths, and end-to-end performance open.


### 26 December 2026 · 03h Zurich checkpoint for private workflows and isolated integration

- Source cb5e3dd6100781317caae3a87b43474a1049def1. Matched all 105 changed non-doc files since eccf6e2b to GitHub ignoring trailing whitespace. All 96 scoped TypeScript sources matched the local locked test tree. Generated Prisma Client 7.7.0 and Next route types against the branch schema. Passed 157 tests across 37 files with the repository Vitest config and setup. ESLint 96 files clean. SWC 59 server and 20 client/action inputs. No diagnostics in the changed files or generated routes. The partial project type check still fails in other sources, including 138 unresolved imports. A complete application checkout, build and CI remain unverified.
- Built and ran a separate local Next 16.3.4 webpack fixture. Real incident, material and forms pages, the internal website review panel and sponsor document UI and route. Synthetic shell, session, permissions, directory and PGlite database. These checks do not verify hosted authentication, the entire organisation or sponsor page, or a visual score.
- Node 24 fixture generation and two local SQL passes produced nine cases and 31 revisions. Wrong database, tenant mismatch and absent or ambiguous admin rejected. List at 320, 390, 768 and 1440 showed seven open, two overdue, one closed and one archived. Checked all nine marked details, reload and filters. Unrelated admin and foreign tenant saw zero cases and 18/18 denied detail requests returned 404. Only the supplied URL identifier appeared in Next route metadata. No case text or other test case IDs.
- Chromium and local SQL verified 14 incident revisions including delegated work, feedback return, resubmission, closure, archive, reopen, selective revocation, stale edits and private comparison. Separate inactive-lead exercise confirmed creator recovery and denial after the former lead regained their role. At 300 synthetic cases of 10 revisions, 25 local samples yielded list p50/p95 9.13/16.18 ms, detail 1.91/4.33 ms. Directory stubs, no network.
- Browser tests covered template v1/v2, assignment, acknowledgment, reasoned rejection, privacy, resubmission, one issue despite stale approval, partial return, reload and issue input reset. One six-second stock wait timed out under parallel load. Two separate retries passed unchanged. Website checks included private team exclusion, independent review, withdrawal, reapproval and next-season suggestion.
- Sponsor PDF upload, reload, wrong role, tenant and sponsor, archive, restore and pending download denial passed locally. Trusted scan remains unverified. Keep pending and failed documents locked. No hosted changes.


### 26 December 2026 · Show seasonal team assignment history inline on demand

No initial history fetch. Scoped tsc, 98-file ESLint and ten targeted tests passed. 250-team editor at 320–5120 px, keyboard open, long labels, isolation on team switch, denied response and stale write checked in Chromium. Disposable generated Prisma fixture, 25 reads, p50 29 ms / p95 47 ms (local only, 22 SQL statements without request caching). No hosted rating.


### 26 December 2026 · Load material choices only for requests that need them

Eliminated two eager catalogue queries on ordinary forms. Six focused tests, scoped TypeScript and lint passed. Local Next fixture checked that initial form HTML contains neither the seeded team nor the article, with successful submission, return for correction, approval, concurrent stale rejection and partial return. 320–5120 px and keyboard retry checked. Local results only.


### 26 December 2026 · Compact incident filters on phones and distinguish private PDF actions

21 focused checks plus loopback Next route tests with disposable PostgreSQL-compatible storage. Nine synthetic cases persisted and denied across all details to unrelated and foreign administrators. Browser tested pending PDF upload, refresh, archive, restore and blocked download. Hosted clean scanner not verified.


### 26 December 2026 · Prioritise older approvals and align request and stock times with club days

46 local club operations tests passed including DST, rollover at midnight, name search, 320px sorting and pagination. Synthetic Next browser routes covered review, resubmission, stale approval, partial return, template version pinning and refusal. Type check and ESLint on selected source passed.


### 26 December 2026 · Reconcile stock balances with on-demand movement history

48 focused checks passed. Disposable DB verified 25 actual revisions including two attempts on one version, team and person issue, partial return, loss, repair, extension, archive, restore, page boundary, stale cursor and revoked rights. Loopback browser verified 12 → 8 → 10 and a location change. No hosted tests yet.


### 26 December 2026 · Compare website selections with the last internal approval

21 focused checks plus local browser walkthrough. Saved draft, approved with a second administrator, withdrew, approved again, proposed next season, removed a team and reloaded as the other reviewer. The version 5 comparison correctly referred to version 4. 167 selected checks passed, type and lint checks clean in the scoped host.


### 26 December 2026 · Check custom environment isolation under conflicting app settings

186 tests across 38 selected files including all 12 provider categories. TypeScript passed in the scoped build tree and ESLint reported no errors or warnings on 100 files.


### 26 December 2026 · 04h Zurich checkpoint for five private workflows and release readiness

- All 109 non-documentation files changed since eccf6e2b matched the GitHub head and changed TypeScript sources matched the scoped test tree, ignoring final whitespace. 186/186 selected tests across 38 files, scoped TypeScript clean, ESLint 100 files with zero warnings or errors. These checks do not cover the entire application.
- Local Next 16 webpack build of five relevant pages plus document route passed. Non-blocking file-type dynamic import warning via sponsor attachments. Real page modules and permission resolver, synthetic sessions, reduced layout and loopback disposable PGlite schema. No claim of full hosted authentication, Vercel Turbopack build or visual sign-off.
- Nine fictional cases, all details and unrelated and foreign admin refusals after reload. Fourteen case revisions with return, reassignment of work, stale edit, close, archive, revocation and reopen. Team move persisted. Website selection excluded private team, required second reviewer and tracked withdrawal and reapproval. Compared version 5 to 4. Shared guardian recipients deduplicated in preview. No sending.
- Material and requests exercised return for correction, resubmission, stale approval, single stock deduction, partial return, location change, version pinning, acknowledgement and rejection. Separate integration exercised 25 stock revisions and a 504-decision consent history. Sponsor route checked scoped upload, archive, restore and pending refusal. Only a simulated clean scanner contract in disposable storage. Real scanner unverified.
- If scratch survives, sync exact changed source to three-check/ts and four-check/next before reuse. Never deploy these test trees. After rebuilding the local host, run node four-check/sample.cjs then node four-check/real.cjs routes website doc org lazy template smoke. Website goes before org because the latter moves the shared team. Run node four-check/real.cjs with ledger, teams, audience, consent, sponsor and revoke individually. Only one loopback database at a time.


### 26 December 2026 · Explain pending private PDFs when no scanner is configured

19 sponsor tests in five files and focused TypeScript passed locally. Browser checks cover both provider states and verify no pending links while clean links remain available. Actual provider unavailable.


### 26 December 2026 · Surface expired material return dates before a review decision

Local focused Next 16 webpack build, Chromium and disposable Prisma integration passed. Submitted today, sorted by deadline, returned, resubmitted, approved once, stale approval blocked, partial return persisted. Unrelated actor denied. The same run checked sponsor pending lock, archive and restore, nine synthetic incident cases, 14 incident revisions, organisation assignment, internal website approval and template versions.


### 26 December 2026 · Distinguish selection changes from website tree changes

57 focused organisation tests passed including 320px review state. Local Prisma and disposable PostgreSQL-compatible integration proved a repeated tree compares equal and a renamed team differs despite an unchanged selection. Rechecked seasonal history, revoked grant, tenant scope and opt-out invalidation.


### 26 December 2026 · Reuse active stock labels and filter inventory by location and category

10 material tests passed. 500 rows at mobile through desktop, pagination reset, blank category, 70-character label, combined location and overdue searches and keyboard flow. Local focused Next 16 Turbopack route verified persisted labels in new and edit forms, issue on approval, stale approval and partial return.


### 26 December 2026 · Show personal and review deadlines in the confidential incident queues

34 incident tests, scoped PostgreSQL-compatible local matrix for a lead, assignee and unrelated reviewer and real focused Next 16 Turbopack route at 320px passed. Exercised 14 revisions with separate personal and results queues, reload, stale writes, cross-tenant, unrelated and revoked readers.


### 26 December 2026 · Show form changes in preview and skip identical versions

49 workflow tests passed. Focused Next 16 Turbopack and Chromium at 320px tested no-op save, revised field preview, version 2 persistence, version 1 assignment retained, mandatory acknowledgement, rejection and unrelated user denial.


### 26 December 2026 · Align private history and PDF dates with the club calendar

271 tests in 43 files passed, including 100 server preflight/identity/policy tests. Focused tsc passed. ESLint on 101 files returned zero findings. Disposable local Prisma/PGlite integration suites passed for seasonal links, audience, consent, revocation, cases, concurrent ledger and sponsor route. Focused Next 16 Turbopack build and all six local browser surfaces passed 320 to 2560px. Reduced shell and synthetic sessions, not full app or hosted verification.


### 26 December 2026 · Add a read-only rehearsal check for the isolated fixtures

Local PGlite execution under BEGIN READ ONLY repeated successfully. Wrong database and wrong tenant returned no rows. A denied grant or changed reader set on a disposable test copy failed its respective check. No hosted database action.


### 26 December 2026 · Keep the active organisation view across season changes

Disposable two-season Next and Prisma test changed from A to B in Liste, then back in Übersicht. A primary move and history reload passed. Focused Chromium also checked Organigramm in the submitted form.


### 26 December 2026 · Prioritise request creation and bring the forms inbox into view on phones

Local reduced-shell Chromium 390px capture places search panel at y=223 instead of 363. Verified 320, 390, 1440, 2560 widths, template version retention, return for correction, single approval issue, stale review denial and partial return. No hosted UX rating.


### 26 December 2026 · Audit template versions inline without exposing old field text

Focused build, lint, types and 272 tests passed locally. Next, Prisma and disposable PostgreSQL exercised version 1 assignment retained after edit, archive and restore. Another run with matching template IDs in two tenants checked 23 revisions in three pages, closed access on a changed actor and cross-tenant redirect with no history returned.


### 26 December 2026 · Add a selected organisation unit directly to the private audience preview

Local reduced Next shell with two seasons, active unit, scoped grant and explicit COMMUNICATION_CLUB_SEND denial passed. Denying only TARGETS_MANAGE does not revoke the separate communication grant. Browser coverage verifies retained choices, focus, roster reset, no automatic request, no duplicate, unavailable units and absent provider.


### 26 December 2026 · Keep overdue stock and filters together on narrow displays

Synthetic Chromium component, 500 articles with 16px padding. First result moved from 305px at 320 and 390 widths on 520d1cc7 to 221px at both. Corrected an intermediate 329px regression on 320. At 1440 width the added exact filters use a second line, moving the result from 109 to 165px. 24 alternating searches and clears per width after warmup. Two-frame synthetic feedback p95 at 320, 390 and 1440 was 35/35/34ms versus 35/37/51ms, within the 100ms lab budget. No horizontal overflow in these samples. Device INP and hosted sign-off pending.


### 26 December 2026 · Exercise paged template history and stale snapshot removal in Chromium

273 focused tests across 43 files, TypeScript and lint on 101 sources passed. Separate disposable route test checked a switched actor (404) and foreign tenant redirect with no history data.


### 26 December 2026 · 05h Zurich checkpoint for isolated integration and browser coverage

- Local source checks for 283a3f56. 111 non-documentation files versus eccf6e2b matched GitHub ignoring final whitespace. All 63 changed non-test TS/TSX sources matched the reduced build tree. Scoped TypeScript passed. ESLint on 101 files had zero errors and warnings. Vitest 273/273 in 43 files, including permission and isolation checks. Focused Next 16.3.4 Turbopack build passed with real page modules, synthetic local sessions, reduced layout and disposable Prisma/PGlite storage. A complete authenticated application build and hosted design sign-off remain pending.
- Local 320 and 1440px runs each passed all 14 incident revisions including switched-account note rejection, stale write, assignment, measure feedback and correction, close, archive, revoke, reopen, history lookup, reload and denied non-reader and foreign context. All nine synthetic details reloaded with seven open. No sensitive markers seen in the tested application logs. Three test drafts and nine stock details each opened at both widths. A second admin saw no drafts and received three direct 404s. Missing inventory grant returned 404, an authorised fixture saw all nine.
- Organisation season change preserved Liste and Übersicht. Unit picker passed with and without the required communication permission. Membership, guardian deduplication, consent evidence and preferences, reviewer role loss, history, seasonal move, opt-out and internal website reapproval passed locally. No public site integration or outbound activity verified. Forms used 23 synthetic versions, retained earlier assignments, validated acknowledgements and returned no old wording to the history control. Separate 504-event consent history and guardian-evidence check. Internal acknowledgements are not legal signatures and historical evidence does not grant publication rights. Material correction, one issue despite stale approval, partial return and competing issue checks passed. PDF route verified pending denial, scoping, digest check, archive and restore with simulated scanner outcomes only.
- Reduced local Chromium check at 320/390/1440/2560 showed no document overflow on six surfaces. Cold organisation TTFB 1133ms, warm observations up to 197ms across routes. No hosted LCP, INP, production parity or 9.5 rating inferred. Full checkout unavailable here. If scratch persists, use three-check/ts for focused tests and five-check/next only as a synthetic harness. Never deploy either. After source sync and build, run node five-check/sample.cjs, then node five-check/real.cjs routes website doc org lazy template smoke journey with RUN_ID set. One DB process at a time. Separate suites in five-check include historic historic, routes case320, routes case1440, ledger, teams, dates, audience, consent, sponsor and revoke.


### 26 December 2026 · 06h Zurich checkpoint for the isolated STAGE release and verification

- The isolated build completed Next.js 16.3.4 compilation and hosted type checking. Dynamic routes included all five areas and private sponsor documents. Preflight warnings BILLING_ENCRYPTION_KEY_MISSING_PREVIEW and FINANCE_EXTERNAL_DISTRIBUTION_NOT_READY remain. Installer reported 79 dependency advisories (2 low, 17 moderate, 56 high, 4 critical). Triage separately. No automatic dependency changes.
- Exact tested application sources from b5b7dd80 plus subsequent regression tests. 310/310 across 49 focused Vitest files, focused TypeScript and ESLint for all 7 test files changed this session passed. No full-repository CI result. Added checks include 81 seasonal link combinations, stale actor and version handling, hidden history, PDF validation and repeated submission. German test guide in SCE-STAGE-TEST-20261226.md.
- Local reduced Next.js shell, synthetic sessions, Prisma and disposable PGlite only. At 320 and 1440 px, 14 case revisions covered edit/compare, assignment, measures, corrections, resolution, archive, access removal, reopen and reload. Three simultaneous pairs of notes each had one winner. A revoked tab could not append or reload private content. Category edits conflicted safely. Verified all 21 fixture details and lists. Also tested inventory adjustments, partial returns, repairs and history, duplicate issues, approval atomicity, three draft round trips with one administrator, independent reviews with synthetic accounts, rejection and resubmission, consent and guardian history, menu opt-in and withdrawal, team history, audience deduplication and sponsor quarantine, archive and restore. Clean scanner evidence simulated locally only.
- 70 local axe checks had zero automated violations or horizontal overflow. Separate contrast checks passed for 2,647 measurable text samples and excluded 152. Six direct record links opened at 320/390/1440 px. Organisation views and synthetic sponsor section opened at 320/1440 px. On the local fixture, 25-run p95 for team history was 60.2 ms and for consent preview 66.6 ms. Local results cannot establish hosted performance, complete accessibility or a 9.5 UX rating. If scratch persists, six-check contains the additional local smoke evidence. Never deploy the reduced harness.


### 26 December 2026 · 07h Zurich release checkpoint and regression tests for revocation and stock movements

- 07h verification used unchanged application code b5b7dd80. All 310 targeted checks across 49 files passed, including 17 browser checks after restoring Chromium in scratch. The 32 Node checks and 19 Vitest tests against disposable PGlite 0.4.1 also passed. All new scripts passed ESLint with zero warnings. No application dependency changes. The offline suites exercise parameterised SQL with simulated sessions and account lookups. There was no GitHub Actions run for the deployed commit.
- All 15 local integration groups passed in the reduced Next.js shell with synthetic sessions, loopback Prisma and PGlite. Cases covered 14 revisions at 320 and 1440 px including edit, assignment, action review, closure, archive, removal and reopening. Approval races produced one issue. A competing stock change rolled the decision back. Real actions retained assigned template versions, required acknowledgment and prevented partial replay. Seven direct record links worked at 320/390/1440 px, including keyboard focus. Search, category, status and stock filters matched the samples across 320/390/1440/2560 px.
- With 42 units and 66 seasonal teams, ten secondary links did not inflate the 62 assigned teams. Four missing primaries were flagged. Search, the three structure tabs, season switching, a nested menu preview and disabled private/unmapped team selections passed at all four widths. No public website change. A fresh 70-state contrast sample passed for 2,643 text runs over solid layers plus 138 using sampled rendered backgrounds. Ten transparent runs were excluded, four hidden separators and six disabled controls. This is a lab sample, not an accessibility certification.
- Local Chromium over loopback, no throttling. At 320 and 1440 px all 11 pages of each list accounted for exactly 257 cases, 253 requests and 259 stock items. Private draft, revoked case and foreign tenant sentinels were absent from list responses. Search-to-two-frames p95 across 25 samples per view was at most 56.1 ms. With a 390 px viewport and 25 warm navigations per route, TTFB p95 was 129.3 ms for cases, 119.1 ms for requests and 140.1 ms for stock. The first route on a fresh local server exceeded the 800 ms budget twice, cases at 2,043 ms and stock at 1,549 ms when started first. Do not extrapolate these local measurements to hosted latency. Hosted sign-in, cold-load performance and the 9.5 targets remain unverified.

### 26 December 2026 · Material, private cases and organisation checkpoint

- Application revision `a2ba4e8859e94c609797007de00938fd1b72a32a` against `4ead1c8f`. Focused suite passed 90 checks in 15 files, including six synthetic Chromium flows. One SQL fixture-generation check was deliberately excluded. Coverage includes stock issue scope and archive action visibility, due and repair destinations, native validation and switch reset, private case filter and action targets, actor and tenant denial tests, hierarchy expansion and team lookup, season view, audience selection, review opt-in and existing permission gates. Baseline stock browser test expected a checkbox after the previous change to a switch. Updated selectors exercise the actual switch semantics.
- Compared browser components at 320, 390, 1440 and 3440 CSS px (880 px height, local headless Chromium, no throttling, synthetic 259 inventory items, 257 cases and 70 units). Twelve alternating search samples per revision, view and width, from input dispatch to the second animation frame. Baseline/candidate p75 in ms: stock 27.7/27.8, 31.7/30.1, 28.2/28.4, 78.1/85.0. Cases 28.4/29.9, 29.8/31.9, 28.5/25.5, 36.3/43.1. Hierarchy 31.7/31.7, 29.3/30.9, 31.8/31.4, 60.2/60.1. Candidate worst was 169.8 ms in ultrawide stock. The target is p75 ≤ 100 ms for this local interaction proxy. No document overflow in the tested views. Fit and zoom worked at each width. The fixture chart shell went from 616 to 458 px with a visible root and collapsed deeper branches. This lab uses a reduced shell with stubbed dialogs, no authenticated network or database. Hosted timing, full CI, manual accessibility, permission acceptance and all quality scores remain open.

### 26 December 2026 · Kaderplanung and seasonal roster assignment

- Candidate `ad9e7b7d033a5c7e4df81c7c8d7ce91978d36b04`, compared with `9f1ecb09`. Focused TypeScript and lint were checked. 103 tests passed in 20 files, one SQL fixture-generation check was excluded. Synthetic flow and mock coverage includes tenant and role scope, revoked rights, age eligibility, add confirmation, stale preview, existing destination conflicts, serializable transaction configuration, duplicate prevention and aborting a partial batch. The browser verified that the planning draft only affects projected counts and triggers no network request. Existing inventory, case and guardian-preview tests also passed. Mock transaction tests do not demonstrate hosted database behaviour.
- Chromium component smoke at 320/390/1440/3440 CSS px without document overflow. Separate synthetic search-to-two-animation-frames sample (5 interactions per width, 284 players, 42 upcoming teams, 20 visible rows, no network) yielded 90.3 ms aggregate p75 against a provisional 100 ms interaction budget. This is a new workflow, so there is no directly comparable deployed baseline. The chart and underlying Material and Disziplin modules retain the previous checkpoint's evidence. Hosted page timings, signed-in tenant/role checks and quality scores remain unverified.

### 26 December 2026 · Kader lifecycle and comparable seasonal sizes

- Candidate `6626a537bcfb7d3011b4c77ba0c0e10eced8c329`. 117 synthetic/local checks passed in 23 files and one fixture-generation check was omitted. Another 63 deployment guard, preflight and provider policy tests passed. Focused TypeScript and ESLint passed. Tests cover explicit confirmation, stale or revoked previews, target conflicts, audit/transaction path, preserving other roles and historical seasons, and staff assignments with both access flags off.
- Local Chromium verified live-role affordance and workflow states at 320/390/1440/3440 CSS px without document overflow. Planning comparison was exercised with 284 fictitious players, 42 upcoming teams, 20 visible persons and five search samples per width. Synthetic p75 was 40.5 ms from input dispatch to two animation frames against a provisional 100 ms budget. This is a component fixture with no hosted DB or network and a refreshed test runtime. The wider comparison and last compact scrolling change were rechecked separately. Hosted signed-in acceptance, actual database transaction integration and hosted performance remain open.

### 26 December 2026 · Club communication editor, audience preview and Sunrise 03

- Application `fec3383d`. Compared the previous Versand list with the canonical editor entry, removed eager composer bootstrap from the list, kept search and status actions available in empty results, and separated planned messages from unscheduled drafts before pagination.
- Local Chromium with synthetic data, de-CH and no external requests. Audience and composer fixtures stayed within the viewport at 320, 390, 1440 and 3440 CSS px. Verified hiding person details and personalisation on selection changes, out-of-order responses, an error state, keyboard activation of the audience switch, rejection of an empty audience and a draft-only save. The fixture does not exercise authenticated workspace navigation or a hosted database.
- The original Sunrise `3bdf1987` colour stops are retained. On white, the stops have contrast ratios of 4.71:1 and 2.09:1. The labelled navigation uses the decorative gradient. Chromium verified a solid white primary-action icon, semantic status ink, solid ink for the icon-only remove control, and forced-colours fallback. Five communication navigation entries were checked in the fixture. Global mega-menu rendering, hosted performance and the 9.5 quality target remain unverified.

### 26 December 2026 · Kaderplanung and Staff checks

- Private Kaderplanung retains the side-by-side active and upcoming season, searchable lists, bulk proposals and projected counts. The explicitly saved draft is owner-scoped. A changed canonical roster produces a conflict the editor can filter and resolve. In a synthetic Chromium fixture the comparison, saved-draft conflict and inline Staff management fit 320, 390, 1440 and 3440 CSS px. The fixture verified keyboard switches, explicit save and preview confirmation.
- In the local benchmark with 284 fictional people and 42 teams, both the pre-change and post-change comparison recorded search-to-two-frames p75 in the 32–34 ms range across 20 interactions. The save RPC, production latency and the 9.5 UX target remain unverified. The in-memory SQL test applied the additive draft migration and exercised key isolation, compare-and-swap and constraints. No STAGE schema was changed.

### 26 December 2026 · Club message and campaign editors

- The existing editors offer the same German purpose choice, require an audience and explain why Partnerwerbung can only be saved as a draft. An accessible switch controls the campaign recipient preview. The legacy draft routes retain their existing entry points.
- Synthetic Chromium covered 320, 390, 1440 and 3440 CSS px, keyboard audience controls and stale preview handling. Club and campaign fixtures exercised purpose changes, draft persistence, recipient preview restrictions and the explicit audience requirement. The regression also covered roster, inventory, discipline and the Sunrise icon contract. Full authenticated navigation, hosted latency and the 9.5 target remain unverified.

### 26 December 2026 · Structure roster primary team

- Primary and additional labels share the existing roster row with the person avatar and sporting role. On narrow screens the row keeps a short, 44 px edit control. The form shows the full selected action and the former and new primary team before confirmation. Local Chromium checked 320, 390, 1440 and 3440 CSS px, keyboard switch operation, the explicit save step and a blocked additional-team selection. Service tests checked the audit entry.
- Local Chromium open and close benchmark with 80 fictional row entries, four viewport widths, 40 interactions per variant and no network. Click to two animation frames was 32.1 ms p75 on the baseline and 32.2 ms on the candidate, below the 50 ms local fixture budget. This measurement excludes server actions, database time and mobile device throttling. Hosted performance, customer themes and the 9.5 quality score are unverified.

### 26 December 2026 · Posteingang navigation and selection

- Chromium checked 320, 390, 1440 and 3440 CSS px. At 390 px the five links and the primary action fit in two rows. Tested active focus, correct composer destinations, no duplicate action on the editor routes, white ink on the main action, labelled Sunrise gradients on white, semantic status colour and forced-colours fallback. Inbox selection toggles by keyboard and exposes a mixed state for the bulk action.
- Local Chromium navigation benchmark used 40 section switches per variant over four viewport widths, without network or throttling. Click to two animation frames was 32.0 ms p75 before and 32.1 ms after against a 50 ms fixture budget. This measures local feedback. Login, routed server data, signed-in mobile, all global mega menus, customer themes, hosted latency and the 9.5 score remain unverified.

### 26 December 2026 · Global Sunrise integration

- `1ee44c9b` uses the existing Sunrise SVGs for the global Versand and Kampagnen destinations. The mapping test covers all five desktop mega menus with all capabilities and single-permission variants. An isolated Chromium render of the actual navigation panel checked all 25 second-level entries in the five menus at 1440 and 3440 CSS px. The fixture verified the shared gradient on white. Earlier browser coverage for mobile inbox selection, the primary button, status colours and forced colours passed again.
- The suite used fictional fixture data and intercepted connections. The 9.5 score, signed-in workflows, mobile device performance and customer-themed hosted rendering remain unverified.


## CR083 · Meine Aufgaben candidate (29 December 2026)

Baseline STAGE 909eadbe; [target and spec](SCE-CR083-MY-TASKS.md). First slice: fresh exact own-account assigned Task count and five-row preview on server request, status and deadline, canonical task-filtered link and error/denial separation. Focused tests and migrated disposable database passed. Existing native client checks pass. Current live STAGE unchanged. Synthetic browser test cannot launch local Chromium; signed-in desktop/mobile, visual comparison, uninterrupted cross-account freshness, exact urgency summary and baseline/candidate performance are unverified. UI / UX / workflow / overall / performance all **Unverified**; release HOLD.


### CR083 checkpoint 3 · task urgency summary

Exact remote draft baseline `d8a2be63`, same canonical role/tenant predicates, bounded preview and aggregate query round trips. See [implementation, scope and QA evidence](SCE-CR083-MY-TASKS.md#implementation-checkpoint-3--exact-tenant-day-task-urgency-29-december-2026). The summary and date-label logic are tested locally, including migrated database and DST fixtures; separate attention rollup, active cross-device freshness, signed-in desktop/mobile and measured performance remain open. The existing local browser executable cannot launch. UI / UX / workflow / overall / performance remain **Unverified**; release HOLD.

## 29 December 2026 · Global search organisation-unit checkpoint (CR081)

Current STAGE source base 909eadbe; approved [desktop/mobile target](../design/targets/CR081/global-search-v1.webp) retained. Minimal type-specific title and route in existing dialog; no new surface or permissions. [CR081 evidence](SCE-CR081-SEARCH.md): 44/44 scoped tests, actual synthetic migration-backed ACL route, lint/TS and 14 entry budgets. Shell estimate 54,825/57,000 gzip bytes. Warm local unit n=12 p50 55.67/p95 126.66 ms; old provider absent, not comparable baseline. Mounted interaction tests are not screenshot evidence. Real signed-in synthetic-role portrait/mobile, desktop and ultrawide, tenant themes, full search journey, large data/real network performance and independent 9.5 dimension ratings remain unverified. **HOLD** until complete; no live deployment.

## 29 December 2026 · Global search document metadata (CR081)

Retained [owner-approved target](../design/targets/CR081/global-search-v1.webp) and existing responsive accessible dialog, added typed document result and explicit scope hint. [CR081 evidence](SCE-CR081-SEARCH.md): 50/50 local tests (14 migration/route), scoped TypeScript/ESLint, entry budgets 14/14; shell 54,934/57,000 gzip bytes. Loaded full-suite document warm n=12 p50 312.48/p95 972.98 ms exceeds target; no quality or release pass. Document-only repeat n=12 p50 235.18/p95 426.59 ms still above target. ACL profiling/representative capacity pending. No baseline document implementation existed; no speedup claim. Signed-in theme and device geometry, cold/network and representative capacity, integrated build, independent 9.5 UI/UX/workflow/performance/security/overall ratings remain **HOLD**. No deployment.

## 29 December 2026 · Workspace search ACL performance (CR081)

Technical-only follow-up to approved [desktop/mobile search](../design/targets/CR081/global-search-v1.webp); no UI/contract change. Same-route previous/current paired static fixture, 57 and 1,000 active clean documents: 19→11 ORM operations each, p50 163.57→79.37 and 314.08→252.68 ms; candidate p95 559.74/648.01 ms exceed 300/400 ms gates. 107 distinct local tests incl. dynamic ACL/role/identity/ancestor and capacity. Scoped TypeScript, changed-file ESLint and all 14 initial entry budgets passed (shell 54,934/57,000 gzip bytes). [Detailed measurements/limitations](SCE-CR081-SEARCH.md). Hosted/dynamic capacity, cold/network, signed-in and integration QA and independent 9.5 scores HOLD. No deployment.

### CR021 · Canonical Infoboard publication follow-up (29 December)
Technical-only server boundary; no new visual design or route. See [checkpoint](SCE-CR021-PUBLICATION-CHECKPOINT.md), including fixture results and unresolved integrated performance/desktop/mobile gate. Status HOLD; no 9.5 score claimed.


### 29 December · Adaptive club navigation

CR084: implemented persistent 252px desktop sidebar, 72px tablet rail and mobile tabs/Mehr against owner-approved v2. New geometry/browser suite in draft CI; local model/mounted evidence is not real authenticated UX, theme, accessibility or user task-time acceptance. CR001/016/081 improvements verified separately. Quality 9.5 and STAGE HOLD. [Evidence](SCE-VERIFY-NAVIGATION-BATCH-20261229.md).
