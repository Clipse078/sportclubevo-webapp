# CR081 · SCE Suche

Target 9.5/10. Proposed design and release checks. Draft implementation includes a compact header button, keyboard shortcut and responsive dialog for authorised navigation destinations. The intent parser is tested independently. Draft now also includes exact SCE and active-club reference lookup and bounded title search across strategies, goals and tasks. The desktop trigger expands at 1840 px; compact mode preserves header space. Recent items, quick actions, broader source coverage, full-text relevance and hosted acceptance remain pending.

## A single entry in the navigation

Use the real AppShellNavigation desktop header and mobile controls. Keep the tenant crest, club name, active navigation, notification bell and account controls. Put a quiet 280–360 px search field immediately before the right-side utilities. Show a magnifier, "Verein durchsuchen …" and Ctrl K or ⌘ K. Collapse to a labelled 44 px button when space is tight. Preserve module-local search and the existing drawer. Never put the command shortcut inside another editor or modal.

On desktop open a centred 720 px maximum width dialog near the top with a single results scroll region, fixed query and filter area, subtle shadow and a compact shortcut footer. Use SCE light/dark surface tokens, navy text, copper selection, a visible focus ring and existing type icons. No second scrollbar. Mobile opens a full-height sheet using the visual viewport, safe areas, visible close control and keyboard-aware results.

## Search journey

- Empty query shows up to five recently opened authorised records plus pinned destinations and permitted quick actions. Store opaque references per user and club. Recheck every display. Do not keep sensitive search terms in browser history.
- Show at most eight initial results. Best match first, followed by compact groups with icon, title, short parent path, reference and text status. Show "Alle Ergebnisse anzeigen" with filters only when more results exist. No public counts computed from hidden data.
- Query SCE-47 opens the exact SCE-000047 match on Enter after authorisation. A bare 47 never opens a record automatically. An unknown reference never falls back to a similar number.
- Example "Meine offenen Aufgaben" becomes removable chips Aufgaben, Bei mir, Offen. "Team:F2 morgen" uses the club time zone. Show inferred filters with an undo option and "Als Text suchen" for literal names. Never silently ignore an unsupported filter.
- Use > for commands such as "Aufgabe erstellen". Only open existing permitted forms. Never mutate, publish, send, export or delete directly from a query.
- Separate no match, temporary error, partial results and offline states. Unauthorized items behave like absent results. Avoid disclosing whether a hidden module has matches.
- Arrow keys move the active option, Enter opens it, Escape closes and restores focus. Tab stays inside the modal. Announce result changes politely after search settles. Support screen readers, reduced motion, 200% zoom and touch.
- Keep the originating search and scroll position when navigating back in a session. Clear on account, club or impersonation changes.

## Coverage in delivery order

1. Permission-filtered navigation, exact tickets, strategies, goals, tasks and archive. Reuse the destination's visibility checks. Locked records open in read-only mode.
2. People, guardians, staff, teams, seasons, organisational units, calendar, training, fixtures, locations and tournaments. A team alone does not grant access to every participant.
3. Workspace document metadata, knowledge pages, meetings, decisions, allowed discussions, messages, publications and sponsors. Only index approved content. Never fetch file bodies for autocomplete. Respect version and scan policy.
4. Registrations, waiting lists, membership, inventory, budgets, invoices, approvals, settings and other registered modules. Exclude secrets, internal notes and protected personal fields from general snippets. Every new module declares search support or a documented exclusion.

## Engineering contract

