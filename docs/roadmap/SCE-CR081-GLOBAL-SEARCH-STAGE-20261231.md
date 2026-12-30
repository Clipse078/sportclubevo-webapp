# CR081 — Global search STAGE evaluation

Released 31 Dec 2026 00:29 CET; 41/83 original CRs live including existing Live. PROD untouched.

- [PR #1233](https://github.com/Clipse078/sportclubevo-webapp/pull/1233), candidate `17c8c36269bd5fd034ffa7d245c6b238917c9c05`, exact STAGE merge `2d61d65db37ba263f303ddefb27e89dca74106ac`.
- Expanded permitted organization-unit search, explicit document/folder lookup, semantic result icons and authorized task-create shortcut. A single scoped recursive metadata/ancestor/grant query replaces tenant-wide graph hydration. Canonical ACL before rank/limit; current clean document version only, no content, private metadata or additional services.
- [Exact integrated QA 52860064891](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52860064891): 53/53 focused cases, build/typecheck, migration, route, design and performance safeguards green. Signed-in actual isolated PostgreSQL/Chromium 1440/390: exact results and links, no hidden or pending or malformed broadening results, ACL revocation checked, no horizontal overflow. [Screenshot artifact 18286561150](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52860064891/artifacts/18286561150).
- 1,000-record fixture (100 readable, 900 denied): 20 warm signed-in samples each, desktop p50/p95/max 49.4/53.5/55.1 ms, mobile 48.1/50.9/55.3 ms. In-memory 1,000-record p95 333.4ms vs baseline 112.7ms; operations 19→8. In-memory broad search is slower than baseline while within 400ms warm ceiling. Real isolated PostgreSQL p95 below 300ms. Hosted signed-in latency not measured.
- Vercel READY `dpl_AqEwrfSgcJzguUMtkP75gVD9aWkr` and stable [STAGE](https://stage.sportclubevo.com) alias exact. Health and diagnostics HTTP 200, commit/ref exact, identity PASS, isolated database fingerprint f2b339b5eb5271d1, DRY_RUN. PROD `37713ee237691d704203c840f2fc1fa5850a32bf`, FCA operational alias unchanged.

## Open evaluation items

Independent 9.5/10 and full target visual parity are not verified; no hosted signed-in session. Scope is explicit for documents/folders; full broader unscoped discovery, calendar, sponsorship and finance sources and additional commands remain open. STAGE evaluation, not PROD acceptance.
