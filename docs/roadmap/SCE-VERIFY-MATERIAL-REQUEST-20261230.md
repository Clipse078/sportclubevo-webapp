# Material request and stock authority checkpoint

30 December 2026, 05:04 CET · PR #1210 · parent 00d981a46451af7d1866400fad7670835a824a06

- Prior exact CI 52668675632: 601 selected cases passed (14 + 184 + 16 + 85 + 74 + 228), no skips in those groups. Build, typecheck, native client and seven applicable safeguards passed; two branch-specific workflows skipped.
- Exclude test stock from ordinary material requests at both selection and server decision. Existing approved historical handoff and explicit individual demo inventory remain available under the existing authority; this is not a migration or deletion.
- Submission verifies the exact stock revision inside the existing serializable request transaction. This does not reserve stock; approval still requires atomic issue and independent review. Denied stock history or people lookup now fails before private queries. Stale responsible-person fields are rejected, not silently ignored. Bound database integer revision input.
- Added four regression cases and two additional assertions; mandatory existing approval suite added to draft CI. No local checkout (DNS failure), no new-head results claimed. CR050/056/059/060 remain HOLD; seasonal custody, stock-first shortages, reservation and finance integration remain outstanding. No new service or deployment.