- Derive tenant, effective identity, permissions, team season and role from the server session. Apply module-specific visibility inside each query before ranking, filtering, counting, suggesting or generating snippets. Re-authorise on open. Skip sources without an enforceable visibility predicate. Cross-tenant and revoked access tests must pass for every provider.
- Return minimal typed results with allowlisted internal destinations. Use authenticated, private, no-store requests and avoid raw queries in logs. Avoid cross-account caching. Log timings and aggregate zero-result rates only.
- Prefer indexed exact identifiers, then exact titles, prefixes, normalised terms, full-text relevance and conservative typo suggestions. Keep exact spellings above folded alternatives. No fuzzy matching for codes, financial identifiers or numbers. Never merge people by name. Recency is a tie-breaker only.
- Reuse PostgreSQL on Neon. Benchmark existing indexes first. Evaluate weighted full text and pg_trgm per authorised source. Bound work per request. Avoid one remote call per module per keystroke. Begin local navigation immediately, debounce server requests around 180 ms, cancel superseded requests and ignore stale responses. Load search UI on demand. No new paid vendor or external AI data transfer.
- Acceptance targets are p95 under 100 ms to display the shell and under 400 ms for first warm results after dispatch. Report cold start separately. Require 100% exact eligible ticket resolution and a correct top-three result for at least 95% of a maintained representative query set. These are targets, not measured results.

## QA

Test desktop 1440/1024, phone 390/320, keyboard, screen readers, slow network, empty results, permission revocation, tenant switching and two roles with identical queries. Include active and archived SCE IDs, Müller/Mueller/Muller, F2/F12/F20, duplicate names, historic seasons, restricted guardians, documents and invoices. Check that denied data never appears in the response, counts, history or highlights. No deployment before STAGE verification.

## Research references

