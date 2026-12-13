# Finance display review · 13 December 2026

Scope: German local Finance review fixture, AccountChart.tsx and FinanceStructureBuilderPanel.tsx. Expert evaluation of the supplied design, no live tenant inspection or user study. See the implementation note below for current scope.

## Structure is an editing task

The preview isolates a component. In SCE it sits above the editable tree. StructureChart counts active accounts attached directly to each group and skips groups with no qualifying accounts. It walks nested groups separately. The total is for the selected income or expense side. “3 Positionen” therefore means three represented groups, not all groups or three transactions. The largest group sets the bar scale. 2, 2, 1 correctly gives relative lengths 100, 100, 50 but the tracks look like completion indicators. The shares would be 40%, 40%, 20%. Neither measure describes CHF, liquidity or risk. A group with one account can generate most revenue.

Put the existing tree first. Show “5 aktive Einnahmenkonten in 3 Gruppen” for this fixture, with search, status filters and permission-aware creation. Group rows show counts and expand to named accounts with existing edit controls. If a parent includes descendants, label it and count each leaf once in the total. Include empty groups and distinguish intentionally unused from missing setup. Avoid a second list of the same accounts. Keep archived accounts discoverable. Explicitly label this planning structure separately from bank accounts. No speculative balances or invented ledger codes.

