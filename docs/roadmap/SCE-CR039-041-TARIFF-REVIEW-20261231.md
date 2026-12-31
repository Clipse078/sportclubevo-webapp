# CR039/041 — tariff preview disclosure recovery (31 December 2026)

**Disposition: candidate HOLD.** PR #1235 only; no STAGE/PROD change or activation. References [person membership](../design/targets/CR038/person-membership-v1.webp) and [family reconciliation](../design/targets/CR041/family-reconciliation-v1.webp), route `/dashboard/finance?work=fees`, existing Copper White disclosure, authorized synthetic staff. No design deviation proposed.

## Verified defect and implementation

- Authenticated candidate `7452ddd0` [CI 52859909523](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52859909523) passed focused tariff linkage/family tests, integrated build/typecheck and safeguards. The actual browser timed out waiting for the Stichtag field after opening the review disclosure; no signed-in acceptance.
- New regression renders server HTML, opens native details and lets its toggle event finish before hydration, then requires the real date field and exactly one tenant-scoped options request. The predecessor fails this assertion (original implementation, same test); fixed component passes it and all five mounted preview tests. The reason is a missed toggle before client hydration. Whether this caused the CI failure remains to be confirmed by actual browser rerun.
- Recover an already-open disclosure once after hydration; native open/close UX remains unchanged. Synchronous request guard prevents two reads from the hydration and toggle paths. Closed panels remain lazy, unchanged explicit retry, permission, tenant, revision, family opt-in and aggregate counts. No extra data, writes, new grants or API changes. Native applicability: web-only, existing impact record.
- The signed-in QA now asserts actual open state and captures synthetic failure evidence if the original date locator fails; assertions and timeout unchanged. Existing focus, conflict, deduplication, no family permission, anonymous exclusion and six viewport tests preserved.

## Exact candidate gates

Local mounted preview: 5 passes / 0 failures with corrected source; new regression failed intentionally against original predecessor before restoring the fix. Changed-file ESLint: zero warnings/errors. React development hydration warns about the expected native open attribute changed before hydration; DOM remains open and recovery works. No full local typecheck/build claim: Prisma engine download blocked; system Chromium launcher lacks its binary and official Playwright download denied, so authenticated and actual browser candidate checks must run on existing CI. No assertion removed or relaxed. No new resource or runner purchased.

Performance budget: closed disclosure 0 option calls; already-open disclosure exactly one scoped option call (verified by regression), existing server permissions and cardinality unchanged. First/repeat entry, interaction timings, responsive actual screenshots, themes, hosted signed-in smoke, performance and UI/UX/workflow 9.5/10 independent scoring remain HOLD. Use six desktop/mobile screenshots and exact candidate authenticated PostgreSQL/Chromium QA before any STAGE evaluation; no PROD action.

### Further exact candidate checkpoint (00:58 CET)

CI 52864936854 on 002018fb: integrated build/typecheck and focused suite green; signed-in Chromium failed the exact native disclosure state after keyboard Enter, before any date or tariff selection. No completion or release claimed. The candidate is integrated onto new STAGE adc2bd1a and retains the real pre-hydration recovery with five mounted tests passing. Signed-in QA now proves the target summary is unique, visible, scrolled into view and actually focused, then presses Enter and waits for the exact native open state (no JS toggling or mouse fallback); failure evidence includes screenshot and focus state. No original business checks removed. Real signed-in run and independent quality gate still required.
