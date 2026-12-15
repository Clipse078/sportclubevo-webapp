# SCE capacity and overload readiness

14 December 2026 · Proposed release criteria for higher concurrency. Capacity has not been certified.

A roster of 1,000 members says little about peak demand. Record simultaneous active sessions, requests per second by workflow, jobs per minute and database work per request. Establish the busiest five minutes and busiest hour from aggregate telemetry. Preserve privacy by excluding names, emails, query parameters, tokens and raw SQL.

## Findings

- The application pool in `lib/db/prisma.ts` is reused per runtime. It passes only the connection string. Installed pg-pool defaults to 10 connections per pool with no configured checkout deadline here. Requests can queue. This is not a fleet limit. Inventory separate pools, background workers and deployment overlap before sizing. Confirm production pooling and compute limits separately from QA.
- `lib/auth/rate-limit.ts` is instance-local. [Edge configuration](../security/vercel-auth-rate-limits.md) describes desired controls. Verify effective rules independently. Login throttling alone does not contain authorized reports or imports.
- A three-account meetings benchmark validates a small concurrent path. No evidence yet for a sustained multi-club peak, failure recovery or safe fleet size.

## Priorities before increasing traffic

1. Instrument pool checkout p50/p95/p99, queued requests, connection count, DB CPU, timeouts, function concurrency, cold fraction, error rate and queue age. Alert on sustained customer latency and failed saves. Report auth denials and deliberately rejected requests separately.
2. Choose a connection budget from measured DB headroom. Count all instances, planned overlap, scheduled jobs and reserved recovery capacity. Bound checkout time, pending work and query time separately. Fail closed on authorization errors. Preserve unsaved data and show a retry action. Prevent duplicate writes with tenant-scoped idempotency keys.
3. Apply fair limits by tenant and workload. Reserve capacity for login, attendance, scheduling and saves. Isolate bulk invoices, email, imports and reports with bounded workers and deduplication. Serve a delayed optional widget with a timestamp before sacrificing core workflows. Never cache grants across requests.
4. Verify rollback, backup restore in isolation, dependency failure and recovery. Stop retries amplifying bursts. Retry transient reads within a fixed deadline with backoff and jitter. Verify a timed-out write before retrying it.

## Proposed test ladder

Use a separately budgeted, isolated load environment with synthetic clubs and accounts, emails disabled and no bank calls. Verify it does not share constrained production resources. No automatic load generation or production configuration changes.

- Start with 3, then 10, 25, 50 and 100 independent active users, one level at a time. Use realistic pauses and multiple tenants. Run 10 minutes per level plus a 30-minute sustained run at the expected peak. Include a burst at twice the observed peak only after lower levels pass and within explicit cost limits.
- Replay evening training attendance, weekend Matchcenter and calendar traffic, then a simultaneous 1,000-person import or 800-invoice job for one club. Compare other clubs against their unloaded baseline. Verify isolation with sentinel records. Rotate sessions, revoke access mid-run and confirm immediate denial.
- At each level require zero leaked records, lost or duplicate writes and unauthorized successes. Stop immediately on any correctness failure. Proposed performance gates include p75 LCP ≤2.5 s fresh and ≤1 s warm per viewport, p95 interactive API ≤750 ms, unexpected errors <0.1%, bounded queue depth, no sustained pool saturation and recovery within 60 s after a burst. Stop escalation on a missed gate. Keep raw worst observations and count dropped traffic.
- Publish the last passing load, workload mix, duration, infrastructure, cost, failure point and remaining headroom. Recheck after major query, hosting or concurrency changes. Never infer a user ceiling from one route.