- [Jira quick search](https://support.atlassian.com/jira-software-cloud/docs/find-recent-work-items/) and [Linear search](https://linear.app/docs/search) for recent work, shortcuts and scoped types.
- [Slack](https://slack.com/help/articles/202528808-Search-in-Slack), [Drive](https://support.google.com/drive/answer/2375114) and [Notion](https://www.notion.com/help/search) for operators, chips, dates and recents.
- [Microsoft Search](https://learn.microsoft.com/en-us/microsoftsearch/overview-microsoft-search) for visibility and ranking.
- [W3C combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) and [modal dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) for focus and keyboard interactions.
- [PostgreSQL text search](https://www.postgresql.org/docs/current/textsearch-controls.html), [trigrams](https://www.postgresql.org/docs/current/pgtrgm.html) and [Algolia typo tolerance](https://www.algolia.com/doc/guides/managing-results/optimize-search-results/typo-tolerance) for matching tradeoffs.


## 29 December · first authorized record providers (draft checkpoint)

- Read-only JSON POST /api/sce/search. Fresh active membership and effective permission context only; caller-supplied club/identity ignored. Strategies/goals require existing target permission and Vereinsleitung access. Goal visibility is filtered in PostgreSQL before each limit: organization, creator, explicit user, restricted live role, active org-unit and explicit target-group grants. The canonical canSeeTarget predicate is repeated before returning results. Task records use the existing task detail permission and canonical buildTaskReadWhere; no shortcut for managers to confidential tasks.
- Exact legacy SCE and current tenant-code reference lookup uses canonical positive BigInt parsers, no similar-number fallback, only the current tenant. Archived/closed status is retained and read routes reauthorize. The response contains kind, title, internal route, reference and status only. No record contents, contact data, raw query persistence or new vendor. No schema, role or grant change. Unknown/hidden references behave identically.
- Initial title search uses escaped case-insensitive contains with a separate bounded exact title query, canonical authorization before ranking, up to 8 results total. Supports explicit task-open, active strategy/goal, completed and owner filters. Backlog is separate from status and not yet indexed; unsupported operators, source scopes and commands are explicitly labelled. Normalized accent/typo relevance for database titles, prefix ranking across arbitrary large candidate sets, recents, result-history restoration and other sources remain open. Navigation search remains instant and already permission-filtered.
- Remote request debounced 180 ms, aborted on query changes/close, stale payload ignored and internal route shapes checked. Account/club/member navigation remount key is the same as #1183. Uses inherited SCE surface/foreground/selection tokens, distinct type icons, one scrolling results area and keyboard selection. The API has no automatic write, mail, push or deployment.
- Local exact-schema verification: 371 migration files replayed in disposable PGlite through the real Prisma adapter; real role/override, membership, org/group and task predicates with synthetic identities and database rows. Nine integration cases green (including a latency sample). The restricted-test dataset included 24 hidden rows which could otherwise exhaust candidate limits. 17 existing parser/navigation tests and 4 mounted interaction tests green. Scope TypeScript and lint green. Local warm sample 20 requests, after 4 warmups, p50 90.3 ms / p95 230.7 ms / max 251.1 ms; single in-process PostgreSQL-compatible protocol, no CDN/Neon network, no load claim or validated 9.5 score. Baseline had no record lookup at all (not a comparable server latency).
- Updated real dialog browser fixture bundled successfully with actual Tailwind source and SCE tokens. Chromium wrapper exists but its executable is absent, so **updated visual geometry is unverified** on this executor. Previously recorded Chrome geometry applied only to the navigation-only draft. Signed-in STAGE desktop/mobile, customer theme, full build, cross-branch integration and production release remain gated. Direct uploads remain disabled; existing links and data unchanged.

Hosted first pass: performance safeguards green; route lifecycle/design governance failed solely on generated route-handler inventory drift (739 → 740). Regenerated route count and non-page entry without changing any page verification, baseline or enforcement. Local scanner/check: 308 pages, 233 authenticated visual, 0 blocking, 0 tracked debt. Re-run the hosted checks on this corrected head.

## 29 December 08:57 CET — authorized people and team providers

- Names of active people in the current tenant require the existing PEOPLE_VIEW authority; only names and route ID returned, never email, phone, avatar, private fields or guardian information. Bounded accent/umlaut variants support Müller/Mueller/Muller, without introducing extensions or a search vendor. Exact scoped name matches receive a separate candidate query. Inactive/foreign records excluded.
- Existing TEAMS_VIEW/MANAGE authority, active same-tenant teams and canonical current-season naming; exact codes distinguish F2 from F20/FF2, including a code split from the canonical long name. Historic seasonal aliases excluded. Result kinds enforce their canonical internal routes without appending unrelated filters. No grants or schema change.
- 12 real disposable database cases passed over 371 migrations, including new person/team cases with access revocation, foreign and inactive results, historic aliases, and contact exclusion. Warm mixed workload n=20 p50 79.82 ms/p95 172.63 ms/max 199.84; query mix differs from the earlier sample, so not an improvement claim. No hosted latency or signed-in visual rating.
- Broader entity coverage, relevance on large datasets, mobile/autocomplete performance and full signed-in desktop/mobile QA remain open. No change to document linking, direct uploads, hosted data or deployment.
- 17 parser/navigation and 6 mounted dialog tests passed, including typed person/team paths and rejected cross-kind or external links. Changed-file ESLint passed; all 14 initial entry budgets passed. AppShellNavigation 56,743 gzip bytes against 57,000 budget (257 bytes margin). Full signed-in and merged-branch performance remains unverified.

## 31 December 22:18 CET — bounded metadata search plan recovery (prepared, not released)

- The existing single-snapshot search must still require the exact current version belonging to the same document and tenant, CURRENT lifecycle and CLEAN scan belonging to the tenant. A disposable 1,000-record fixture exposed two repeated index-scan joins (499,500 discarded join rows each). Null-safe set membership for the unique version/document pair and scan IDs avoids the flattenable repeated joins; JSON projection uses the same metadata fields with no binary JSON conversion. No ACL, grant, ranking, lifecycle, authorization-before-limit, cache or schema change.
- Local interleaved reference/candidate, 20 observations each on 1,000 active clean documents (100 authorized, 900 hidden): identical ranked output, 19/8 Prisma operations; p50 157.85/64.11 ms, p95 202.92/73.61 ms. Exact current-version/foreign-document, wrong tenant scan and missing pointer, pending/unclean scan, dynamic grant, revocation, hidden crowd and ancestor tests passed. All 192 cases across 12 local suites, zero-warning scoped lint. The local PostgreSQL-compatible fixture is not a hosted physical PostgreSQL, network or independent 9.5/10 result.
- Candidate remains unpublished until existing exact navigation and finance release checks resolve. Existing signed-in desktop/mobile, integrated build/typecheck, strict lint, applicable governance and independently measured acceptance gates remain unchanged.
