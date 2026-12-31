# Integrated STAGE release train — 31 December 2026

**HOLD — preparing real releases, not a deployment or acceptance claim.** Product owner extended the ongoing run to 1 January 2027 14:00 CET, with STAGE delivery as the explicit primary priority. Verified current STAGE base adc2bd1a69d8a23dea74f30128b32e6d0430b8ee; PROD baseline 37713ee237691d704203c840f2fc1fa5850a32bf unchanged. Six non-overlapping application-source candidates were reconciled against that exact base.

| Draft | Exact source head | Scope |
|---|---|---|
| #1234 | e1fdd3e7bc68bf88133d12d02e091b7729347282 | CR043 legacy membership review |
| #1235 | 78179d2618258824d6920706ad6498aed9e46dfe | CR039/041 tariff review |
| #1237 | a8b62146fbfdfd1929ff8943059e1a5811c4101d | CR084 persistent adaptive navigation and scoped legacy bookmarks |
| #1238 | e98d47cd0d18d53a8dcda7e39006c42c934f264a | CR023/024/028 team creation, season publication and rollover |
| #1239 | 84d15d14d3647245b503cc448aa6e6257c9266cd | Shared release-gate recovery |
| #1240 | f2a309387ecdd450aa6c22a42fbf6234deeceb53 | CR058/059/061/064 funding and procurement |

The integration compares and preserves exact Git blob hashes for all application sources and target assets. Only the CI job selector union, combined AGENTS product decisions (single tree and toggles only), documentation whitespace and this evidence were reconciled. Preserve all original mandatory build, strict lint, actual browser, disposable migrated DB, permission/tenant isolation, route/performance, native and design governance; the integrated branch is added to the exact existing job selectors, without skipping or weakening tests. Run all applicable checks on the integrated head; resolve gate errors before a STAGE merge. No PROD, FCA operational alias, hosted migration, extra paid resources or new permissions. Existing limited STAGE exceptions do not extend to this candidate. No score/acceptance derived from the isolated results.


## 02:48 CET — release gate recovery on the integrated source

Exact isolated quality head 84d15d14: build/typecheck and 84/84 actual mounted/Chromium cases passed; mandatory lint 144 errors and 893 warnings (247 baseline → 144). Train source now isolates match-specific SFV detail requests (keyed remount, request abort, no late prior-match disclosure), removes unused tournament tile ref API with no callers, starts and restarts kiosk rotation clock only in committed effect lifecycle. Updated real regression exercises old-to-new match pending request and late response. Local 25/25 existing mounted suites plus 6/6 match suite including new cancellation case passed; exact CI step requires 26 tests in existing typecheck runner. No production calls, data migration, or native contract changes. Branch preview deployment explicitly disabled in Vercel config; no deploy until gates clear.

## 02:58 CET — targeted recovery of the mandatory whole-repo lint and CR084 zero-warning gate

Removed 555 lint-reported unused import bindings in 300 files, only where exact baseline file bytes matched the report; explicit side-effect imports and import declarations with comments were left alone. Typed synthetic browser window contracts and mock data and replaced non-ESM test imports without removing assertions. Calendar route fixture now requires the intended rendered component; local 207/207 focused and 11/11 route tests passed before the broader import-only cleanup. Corrected stale role-assignment draft on person/server baseline change, date field prop reset, person-picker active option reset, empty planner cluster close, resource-specific occupied confirmation state and portal hydration. Role regression 3/3 includes person switch and same-baseline draft preservation. Wider UI checks 97/100; all three exact failures reproduced independently on the unchanged quality baseline (two backdrop CSS expectations conflict with current design, one aggregate inspection fixture expects actions not rendered). These remain unresolved; do not weaken assertions or mark the integrated gate green. Full typecheck and strict lint still pending, actual Chromium and independent performance/acceptance not claimed. Release priority remains STAGE CR delivery.
