# CR081 · SCE Suche

Target 9.5/10. Proposed design and release checks. Draft implementation includes a compact header button, keyboard shortcut and responsive dialog for authorised navigation destinations. The intent parser is tested independently. Record providers, expanded desktop field, recent items and actions remain pending.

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
