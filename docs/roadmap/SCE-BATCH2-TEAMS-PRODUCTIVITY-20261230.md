# 30 December · CR034 + CR083 manual integration candidate

Base STAGE: `65d987c59506a1e16f6f69b462bb94072acef313`. Sources #1215 / #1208, plus actual assignment-time sorting and a localized truthful assigned-today indicator. No PROD, database changes, new role grants or extra Vercel preview.

## CR034 — Team/organisation analytics
- Scope: season analytics inside /dashboard/teams, with active-team/kader/staff totals, primary organisation and publication filters. [Directory target](../design/targets/CR014/teams-directory-v1.webp) and [programme target](../design/targets/CR016/team-programme-v1.webp); roster read capability required, active tenant and exact season, no personal data in the summary. Existing directory visibility unchanged; no mutation. Native team/season authority unchanged; no new native admin analytics screen in this slice.
- Prior isolated #1215 integrated build/typecheck and Chromium passed, but current integrated candidate still needs its own checks. Re-run fixture desktop/mobile and exact read authority; signed-in role QA, target comparison and measured hosted performance not done. HOLD.

## CR083 — Meine Aufgaben
- Scope: own-account dashboard section, canonical assignment predicate, exact open and urgency counts, fresh on navigation/focus, same-browser invalidation after mutations, today-assigned ordering for nonurgent items using canonical assignment timestamps. [Task target](../design/targets/CR083/dashboard-desktop-v1.webp). No RT push, background polling, endpoint, migration or native contract activation. See detailed CR specification and mobile record.
- Signed-in synthetic desktop/mobile with both themes and real workflow acceptance required; fixture render is not signed-in acceptance. Cross-device commit-to-render 5 seconds and hosted performance remain HOLD. No numerical quality score inferred.

## Out of candidate
CR081 global search: documented representative tail latency still above target; keep on its scoped branch, do not silently waive the gate.

## Release disposition
HOLD pending exact combined CI, signed-in role desktop/mobile, target comparison and performance evidence. Do not promote or claim acceptance on compilation/fixture checks alone. STAGE-only after gates; PROD separate.
