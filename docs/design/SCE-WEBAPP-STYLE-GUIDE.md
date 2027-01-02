# SCE webapp style guide

## Tulip Digital design standard

SCE implements the [Tulip Digital manifest](../TULIP-DIGITAL-MANIFEST.md) §§6.5–6.6 and §8.4.1. The [SCE appendix](../roadmap/SCE-Manifest-v2.md) defines product-specific access and release controls. All colour literals and references to copper below describe default theme values. Resolve shared defaults, then project colours, then validated customer overrides. Keep geometry, typography hierarchy, navigation, toggles, focus behaviour and interaction patterns consistent. Preserve original tenant logos.

**Selection controls:** Every independent user-facing Boolean state, including multi-file/multi-row selection and interactive checklist completion, uses the canonical labelled switch (`SwitchToggle`, `SwitchThumb` or `NativeSwitch`) with accessible checked state, keyboard operation and a 44px touch target. Keep row navigation and selection separate. Non-interactive text/list markers are content, not form controls; they must not become clickable checkboxes. See the toggle-only interaction standard below.

Use Sunrise gradient accents for signature vector icons and restrained surface gradients for hierarchy. Use currentColor for small utility glyphs. Test solid fallbacks and contrast across each gradient. Keep status chips flat with a label and icon.

| Shared role | SCE examples | Default family |
| --- | --- | --- |
| neutral | Entwurf, Archiviert | Slate |
| info | Geplant, In Bearbeitung | Blue |
| success | Freigegeben, Bezahlt | Green |
| attention | Bald fällig, Nachbestellen | Amber |
| critical | Überfällig, Fehlgeschlagen | Red |

Map each role once through the parent registry. Preserve meaning across modules and customers. A blue club accent must never redefine the meaning of success. Show overdue separately from processing state. Verify the same status in list, detail, dashboard, notification and export wherever present.

For every changed journey verify the default and an alternate customer theme, including switching between tenants. Record UI, UX, end-to-end workflow and overall scores separately. Each requires 9.5/10. Only performance has a qualified exception under §8.5, subject to stricter gates.

## SCE default theme

19 December 2026 · Copper White for the shared interface. The reference is the German **Finanzen → Übersicht** screen supplied by the owner, with Rechnungen at the upper right, the financial outlook, a single attention row, a season selector and two charts. This page defines the visual target. Acceptance is recorded separately per route in the [quality roadmap](../roadmap/PAGE-QUALITY-ROADMAP.md).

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
| Canvas | White #FFFFFF throughout the shared workspace, navigation, sign-in and forms. Keep the greeting compact and free of sport-specific artwork. |
| Paper | White panels with #E2E5E9 borders, 18px outer corners and a very light shadow. Use #F8FAFC for tracks and #F1F5F9 for secondary surfaces. |
| Type | Inter with compact bold headings in sentence case. Use dark slate #18304A and muted slate #52647A. Keep tabular digits and allow long names to wrap. |
| Primary action | Use copper #A3501A with white text, 12px corners and a visible focus outline. Darken the fill to #813C12 on hover. Preserve independent colours for errors, scores and destructive actions. |
| Tabs | Use copper #A3501A on white with an underline for selected module tabs and white text on copper for active period presets. |
| Meaning | Signed positives #106953, negatives #AC382D, zero neutral. Keep signs and explicit text. A positive expense change can be unfavourable. Show the assessment separately. Use amber for an actionable warning, never a decorative stripe. |
| Icons | Follow the [vector library](SCE-ICON-LIBRARY.md). Small line icons that inherit the surrounding text colour, usually 16–20px. Pair identities with PersonAvatar and visible names. Use authorised club and opponent crests. |

## Match scores

Owner approved the local 2–4, 3–1 and 0–0 examples on 13 December 2026 (4bafd90d7). Use neutral grey numerals and backgrounds on both sides. Give only the higher score a slightly darker numeral and fill. Keep weight, size, border and placement equal. Draws use matching greys. Preserve home on the left, away on the right. Use the shared match score presentation and score tokens. This decision applies to scores only.

## Tenant identity

Use the configured tenant logo in its original colours and proportions. Keep a visible club name and use initials when the logo is absent or unavailable. Make room for wide, tall and transparent marks. The shared shell has no fixed pitch, stadium or discipline motif. Keep sport-specific imagery within the relevant tenant content. Use neutral slate for account initials and reserve copper for emphasis and interaction.

## Toggle-only interaction standard · 31 December 2026

The product owner requires **toggles, never checkboxes** across SportClubEvo, including independent multi-selection rows and approval/consent review. Use canonical labelled `SwitchToggle` or inline `SwitchThumb`; for native form semantics, use `NativeSwitch` (visually a toggle with accessible switch role). No raw checkbox, direct `SceCheckbox`, checkbox visual or user-facing checkbox role in new or revised UI. Existing legacy checkboxes must be migrated as the corresponding workflows are changed.

