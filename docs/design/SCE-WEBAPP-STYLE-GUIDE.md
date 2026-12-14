# SCE webapp style guide

13 December 2026 · Approved visual direction for future page reviews. The reference is the German **Finanzen → Übersicht** screen supplied by the owner, with Rechnungen at the upper right, the financial outlook, a single attention row, a season selector and two charts. This page defines the visual target. Acceptance is recorded separately per route in the [quality roadmap](../roadmap/PAGE-QUALITY-ROADMAP.md).

## Anatomy

```text
Dashboard  ›  Finanzen
FINANZEN                                           [ Rechnungen ↗ ]
[ Übersicht ]   Rechnungen   Banking   Finanzplanung   …
───────────────────────────────────────────────────────────────────
 Financial outlook   ·   short status
 Main figure       |  Metric switch + comparison bars | Dated actual
───────────────────────────────────────────────────────────────────
 Attention         |  One issue and its consequence   | Repair action
───────────────────────────────────────────────────────────────────
 Presets             ‹  Selected dates  ›             | Period result
───────────────────────────────────────────────────────────────────
 Monthly trend                    | Breakdown by reporting group
```

Use this reading order on overview pages. Preserve useful space between groups. Omit irrelevant rows. A member directory needs a search and roster filters where Finance has date controls. A creation form needs its step, validation and save action. Preserve the actual tenant logo, role-aware links, account avatar and safety notices. Sample-data labels and browser overlays are outside the product.

## Visual values

Use the [shared layout](../../app/warm-layout.css) and [global tokens](../../app/globals.css) as the implementation source. Values below are CSS pixels. The supplied desktop capture may be zoomed.

| Element | Standard |
|---|---|
| Canvas | Warm beige, lightest on the right. A 16% copper radial glow at top left over a 118° gradient from #E8DAC7 through #F4EDE3 at 46%, #FCF9F4 at 82%, to #F1E6D7. Keep navigation light. |
| Tactics | Keep the [full drawing](../../public/images/branding/sce-chalk-play.svg) intact with its 728 × 300 frame and transparent margins. Centre one fixed drawing in the viewport on short and scrolling pages. Use the smaller of 94% width, 164svh and 120rem. Use 18% opacity for workspaces and 10% on the authentication canvas. For deliberate placement between sections or after a form, use the inline example below. |
| Paper | White panels, fine #E4DDD3 borders, 20px outer corners. Use an ivory-to-white wash for the leading summary, #FBF8F4 for segmented tracks and #F3EEE7 for secondary surfaces. Reserve shadows for elevation or the selected segment. |
| Type | Inter for controls, body and numbers. Barlow Semi Condensed bold italic uppercase for the page title only. Use navy #18304A and muted slate #52647A. Aim for 32–36px desktop page titles, 16–18px section labels, 14px body, 12–13px metadata and 36–42px leading figures. Use tabular digits. |
| Primary action | One clearly labelled copper button with white type, 12px radius, 16px side padding and 10px icon gap. Reference tone #A3501A. Secondary actions have a white fill and fine border. Allow 42px height on desktop and at least 44px touch targets on phones. |
| Tabs | Sentence case, semibold. Active module tab uses white paper with copper text. Inactive tabs sit directly on the canvas above a subtle divider. Use a solid copper active period preset and a white selected metric within a neutral track. |
| Meaning | Signed positives #106953, negatives #AC382D, zero neutral. Keep signs and explicit text. A positive expense change can be unfavourable. Show the assessment separately. Use amber for an actionable warning, never a decorative stripe. |
| Icons | Follow the [vector library](SCE-ICON-LIBRARY.md). Small copper line icons, usually 16–20px. Pair identities with PersonAvatar and visible names. Use authorised club and opponent crests. |

## Match scores

Owner approved the local 2–4, 3–1 and 0–0 examples on 13 December 2026 (4bafd90d7). Use neutral grey numerals and backgrounds on both sides. Give only the higher score a slightly darker numeral and fill. Keep weight, size, border and placement equal. Draws use matching greys. Preserve home on the left, away on the right. Use the shared match score presentation and score tokens. This decision applies to scores only.

## Chalk placement

Place the illustration as a sibling between panels, outside any card with overflow clipping. Centre it horizontally and size it to the available width, with a height-responsive cap of 512–736 CSS pixels. Allow at least 12px between the panel and the padded SVG frame. Its own space moves with the page. A single inline instance suppresses the shared background on that page, except the member importer, which uses the shared fixed workspace tactics background (owner direction, 14 December 2026). The 21% opacity is for open sand. Keep the entire cross, both circles, the passing lines and triangle visible. Never use cover sizing or negative offsets.

