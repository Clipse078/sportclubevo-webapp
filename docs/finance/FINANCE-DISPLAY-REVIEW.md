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