- Use clear on/off or selected/unselected labels; preserve independent and bulk selection, clear/reset, keyboard, focus, disabled and required behaviour. No selection based on visual colour alone.
- For consequential actions (publication, consent, review, finance), default confirmation off, disclose the effect and require a separate explicit commit action. Changing reviewed inputs invalidates confirmation.
- The canonical minimum is measured on the actual control (44×44 CSS px); use `touchTarget="comfortable"` on dense staff, roster, registration and rollover controls for a 48×48 hit area while retaining the switch's painted track and thumb. Verify the actual bounding box and horizontal fit at 320, 390 and desktop widths, not just a CSS class.
- Check desktop, phone, touch and keyboard, native form submission/validation if applicable, accessible names and switch state, focus, long labels and tenant themes. Report actual workflow evidence. Do not weaken tests, grant permissions, auto-confirm or mutate stored values during migration.
- The current governance permits only the private native input implementation used by NativeSwitch; historical DS package snapshots are migration history, not exemptions. The rule in AGENTS.md and the canonical SCE-DESIGN-SYSTEM.md is authoritative.

## Layout and interactions

- Start with PageShell, SceWorkspaceChrome or the established list pattern, and [SceContextTabs](SCE-CONTEXT-TABS-STANDARD.md). The Finance reference uses a centred 1180px workspace, 16px panel gaps and roughly 20–26px panel insets. Keep the main action level with the title.
- Desktop summary shows the primary figure on the left, explanation in the centre and a dated secondary value on the right. Separate the last column with a fine rule. For warnings, identify the problem, state the consequence and give one repair action.
- At tablet widths wrap controls before labels collide. On phones stack the header and summaries, preserve active-tab visibility, place filters before results, and collapse the chart pair to one column. Keep scrolling within wide tables or charts. Never truncate a monetary sign, task or validation message.
- Make every point accessible by touch and keyboard. Include a textual summary or table, exact units and periods, visible focus, reduced-motion support, and explicit loading, empty, error, denied and success states. Missing observations are distinct from zero. Use the tenant calendar and label frozen forecast dates separately.
- Reference implementation: [Finance overview](../../components/admin/finance/overview.module.css), [period and activity](../../components/admin/finance/financePeriod.module.css), [charts](../../components/admin/finance/trends.module.css), [member import](../../components/admin/persons/MemberUpload.tsx). Prefer existing primitives to page-wide overrides.

## Rollout and acceptance

Start with the authenticated shell, dashboard and Finance. Continue through members, people, teams, planning, calendar, tasks, communication, meetings, documents, sponsorship, events, website tools, InfoBoard and administration. Include account, login and recovery. Public pages, mail and PDFs have their own delivery constraints.

Review one route at a time. Capture the build revision, environment, role, ultrawide, desktop and phone evidence. Include 2560 × 1080, 3440 × 1440 and 5120 × 1440 in every page review alongside 320, 390, 768, 1180 and 1600 px widths. Keep single-task forms centred with a readable maximum width. Let short windows scroll vertically without hiding form actions. Check horizontal overflow, long German labels, keyboard navigation and tenant switching. Score hierarchy, reference fidelity, mobile usability, accessibility and workflow clarity out of ten each. Aim for an average of 9.5 or higher. Any broken action, data loss, permission leak or blocked essential interaction prevents acceptance. Keep local fixture scores provisional until a deployed review and owner sign-off.

## Sign-in and dashboard details

Use the shared white canvas and an outlined sign-in or recovery card. Keep input backgrounds opaque. Centre “Powered by” and the [copper and black Tulip Digital wordmark](../../public/images/branding/tulip-digital-logo-copper-black-tulip.png) at 148px wide beneath the authentication card, including recovery. Reserve the [white-lettered version](../../public/images/branding/tulip-digital-logo-copper-filled.png) for dark backgrounds.

Use one surface per dashboard feed. Compact news pairs 80 × 64 px thumbnails with a headline and date. Keep the excerpt on the full news view. Let activity titles use the available width, with wrapping metadata below. Inset footer links share the row padding.

## Required usability review on every page

Identify the user's most frequent task and the information needed for it. Compare the current path with a simpler alternative. Bring common actions forward, remove redundant steps and keep destructive controls separate and clearly labelled. Test realistic long names, images and fallbacks, keyboard focus, touch targets and zoom. Include empty, populated, filtered, loading, error and restricted-access cases where relevant.

Score each reviewed page and state against the five criteria above, improve the weakest part and repeat the check. Target 9.5/10 for each. Never average away a failing state. Record untested cases explicitly with the next verification step.

In team rosters distinguish all assignments from active participants. Keep very short lists uncluttered. From five assignments show search and status filters with a reset. Keep roster changes scoped to the chosen team season.

## 24-hour time · 13 December 2026

Use 00:00–23:59 throughout SCE regardless of device language. Keep date localisation and the intended time zone. Use hourCycle h23 on locale-sensitive formatters. For time entry use SceClockField (withDate for combined inputs) or the existing SceActivityTimeInput. Native time and datetime-local controls can display AM/PM. Test midnight, noon, 23:59, invalid values and compact numeric entry in en-US and de-CH.

## Premium surface refinement — 23 December 2026 (candidate)

Sponsoring pilots a subtle three-stop warm-white to cool-white gradient, compact metrics and quick section navigation. Opt in with `sce-premium-workspace`, `sce-premium-surface`, `sce-premium-metric`, and `sce-premium-jumpnav` in the shared warm layout. Reserve gradients for section headers, selected overview surfaces and metric wells, not status pills, individual form controls, financial signals or logo artwork. Maintain solid white fields, the copper primary action, semantic colour and explicit keyboard focus. Forced colours use solid fallback surfaces. Do not increase decorative copy or add competing navigation; collapse long optional notes, never hide missing-data status. Extend module by module only after responsive signed-in review. Test 320–5120 px, 200% zoom, keyboard, readers/managers/admins, long text, empty and dense lists, and archived records.
