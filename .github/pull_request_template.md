## Summary

<!-- What changed and why -->

## SCE Design System

Automation is authoritative — run `npm run test:design-system` locally before review.

- [ ] Canonical SCE components reused (workspace, surfaces, forms, dialogs)
- [ ] No new binary-setting checkbox (`SwitchToggle` / `SwitchThumb` for ON/OFF settings)
- [ ] Create flow modal-first or documented typed exception in `sce-design-system-exception-registry.ts`
- [ ] Responsive behaviour checked (no page-level horizontal overflow)
- [ ] Accessibility semantics preserved (focus, names, dialog/Escape where required)
- [ ] `npm run test:design-system` passes

## Testing

<!-- Commands run, regression areas -->

## Performance · target 9/10 or higher

Follow the [SCE performance manifest](../docs/roadmap/PERFORMANCE-MANIFEST.md). For documentation-only changes, state why there is no runtime impact.

- [ ] Identify the critical workflows, representative scale and performance budgets.
- [ ] Link before/after evidence by revision, device or job, environment and sample size. Separate cold and repeat visits.
- [ ] Record click and tap feedback, scrolling smoothness, layout stability, transfer, query growth, correctness and access checks as applicable.
- [ ] Report the lowest verified score and pending checks. Document regressions and the next improvement.

## Shared web + native delivery (CR077)

- [ ] Mobile impact recorded for changed app/backend modules in `docs/mobile/changes/` with reasoned web-only or follow-up scope where applicable; `node scripts/mobile-impact.cjs --staged` passed before commit.
- [ ] Canonical server authorization, older app compatibility, and separate web/native acceptance identified.
- [ ] Client simulation, real server/DB checks, native export and device checks reported separately; any blocked gate and rollout dependencies explicit.

## CR target design and pre-STAGE visual acceptance (mandatory)

- [ ] Identify CR ID(s), affected routes/states, and versioned [target design reference(s)](../docs/design/targets/README.md); link approved material deviations or identify a technical-only / documentation-only exemption.
- [ ] Compare actual signed-in candidate screenshots against target(s) on desktop and mobile (document viewport, role, theme, environment and exact revision); include alternate states, usability, overflow, keyboard/focus and access checks.
- [ ] Link completed [per-CR QA evidence](../docs/design/targets/QA-EVIDENCE-TEMPLATE.md) with results for desktop and mobile, scoped regression and performance. Native applicability checked separately under CR077.
- [ ] All affected CRs meet their written criteria and design/UX/workflow/overall 9.5/10 goals with real evidence; unresolved material deviations, unverified device QA, or other blocking failures mean HOLD.
- [ ] Integrated candidate verified before STAGE; authenticated desktop/mobile smoke and permission checks repeated on exact deployed STAGE revision. PROD requires separate approval.