```tsx
<div className="sce-chalk-play" aria-hidden="true" />
```

Verify both ends of the diagram on narrow screens. Print and forced-colour modes omit the decoration.

## Layout and interactions

- Start with PageShell, SceWorkspaceChrome or the established list pattern, and [SceContextTabs](SCE-CONTEXT-TABS-STANDARD.md). The Finance reference uses a centred 1180px workspace, 16px panel gaps and roughly 20–26px panel insets. Keep the main action level with the title.
- Desktop summary shows the primary figure on the left, explanation in the centre and a dated secondary value on the right. Separate the last column with a fine rule. For warnings, identify the problem, state the consequence and give one repair action.
- At tablet widths wrap controls before labels collide. On phones stack the header and summaries, preserve active-tab visibility, place filters before results, and collapse the chart pair to one column. Keep scrolling within wide tables or charts. Never truncate a monetary sign, task or validation message.
- Make every point accessible by touch and keyboard. Include a textual summary or table, exact units and periods, visible focus, reduced-motion support, and explicit loading, empty, error, denied and success states. Missing observations are distinct from zero. Use the tenant calendar and label frozen forecast dates separately.
- Reference implementation: [Finance overview](../../components/admin/finance/overview.module.css), [period and charts](../../components/admin/finance/trends.module.css), [member import](../../components/admin/persons/MemberUpload.tsx). Prefer existing primitives to page-wide overrides.

## Rollout and acceptance

Start with the authenticated shell, dashboard and Finance. Continue through members, people, teams, planning, calendar, tasks, communication, meetings, documents, sponsorship, events, website tools, InfoBoard and administration. Include account, login and recovery. Public pages, mail and PDFs have their own delivery constraints.

Review one route at a time. Capture the build revision, environment, role, ultrawide, desktop and phone evidence. Include 2560 × 1080, 3440 × 1440 and 5120 × 1440 in every page review alongside 320, 390, 768, 1180 and 1600 px widths. Keep single-task forms centred with a readable maximum width. Align the complete chalk illustration to the form centre. Let short windows scroll vertically without cropping the drawing. Check horizontal overflow, long German labels, keyboard navigation and tenant switching. Score hierarchy, reference fidelity, mobile usability, accessibility and workflow clarity out of ten each. Aim for an average of 9.5 or higher. Any broken action, data loss, permission leak or blocked essential interaction prevents acceptance. Keep local fixture scores provisional until a deployed review and owner sign-off.

## Sign-in and dashboard details

Use the shared centred chalk background for sign-in and recovery. Keep the desktop headline on two lines. Below 64rem wide and from 42rem high, centre the play above the card at 16% opacity so the single-column form leaves the illustration visible. Keep input backgrounds opaque. Centre “Powered by” and the [copper and black Tulip Digital wordmark](../../public/images/branding/tulip-digital-logo-copper-black-tulip.png) at 148px wide beneath the authentication card, including recovery. Reserve the [white-lettered version](../../public/images/branding/tulip-digital-logo-copper-filled.png) for dark backgrounds.

Use one surface per dashboard feed. Compact news pairs 80 × 64 px thumbnails with a headline and date. Keep the excerpt on the full news view. Let activity titles use the available width, with wrapping metadata below. Inset footer links share the row padding.

## Required usability review on every page

Identify the user's most frequent task and the information needed for it. Compare the current path with a simpler alternative. Bring common actions forward, remove redundant steps and keep destructive controls separate and clearly labelled. Test realistic long names, images and fallbacks, keyboard focus, touch targets and zoom. Include empty, populated, filtered, loading, error and restricted-access cases where relevant.

Score each reviewed page and state against the five criteria above, improve the weakest part and repeat the check. Target 9.5/10 for each. Never average away a failing state. Record untested cases explicitly with the next verification step.

In team rosters distinguish all assignments from active participants. Keep very short lists uncluttered. From five assignments show search and status filters with a reset. Keep roster changes scoped to the chosen team season.

## 24-hour time · 13 December 2026

Use 00:00–23:59 throughout SCE regardless of device language. Keep date localisation and the intended time zone. Use hourCycle h23 on locale-sensitive formatters. For time entry use SceClockField (withDate for combined inputs) or the existing SceActivityTimeInput. Native time and datetime-local controls can display AM/PM. Test midnight, noon, 23:59, invalid values and compact numeric entry in en-US and de-CH.
