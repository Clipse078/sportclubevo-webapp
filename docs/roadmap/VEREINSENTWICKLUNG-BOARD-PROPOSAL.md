# Vereinsentwicklung · Board review and backlog proposal

16 December 2026 · Design proposal for discussion. No live changes. Baseline 874f00044. The local example is a disposable browser prototype with fictional records.

## Board decision · 16 December 2026

The visible hierarchy is **Strategie → Ziel → Aufgabe**. Backlog and Phasen are ways to manage this work. Use Prioritäten for ordering and Aufgaben for execution. When the relationship matters, identify the parent as “Übergeordnete Aufgabe”. Keep legacy links, storage models and permissions compatible. This is a language and workflow decision, not a migration or a merger of records.

## What needs to change

The current one-page implementation preserves navigation and context between six sections. For a board member trying to decide what needs intervention it scores 6.5/10 in a heuristic review. This is a judgment of the supplied screen, not a measured user rating. In particular, “Kein Handlungsbedarf” appears beside an unowned goal. “Alle Strategien” appears when there are none. A third of tasks completed does not establish a third of the outcome. The tabs and accordion headings duplicate each other. A club with one goal pays the same navigation cost as a large club.

Start the page with decisions the viewer can resolve. Show unassigned goals, blockers and overdue work with links to precisely those records. Say “Keine fälligen Aufgaben” if that is all the system knows. Unknown data must stay unknown. Hide empty controls. If no strategies exist, start directly with the goals and offer an optional strategy link. Do not require a volunteer to create a strategy before recording a task.

## Three ways to use the same records

| View | Board question | Interaction |
| --- | --- | --- |
| Strategie & Ziele | What outcome is at risk and who owns the next step? | Expand strategy, goal, then tasks inline. Keep siblings accessible. Display actual vs target separately from completed tasks. |
| Backlog | Which proposal deserves resources next across the whole club? | One ranked list of Vorhaben with linked goals, owner and readiness. Rank within your permitted scope. Show “Ungeplante Aufgaben” as a separate selectable list within Backlog with its own order. |
| Phasen | Which work have we committed to, and when? | Show phase goal, dates, open work, owner and completion controls. Keep unscheduled tasks accessible and require an explicit choice for unfinished tasks at close. |

Keep one canonical URL with shareable selection and browser history. Preserve search, organisation scope and expanded rows on return. A board view or timeline can be useful inside a phase. A Kanban-first layout obscures cross-strategy relationships, and an all-expanded tree makes comparison and prioritisation unwieldy. The three views represent different decisions, not three copies of the records.

## Research and tradeoffs

- [Linear initiatives](https://linear.app/docs/initiatives) and [health updates](https://linear.app/docs/initiative-and-project-updates) support grouping work and reporting progress to leadership. Give the board a short owner update, date and blocker. Never infer health solely from closed tasks.
- [Asana goal measurement](https://help.asana.com/s/article/setting-and-tracking-progress-towards-goals?language=en_US) supports manual and automatic progress. For membership growth, show current members against target with measurement date. A finished campaign is separate evidence. Only use task completion as the goal measure if that is the declared goal.
- [Jira hierarchy filtering](https://support.atlassian.com/jira-software-cloud/docs/show-full-hierarchy-while-filtering-issues-on-your-timeline/) demonstrates the tradeoff between matching records and context. Retain the path to a result, label contextual rows and exclude them from result totals. Offer “Alle im Ziel anzeigen”. Show only authorised ancestors.
- [Jira ranking](https://support.atlassian.com/jira-software-cloud/docs/rank-an-issue/) and [Azure Boards](https://learn.microsoft.com/en-us/azure/devops/boards/backlogs/create-your-backlog?view=azure-devops) inform a dedicated ordering mode. Only support reorder when the underlying rank is visible and unambiguous. Offer “An Position …” and up/down actions. Preserve priority when assigning a phase unless the user explicitly changes it.
- [Scrum Guide](https://scrumguides.org/docs/scrumguide/v2020/2020-Scrum-Guide-US.pdf#page=12) separates ordered work from a selected plan. Keep club language and allow season-length phases without mandating sprint rituals.
- [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) support progressive detail, moving complex interaction into a panel. Keep one-line changes in place, use a side sheet for notes, metrics, attachments and history, and a full-height sheet on phones.
- [W3C disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) is simpler than a [treegrid](https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/) with composite keyboard navigation. Prefer native disclosure controls, named row actions and visible focus. [Drag alternatives](https://www.w3.org/WAI/WCAG22/Techniques/general/G219) serve participants using touch or keyboard.

## Creation, data integrity and rollout

1. “+ Ziel” inside a strategy preselects its parent. “+ Aufgabe” inside a goal preselects the goal. Show inherited context, ask for title and optional owner first, reveal details on demand. Global “Erstellen” allows uncategorised work. Restore focus to saved rows and keep failed input visible for retry.
2. The schema permits several ClubStrategyFocusTarget and InitiativeTargetLink relationships. Show one linked record in each applicable branch and label its other links. Count unique IDs in the club summary and in each branch. Do not sum branch totals. A shared item is edited once. A missing permission must never expose a hidden relationship through totals or labels.
3. Reuse existing goal task loading, ownership, metrics and conflict handling. Load permitted summaries first. Fetch only expanded task lists, cancel obsolete requests and avoid per-row requests. Recheck rights on writes and require confirmation for conflicting edits. Leave detailed routes available.
4. First test the board and hierarchy on read-only synthetic data. Then connect contextual creation and editing, followed by rank and phase controls. Test empty, unowned, multi-linked, restricted and large datasets. Compare first and repeat navigation in Frankfurt Preview. Never treat offline prototype timings as app performance.

## Evidence and decision gate

Local prototype verified at 320, 390, 1440 and 3440 CSS pixels with synthetic data. Tested owner resolution, contextual task creation, backlog reorder, phase change and horizontal overflow. The prototype resets on reload. It omits persistence, permissions, live metrics, concurrent edits, audit history, phase closing and full search. It demonstrates a direction only.

Use [GOV.UK usability benchmarking](https://www.gov.uk/service-manual/measuring-success/usability-benchmarking-a-website-or-whole-service) to compare the old and proposed experiences. Alternate task order between board members and operational coordinators. Ask them to identify an unowned goal, distinguish outcome from task completion, add a linked task, prioritise proposals across strategies and plan a task. Record success without hints, elapsed time, wrong assignments and confidence. Proposed acceptance target is 90% unaided completion, no incorrect links or duplicate counts, and at least 25% faster median completion. Report actual sample sizes and failures. The 9.5/10 UX aspiration remains unverified.
