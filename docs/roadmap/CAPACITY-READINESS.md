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