[Microsoft Business Central](https://learn.microsoft.com/en-us/dynamics365/business-central/finance-chart-of-accounts) explains grouping with headings and subtotals. [Xero](https://central.xero.com/0/article/View-your-chart-of-accounts) provides account filters and archive actions. [bexio](https://help.bexio.com/s/article/000001707?language=de) uses dashboard graphics for monetary movements and points to account reports for detailed checks. [Banana for Swiss associations](https://www.banana.ch/apps/de/node/9208) reuses the account structure across budget and actuals and treats liquidity separately. These are design precedents, not compliance rules.

## Choose the display by decision

| Page | First question | Primary presentation and action |
|---|---|---|
| Übersicht | What needs attention? | Dated actual result, full-year forecast vs approved budget, overdue receivables and dated booked balances separately. Open exceptions. |
| Finanzstruktur | Where does an account belong? | Searchable hierarchy with counts, empty groups and edit actions. |
| Berichte | What drove the difference? | Expandable income and expense statement with aligned CHF columns, same-period comparison and signed variance bars. Open contributing entries. |
| Budget | What are we changing? | Editable amounts with prior comparable plan and running totals. Show largest changes from selected baseline. Preserve approved version. |
| Ist | What is booked through the cutoff? | Monthly actuals and comparable phased budget with transaction drill-down. Leave future months unfilled. |
| Prognose | Where will we finish? | Distinguish actuals through cutoff from remaining forecast. Compare full-year projection to full-year plan. Show unscheduled amounts outside dated series. |
| Verpflichtungen | What falls due next? | Due-date bands and sorted counterparty list, with undated items separate. Distinguish obligations already in forecasts to avoid duplication. |
| Rechnungen | Who owes us what? | Unpaid balance by days overdue with drill-down, paid history and review queue. Bank status and sync date visible before reminder review. |

## Trust and acceptance checks

- Show fiscal period, as-of date, currency and scope. No comparison of YTD actuals to an annual target labelled as same-period variance. If phasing is absent, label annual utilisation or omit the delta.
- Use actual minus comparator with an explicit heading. An extra CHF 500 of expense is +500 in expense variance and −500 in result impact. Never rely on red/green to convey this. Avoid percentages on zero baselines.
- AccountChart currently uses absolute width and colour for direction in difference mode. Prefer a common zero baseline with left/right placement and numeric signs. Delta rows with missing comparators are excluded. Show coverage and label partial sums. Label top-four lists when totals include all rows.
- Distinguish unavailable, zero and stale. A booked bank balance is neither profit nor a forecast. Issued invoices, matched credits and manually entered actuals must not silently contribute twice.
- Test with nested and empty groups, duplicate names, large CHF values, negative results, missing months, restricted roles, keyboard, mobile and assistive technology. Preserve period/filter context on drill-down. Verify every summary against the underlying rows.
- Treasurer usability test: find and move a contribution account, identify a CHF 500 overspend, explain the cutoff and locate unpaid invoices. Record errors and time before assigning a post-change score.

[IBCS variance tables](https://www.ibcs.com/standards/?start=160) support scenario comparisons. [UK Analysis Function tables](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-tables/) specify consistent precision and aligned figures. [Bar guidance](https://analysisfunction.civilservice.gov.uk/support/communicating-analysis/introduction-to-data-visualisation-e-learning/module-5-bar-charts/) covers comparisons against a fixed value. [W3C WAI](https://www.w3.org/WAI/tutorials/images/complex/) describes accessible text and data equivalents.

## First implementation · 13 December 2026

The main tabs group existing routes by task. Invoices and Banking require finance administration. Planning links to the comparison for reporting users with an editor available, otherwise to the first permitted planning workspace. The comparison uses the current finance year's annual management P&L model and its permissions. Signed differences mean forecast minus approved budget. Higher expenses reduce results. Missing amounts remain distinct from zero. Account links open the report investigation. Settings retains access to the existing structure editor with search and scoped filters. Expenses currently covers commitments and approvals only.

Local sample component review at 1180 and 390 CSS pixels: no page overflow, collapsing leaves two sections. The preview uses a sample year, standalone shell and inert account links. Tests verify report link targets separately. No live banking, tenant data, authenticated browser walkthrough or owner acceptance. Next: verify real-role navigation, year selection and completeness before rating all seven pages.

## Seven-tab review · 13 December 2026

Local component assessments out of ten, based on information hierarchy, visual legibility, actionable controls and mobile layout. These subjective estimates exclude live sign-off and are not full-page acceptance.

| Area | Desktop | Mobile | Change and remaining check |
|---|---:|---:|---|
| Übersicht | 9.3 | 9.1 | Prior-year differences, latest available month and no-data handling. Verify sparse years and wide amounts in the full shell. |
| Rechnungen | 9.4 | 9.2 | Four ageing bands filter outstanding invoices. Verify a large club run and recipient selection in authenticated Preview. |
| Banking | 9.1 | 9.0 | Guided import, exceptions and consent review. Live provider and revocation validation outstanding. |
| Finanzplanung | 9.5 | 9.4 | Tenant year selection and compact mobile totals. Verify editor transitions and focus in the authenticated app. |
| Ausgaben | 9.2 | 9.1 | Selected-year active commitments by expected month with undated amounts and separate currencies. Verify approval roles and real data. |
| Berichte | 9.3 | 9.1 | Include unassigned accounts, reset comparisons on measure change. Check report totals against exports. |
| Einstellungen | 9.2 | 9.0 | Account inspection and suggested next financial year from latest closing date. Verify saving in isolated UAT. |

Local evidence: 255 tests in 34 files passed, 19 edited TypeScript files checked, no diagnostics. Chrome component fixtures at 320, 390, 768 and 1180 CSS pixels had no document overflow. Exercised month selection, category toggle, invoice age/history, file error, year link, folding, approval and active filters, report investigation and settings edit/cancel. Standalone preview uses simulated routing, bank calls and data. No live permission, email, shared data change, deployment or full build. Next step is authenticated role-based validation with an isolated test tenant.

## Time-range selectors · 13 December 2026

### Decision for Monatsverlauf

Use the reporting year and accounting cutoff, including a visibly partial final month. The selector controls actual entries in the monthly chart, period result and reporting group drill-down. A bar selects one month for the lower comparison only. The group header keeps its own range label. This avoids quietly changing a board report when someone inspects a single bar.

| Evidence | Product decision |
| --- | --- |
| [Power BI relative date filters](https://learn.microsoft.com/en-us/power-bi/visuals/desktop-slicer-filter-date-range) distinguishes rolling days from calendar months. | Interpret three months as three reporting month buckets through the cutoff. Never substitute 90 days or the device date. |
| [Google Analytics](https://support.google.com/analytics/answer/13412290?hl=en-EN) pairs common presets with custom dates. | Name the latest month and show the size of the full available window. Display the selected dates even when custom controls are collapsed. |
| [QuickBooks period comparisons](https://quickbooks.intuit.com/learn-support/en-global/help-article/report-management/compare-time-periods-reports/L1YclAy6H_ROW_en) distinguishes adjacent periods from prior-year comparisons. | Keep the prior-year delta in the month detail. The arrows move the selected period without redefining that delta. |
| [Grafana time navigation](https://grafana.com/whats-new/2026-01-15-time-range-pan-and-zoom/) moves by a whole span. | Move by the current number of months. Disable an arrow if a complete adjacent window is unavailable. January to March should move to April to June, with no overlap. |
| [USWDS date range tests](https://designsystem.digital.gov/components/date-range-picker/accessibility-tests/) cover editing before submission. | Keep a draft for the two month fields. Show an error for reversed endpoints and disable Apply. Cancel or Escape restores the existing period. |
| [WAI disclosure pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) documents activation and expanded state. | Use a button, aria-expanded and aria-controls, return focus to the trigger, and use native month option lists. |
| [WCAG target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum) and [motion guidance](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) | Use 44px high selector controls, visible keyboard focus and optional transitions. Respect reduced motion. These checks do not establish full WCAG conformance. |

### Financial safeguards

Aggregate per-account monthly amounts on the server from the same eligible rows as the chart. Sum integer minor units in the selected window. Missing months remain gaps. A booked zero is a value. Credits stay signed. For a subset hide annual budget usage because no monthly allocation was supplied. The full window retains approved annual budget context. Simulation sliders only exist in the standalone local fixture.

### Local verification

Chrome at 320, 390 and 1180 CSS pixels. July through 13 December 2026 gives CHF 90,400. October through cutoff gives CHF 42,000, previous three months CHF 48,400. December alone gives CHF 5,000. November through cutoff gives CHF 14,000. Increasing income by 50% changes the latter to CHF 51,500. Reset restores CHF 14,000. Checked reversed endpoints, Escape, plan filtering and no horizontal page overflow. Further evaluation should include a screen reader, a full fiscal year with translated labels and two authenticated Preview users.

See [dynamic season and tab semantics](FINANCE-PERIOD-ROADMAP.md) for the current defaults. The season label follows the club-local date. Manual periods and explicit historic years remain available.
