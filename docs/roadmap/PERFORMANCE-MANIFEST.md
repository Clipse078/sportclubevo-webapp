# SCE performance manifest

**Target · 9.5/10 for every new or changed feature, module and critical workflow.** Applies to shared components, authenticated pages, mobile interactions, APIs, imports, scheduled jobs and integrations. This is an SCE engineering standard, separate from design ratings and manual acceptance. It grants no deployment or data access.

Apply [Tulip Digital Manifest](../TULIP-DIGITAL-MANIFEST.md) §8.5 for the release score. Measure both sets of applicable budgets and keep stricter gates. A documented, owner-approved effort exception may allow 9.0–9.4 where permitted. Below 9.0 always fails.

## How to work

1. Define the user outcome before coding. Identify the entry route, the action, when the user can proceed, and the dataset size. Record the starting revision, current timings and a concrete budget.
2. Measure the slowest step. Separate network, runtime startup, authentication, database work, rendering and interaction delay. Change one cause at a time. Preserve the baseline and remove unsuccessful experiments.
3. Verify correctness and performance together. Check realistic data and edge states, permissions, keyboard and touch interaction. Compare both revisions under the same conditions. Record a missing measurement as pending.
4. Rate each critical path separately. Improve, measure again and record remaining work in the [page quality roadmap](PAGE-QUALITY-ROADMAP.md) and [backlog](SCE-BACKLOG.md). Never average away a slow phone, role or tenant. Retain the lowest qualifying score for the feature.

## Measurement budgets

These are internal targets. For real-user evidence also report [Core Web Vitals](https://web.dev/articles/vitals) at the 75th percentile by device class. Google's good thresholds are LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Label lab samples, simulated input, Preview, STAGE and production separately. A lab timing cannot establish field INP.

| User experience | SCE target | Evidence |
| --- | --- | --- |
| Open a page on a fresh visit | Largest contentful paint (LCP) ≤ 2.5 s | Report fresh browser and cold server separately, including worst observation |
| Reopen an authenticated page | LCP ≤ 1.0 s | Repeat visits, document cache settings |
| Switch a tab or open a record | Useful destination content ≤ 1.0 s | From input until the intended data or legitimate empty state is usable |
| Filter, type, expand or save | Visible feedback ≤ 100 ms, interaction to next paint (INP) ≤ 200 ms when available | Check actual input and completion separately |
| Keep the interface steady | Cumulative layout shift (CLS) ≤ 0.05 | Include skeleton replacement, fonts, avatars, logos, errors and dialogs |
| Serve interactive data | Warm server response to first byte ≤ 300 ms, ordinary reads and writes ≤ 1 s end to end | Include network and server timing separately, identify slow outliers |
| Bulk work or external systems | Acknowledge within 1 s, show progress, completion, failures and recovery | Set a measured throughput, completion and resource budget for the specific job before implementation |

Use the 75th percentile for the interactive lab targets. Check 390, 1440 and 3440 CSS pixels, plus 320 for navigation, controls or dense layouts. Include a constrained mobile profile and real hardware when available. Use small, representative and stress cases, such as 1,000 members or 800 invoices. Use synthetic records in an isolated environment. Measure a first visit and at least five repeats per relevant layout and scenario for a scored comparison. Alternate baseline and candidate runs. Keep short smoke tests provisional. Report sample sizes, median, p75, worst case, region, cache and throttle settings. Do not discard slow starts. When cold samples are scarce, show individual values and keep that budget unverified.

## Clicks, taps and scrolling

A fast load alone does not qualify. On each interactive surface, test keyboard, mouse and touch. A press must give immediate feedback, keep focus visible, preserve scroll position on Back where expected and prevent unintended duplicate submissions. Check rapid switches so stale data never overwrites the latest selection. Show progress while waiting for slower work. Preserve reduced motion. Avoid scroll hijacking, animated layout changes and loading indicators that move neighbouring controls.

For a long list, table, timeline or chart, scroll down and back through populated content for at least five seconds. Check trackpad or wheel, touch and keyboard where applicable. Record frame intervals, long tasks and interaction feedback during the sweep. At 60 Hz aim for a 95th-percentile frame interval of 20 ms or less, with no visible stalls over 100 ms and no app-attributable main-thread task over 50 ms during steady scrolling. Scale the frame budget to the display refresh rate. Investigate dropped frames, image jumps, sticky controls covering content and delayed input. Record simulated frame sampling separately from real-device compositor traces. Rate feedback under check 4 and scrolling under check 5. Missing interaction evidence leaves those checks pending.

## Scoring and release decisions

Use the ten checks below for diagnostic coverage. Record each result and apply the worst applicable metric under §8.5. Missing measurements stay pending. For non-UI work replace irrelevant browser checks with explicit measurable service equivalents before testing. Examples include queue wait, throughput, memory, retries and duplicate prevention. Never award free points for an inapplicable check.

| # | Check |
| --- | --- |
| 1 | First entry meets its budget, including cold startup |
| 2 | Repeat entry meets its budget |
| 3 | Key navigation or primary action reaches useful content within budget |
| 4 | Input feedback and responsiveness meet the applicable budget |
| 5 | Layout stays stable, readable and usable without unintended overflow |
| 6 | Server and data access meet the response budget |
| 7 | At representative scale, query counts and concurrency stay bounded, with no per-row lookup loop |
| 8 | Total transfer, scripts, images and unnecessary requests stay within the documented baseline or an explicitly justified budget |
| 9 | Slow, empty, error and retry paths preserve work and stay responsive |
| 10 | Core functionality, tenant separation, role checks and data correctness pass |

Reaching the target requires 9.5/10 and no unresolved critical failures. Broken access checks, data loss, wrong results, unusable controls or a confirmed regression over 10% on a critical path block a pass regardless of points. Review regressions against comparable runs, repeat noisy results and explain tradeoffs. A Preview may be used to investigate failures. A score never promotes a release. Automated checks, owner visual review and live UAT remain separate.

## Implementation rules

- Validate session, tenant, visibility and permissions before loading protected data. Reuse work within a request. Never share personalised results across accounts or bypass live revocation checks.
- Run independent reads concurrently after their prerequisites. Bound concurrency, batch related records, index measured hot queries, project only needed fields and paginate large collections. Filter visibility before limiting visible rows.
- Load expensive editors and optional charts on demand. Prefetch on intent where useful. Respect reduced motion and data saver. Keep club logos and avatars visible with reserved dimensions and fallbacks.
- Avoid shifting cost from HTML into scripts or from initial load into the first click. Measure total transfer and time to useful content. Check that the interface remains usable when background requests fail.
- Keep long jobs interruptible or safely retryable where supported. Protect against duplicate invoices, messages and imports. Never log credentials, names, financial records or raw customer payloads in performance evidence.

## Evidence for every change

Copy this into the change record or link equivalent evidence from the pull request.

- Feature, route, role, outcome and dataset size
- Baseline and tested SHA, deployment URL, region and environment
- Device, viewport, network, cache state and sample counts
- Before and after median, p75, worst, cold observations, transfer size and query count
- Interaction, layout, errors, access and correctness checks
- Score by check, pending evidence, owner acceptance and next action

Assess [multi-club capacity and overload recovery](CAPACITY-READINESS.md) separately from page speed. Record tested concurrency and workload before claiming peak readiness.
