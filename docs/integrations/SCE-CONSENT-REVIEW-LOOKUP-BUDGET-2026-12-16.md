# Consent review lookup budget — 16 December 2026

Baseline: 5203480d2e6c2389a054a073ff1411ca1b9581c9 (reader unchanged from a0251b8f). Outcome: preserve recipient, response and authority holds while removing per-person database lookup bursts.

## Budget and change

For up to 25 selected subjects, require one bounded authority-review lookup. For a 25-recipient reminder preview, require at most four ORM read calls: delivery list, decision history, authority review and exact guardian pairs. Existing write-time authorization and association rechecks remain unchanged. No persistent cache or cross-user reuse was introduced.

The batched authority reader retains the latest review rule, a conservative hold above 100 relevant declarations per subject and fail-closed overflow above 2,500 rows. Every lookup binds tenant and selected subjects. Missing exact guardian pairs remain held. Complete yes/no responses and withdrawals stay excluded from reminders.

## Local evidence

Windows, Node 26.13.0, in-memory synthetic fixture with 25 distinct subjects/guardians and SENT original deliveries. Six alternating baseline/candidate runs produced identical preview fingerprints and 25 candidates. Baseline used 52 ORM read calls; candidate used four in every run. This is a call-count comparison, not PostgreSQL statement counts, network latency, concurrency or field performance.

Seventeen targeted native checks pass: seven new batched-read regressions plus ten existing reminder-preview checks. Focused TypeScript and ESLint pass. The tests cover latest review outcomes, legacy per-subject limits, aggregate overflow, invalid scope, exact association matching, excess associations and unchanged answered/held/candidate classifications.

All three workflows passed on the preceding policy-check checkpoint 5203480d. Candidate CI/PostgreSQL and deployed rechecks are required. End-to-end p75/p95, realistic large decision histories, concurrent workloads and physical-device interaction remain Unverified; no numerical quality score is claimed.

Temporary comparison sources were removed. No real data, sending, shared migration or production promotion.