References include [Google SRE on overload](https://sre.google/sre-book/handling-overload/), [Vercel connection pooling](https://vercel.com/kb/guide/connection-pooling-with-functions), [Neon pooling](https://neon.com/docs/connect/connection-pooling) and [pg pool controls](https://node-postgres.com/apis/pool).

## Architecture decision · retain Vercel and Neon during measurement

Keep one application with clear module boundaries. Separate interactive reads, authoritative writes and background jobs by resource budget. Keep authentication, authorization and tenant isolation on every path. A smaller schema is a startup experiment only. Before extending it, bind it explicitly to supported operations. Validate nested relations, transaction affinity, filtering, revocation and query parity across the full supported set. Do not enable the QA delegate switch platform-wide.

| Evidence to collect | First action | When to compare alternatives |
| --- | --- | --- |
| High cold initialization, healthy warm latency | Reduce startup work, align app and DB regions, compare warm worker options | If the cold budget still fails, benchmark the same app on a small always-on service near the same database |
| High checkout or query latency | Reduce fan-out, profile slow queries, limit concurrency and check compute headroom | Compare database plans or providers only if measured throughput, recovery or cost is still unacceptable |
| One club's batch delays other clubs | Move only heavy jobs to a durable queue with per-club fairness and bounded workers | Consider dedicated worker hosting before moving interactive traffic |
| Reliability, residency or cost constraints | Establish required uptime, restore time and acceptable data loss, plus a monthly peak budget | Run a like-for-like pilot for any unmet requirement with a tested rollback path |

Compare one layer at a time using the same region, fixtures, user mix, cold/warm split and cost window. Require a measurable gain worth the operational overhead. A managed deployment does not by itself prove any user capacity.

## P0 trial · 14 December 2026

[Preview df3b0e1af](https://sportclubevo-webapp-stage-qoxby7rcg-mds-projects-462da62c.vercel.app/vereinsleitung/meetings) · [anonymous measurements](capacity-local-2026-12-14.json) · [Vercel load test policy](https://vercel.com/kb/guide/what-s-vercel-s-policy-regarding-load-testing-deployments)

**Decision.** Retain for isolated evaluation only. No production deployment, plan or infrastructure changes. SCE team plan checked as Pro. Hosted stress testing needs a prior arrangement with Vercel Sales or Enterprise approval. No load was sent to Vercel. Before any hosted test agree the environment, schedule, source IPs, traffic ceiling, duration, endpoints, ramp, owner, stop conditions and provider support contact.

**Scope.** Explicit SCE_CAPACITY_TRIAL=1 with matching nonempty data fingerprints and Preview environment. Per runtime pool maximum 8, 48 pending checkouts, 1200 ms checkout/connection timeout. These are not a total fleet budget or an execution deadline on running statements. GET /api/meetings has 12 active slots and 24 FIFO waiters for up to 400 ms. Capacity failure returns private 503 with Retry-After 2. No automatic write retries. Other routes do not have this admission queue. The 15-model QA reader is enabled only for this experiment. The optimized read uses one live actor for permissions and visibility. Production defaults unchanged.

**Functional Preview.** One synthetic session per revision. 48 private records from the correct owner, no overflow at 390, 1440, 3440. 403 on role revocation. Authorized requests fc7845339 and df3b0e1af used 39 and 26 pool checkouts, 194 and 456 ms respectively. Single observations cannot establish latency improvement. All temporary grants and records removed. 450 tests passed across 55 files.

**Short local tests.** Isolated Frankfurt QA Neon compute, up to 1 CU, local HTTP server with the real meetings GET handler. Test adapter supplies a synthetic session. No hosted login, edge, browser rendering or real multi-instance scaling in this test. Four synthetic tenants, 100 identities, three private meetings per identity. Verify exact ownership on every success. Stages 3, 10, 25, 50, 100. At least 30 reads per stage, two or more cycles, paced up to about 10 requests/s. Stop above p95 750 ms or residual queue. The initial six-read pilot stopped at 891 ms. Baseline B hit 1174 ms at 100. Optimized C stopped at 755 ms at 10. Identical repeat D reached 256 ms at 100, saved harness repeat 247 ms at 100. Five requests overlapped at peak in both successful 100-user stages. Revocation and recovery passed. Do not extrapolate to long sustained demand.

**Burst.** A separate synchronized local 100-call test completed six with correct data, 94 explicit retry responses, zero unexpected failures. Next read 186 ms. Local-only five-slot, 20-waiter, 500 ms admission experiment completed ten, 90 retry responses, next read 180 ms. Its queue metric was unavailable because of a separate module instance. Not deployed. One server cannot serve 100 simultaneous reads within budget. Next reduce query fan-out and add tenant fairness, measured backoff with jitter for safe reads, fleet limits and distributed monitoring before wider rollout. The 9.5 target remains open.

**Reproduction.** Use a disposable development checkout with the generated meeting reader, dedicated QA role supplied privately via DB_INPUT and no other users of the synthetic fixtures. The local-only command is `npx tsx --tsconfig scripts/qa/capacity/tsconfig.json scripts/qa/capacity/local.mjs --isolated-qa`. Run the separate --burst option only after the paced checks pass. Reports are in .tmp. Pipeline Vercel CLI JSON logs through `node scripts/qa/capacity/report.mjs` for a one-shot summary. Exit code 2 flags failures, pressure, high latency, malformed data or insufficient samples. No continuous alerts configured. Measure representative mixed workloads and complete recovery drills before certification.

## 14 December 2026 · Tenant scheduling trial

Only the isolated capacity flag enables this meeting list GET path. The instance admits 128 requests. After authentication each club has up to 100 outstanding batched reads and one turn at a time, with four clubs running concurrently. Collect for 12 ms and expire queued reads after 550 ms. Active queries may take longer. Transaction conflicts on these reads get one randomized 25–75 ms retry within the admission budget. Pool pressure returns 503 with Retry-After. Writes are unchanged.

A fresh membership and direct role check and a club meeting query serve each eligible batch. Partition private rows by creator. Overrides, missing direct grants and clubs with restricted meetings go through full individual resolution under the original gate. No cross-request permission cache. Recheck the sufficient role predicate against policy changes before rollout.

### Evidence

Loopback HTTP, synthetic sessions, actual GET, isolated QA database. Each run used 100 distinct users with three private meetings each. Both client and server peaked at 100. Add `--burst` or `--burst --skew` to the local command above.

| Club requests | First attempt served per run | p95 in two runs | Total pool checkouts per run |
| --- | --- | --- | --- |
| 25/25/25/25 | 100/100 | 247, 332 ms | 8 |
| 70/10/10/10 | 100/100 | 267, 626 ms | 8 |

Earlier baseline served 6 immediately. An intermediate 32-user batch reached 1687 ms p95 under uneven traffic. Expanded to 100 and indexed private rows by owner. All four final runs passed the 750 ms gate with zero client retries, failures or remaining pool waiters. Checkouts count acquisitions across the burst, not SQL statements. Separate same-club restricted visibility, explicit denial, restoration, revocation, recovery and cleanup passed. DENY needs an override-enabled fixture per the existing resolver. Retry paths tested with injected errors. 458 checks passed across 56 files, scoped lint and route type checks passed.

No hosted load or deployment. Next verify sustained mixed requests with real session resolution, restricted clubs, cold starts, and multiple instances before rating platform capacity. Track tenant latency separately. The fallback path retains its original concurrency limits.

## 14 December 2026 · Four-module concurrency trial

Preview capacity flags only. The compact QA client includes 22 models. Generate it locally with `node scripts/qa/generate-meeting-reader.mjs` after generating the canonical client. No migration. Keep the existing pool and fingerprint limits. Add `--mixed`, `--mixed --skew` or `--mixed --cold` to the local-only reproduction command above. Run serially. Exit 2 records a missed p95 target. Run independently of local test suites.

Each burst starts 100 synthetic sessions with 25 requests per module across four disposable clubs. The loopback adapter resolves current permissions and invokes the module data loaders. It uses a fixture grant for news and validates returned club data. It does not run browser login, Next rendering, the full page guards or writes under load. Mixed results cannot be compared directly to the meeting benchmark.

| Read path | Balanced p95 | 70/10/10/10 p95 | Fresh application pool p95 |
| --- | ---: | ---: | ---: |
| Dashboard published news | 437 ms | 410 ms | 1397 ms |
| Mitglieder default first page | 456 ms | 427 ms | 1419 ms |
| Spielbetrieb operational durations | 423 ms | 397 ms | 1365 ms |
| Finance setup and capabilities | 424 ms | 399 ms | 1364 ms |

All 300 reads succeeded with peak client and server concurrency of 100 per burst. Eight connections and no residual waiters. Respectively 128, 78 and 128 observed checkouts. Checks included resolver comparison, four revoked grants, an individual denial alongside an allowed reader, per-club results and fixture cleanup. The directory fixtures contain 40–43 records per club. Cold means a new application pool with an already seeded database. This excludes hosting startup.

The request permission batch uses the existing role and override predicates. Tenant-wide results are copied per caller. Filtered directories are separate. Each news request keeps its own cutoff. Finance calculates the enabled count from the same list it displays. A 30 ms permission window missed the uneven latency goal at 1276 ms and was reverted to 12 ms. Three earlier warmup failures occurred during a parallel suite. Pressure errors now map to Retry-After in guarded HTTP reads. Page error handling remains separate.

**Open.** The 750 ms gate failed for the fresh pool. An earlier fresh pool reached 717 ms worst module p95. Instrument connection establishment and per-query timing, then verify sustained traffic with larger directories, real sessions, full pages, reporting and scheduling. No release or platform rating.

## 14 December 2026 · Cold pool and continuous workload

[Isolated Frankfurt Preview](https://sportclubevo-webapp-stage-53us0w5mk-mds-projects-462da62c.vercel.app/dashboard) · 37b6d00606f5516cfb94e2b0a258df5226b11364. The QA client uses relation joins. Two initial connections start inside the existing eight-connection budget and release immediately. Production settings and data unchanged. Preview source and measured app code match. Continuous workload support was added locally after deployment.

Use the local mixed command with `--cold --continuous` and optionally `--skew` (70/10/10/10 across clubs). Each of 100 synthetic users rotates through all four module reads immediately after its last response. Stop after one minute, 60,000 requests, an error or a read above 3 seconds. Exit 2 flags insufficient time or a missed p95 threshold. No hosted load was generated. Seed data and permission grants are removed after testing.

| Local p95 in ms | Dashboard | Mitglieder | Spielbetrieb | Finance |
| --- | ---: | ---: | ---: | ---: |
| Balanced fresh pool, first run with joins | 834 | 894 | 826 | 844 |
| Uneven fresh pool before grouped traffic | 1379 | 1508 | 1475 | 1452 |
| Balanced fresh pool before continuous | 681 | 726 | 700 | 676 |
| Uneven fresh pool before continuous | 464 | 496 | 480 | 487 |
| Balanced continuous, 40,000 reads, 55.91 s | 218 | 293 | 221 | 225 |
| Uneven continuous, 44,623 reads, 60.11 s | 185 | 253 | 242 | 187 |

The balanced run reached the original 40,000 ceiling early. Both continuous phases completed every request. The full minute reached 100 in flight, at least 433 reads per user, maximum individual 544 ms and zero remaining pool waiters. The earlier separate grouped trial completed 20,300 reads in 60.24 s. Resolver parity, revocation and cleanup passed. Fresh pool peak checkout waits varied from 316 to 846 ms. Cold p95 remains inconsistent. These samples use selected data loaders and synthetic sessions, excluding the full Next.js render and hosted startup.

### Full page observations

[Browser measurements](preview-fullpage-37b6d0060.csv) from 24 sequential authenticated Chromium loads on the protected deployment. Separate temporary QA identity per sweep with isolated permissions. Cleanup confirmed. The first opened Dashboard at 1440, the second opened Finance at 390 and reversed module order. Origin-scoped request interception disabled browser caching and blocked third-party requests. No CPU throttling or real devices. The expected route and content appeared in every case, zero page errors, CLS 0 and no horizontal overflow observed. Three LCP misses above 2500 ms included Dashboard 6908 ms (first byte 2887 ms), Finance 2804 ms and Matchcenter 2556 ms. No hosted cold instance marker was confirmed. Two samples per page and width are insufficient to certify the score. Next profile initial document and streaming latency separately from browser work, then compare five repeats with equivalent conditions and populated tenants. 460 focused checks passed with lint.

## 14 December 2026 - Mixed read follow-up at 1a107e66f

Local compact reader with isolated QA database and 100 synthetic users, 60.08 s. All 49,580 sustained reads completed. Peak observed queue 19, final queue zero. Isolation, permission revocation, recovery and fixture cleanup passed. The run returned nonzero because cold p95 exceeded 750 ms. This excludes hosted browser rendering and real sign-in.

| Module | Cold p95 ms | Sustained p95 ms | Sustained reads |
|---|---:|---:|---:|
| Dashboard | 807 | 181 | 12370 |
| Mitglieder | 840 | 246 | 12395 |
| Spielbetrieb | 801 | 196 | 12395 |
| Finance | 807 | 191 | 12420 |
