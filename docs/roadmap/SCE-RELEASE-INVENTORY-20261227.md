# SportClubEvo release inventory — 27 December 2026, 13:44 CET

This is a read-only evidence snapshot of the 24–27 December consolidation, with separate Git and actually deployed references. It does not authorize a merge, deployment, new resource, payment, production data access or external delivery. The newer feature branch is still draft PR #1165.

| Layer | Exact SHA | Difference to snapshot feature head `1e927c1a26af8049964331424c197b923fae9001` |
|---|---|---:|
| Git STAGE branch | `21aa16f3506ed6c5168931bff421acf122503df1` | 323 ahead / 0 behind |
| Hosted isolated STAGE, stage.sportclubevo.com | `b5b7dd80e488e58cdffa9957175ffc202db17513` | 213 ahead / 0 behind |
| Git PROD and hosted live fcallschwil.sportclubevo.com | `33972264dcf9d0aecbc5e8aa6a5c5a79691091c4` | 359 ahead / 0 behind |

GitHub compare checked each of the 21 merged PR merge-SHAs against the exact deployed SHAs, feature head and Git STAGE. A positive cell means ancestor with zero behind, NOT authenticated workflow acceptance, not identical final file content, and not evidence that an older workflow is operational. The 26–27 December work is mainly in #1165, which has NOT merged. The user-visible gap is real; not a browser cache issue. At 13:44 Vercel returned READY on both previous deployment IDs; custom acceptance environment has exactly one custom project domain (stage.sportclubevo.com), while the same project retains live production domain routing. Do not update the production target or push/merge the historically live-linked STAGE branch in this cycle.

| PR | Work package | Merge SHA | Git STAGE | Hosted STAGE | Live PROD | Candidate |
|---|---|---|---|---|---|---|
| [#1143](https://github.com/Clipse078/sportclubevo-webapp/pull/1143) | Controlled Sponsoring release candidate — migration safety + #1113–#1115 | 06f7462c | Yes | Yes | Yes | Yes |
| [#1144](https://github.com/Clipse078/sportclubevo-webapp/pull/1144) | Controlled release candidate — unified record communication #1116 | c15bcab2 | Yes | Yes | Yes | Yes |
| [#1145](https://github.com/Clipse078/sportclubevo-webapp/pull/1145) | Controlled release candidate — optional Club Staff role preset #1139 | 860d3f66 | Yes | Yes | Yes | Yes |
| [#1146](https://github.com/Clipse078/sportclubevo-webapp/pull/1146) | Controlled release candidate — 24 independent redesigns, combined CI | 703c47e2 | Yes | Yes | Yes | Yes |
| [#1147](https://github.com/Clipse078/sportclubevo-webapp/pull/1147) | Controlled Datenschutz release candidate — provider evidence, weekly report, onboarding and policy hold | b7582bf3 | Yes | Yes | Yes | Yes |
| [#1148](https://github.com/Clipse078/sportclubevo-webapp/pull/1148) | Vereinsentwicklung 2.0 • Strategie, Ziel und Aufgabe | 7935d110 | Yes | Yes | Yes | Yes |
| [#1149](https://github.com/Clipse078/sportclubevo-webapp/pull/1149) | Sitzungen • simplify agenda preparation, navigation and live capture | 3331a74b | Yes | Yes | Yes | Yes |
| [#1150](https://github.com/Clipse078/sportclubevo-webapp/pull/1150) | Sponsoring · record-specific communication workspace and recipient picker | 0feebfaa | Yes | Yes | Yes | Yes |
| [#1151](https://github.com/Clipse078/sportclubevo-webapp/pull/1151) | Sponsoring · connect confirmed delivery and scanned uploads to the shared engine | 36a19cbb | Yes | Yes | Yes | Yes |
| [#1152](https://github.com/Clipse078/sportclubevo-webapp/pull/1152) | Vereinsentwicklung · inline creation and confirmed deletion at all three levels | 666767bb | Yes | Yes | Yes | Yes |
| [#1153](https://github.com/Clipse078/sportclubevo-webapp/pull/1153) | Refine Vereinsentwicklung mobile navigation, empty lists and task creation | 45aa20d3 | Yes | Yes | Yes | Yes |
| [#1154](https://github.com/Clipse078/sportclubevo-webapp/pull/1154) | Handle unavailable strategy links and restore task return navigation | cdf1f187 | Yes | Yes | Yes | Yes |
| [#1155](https://github.com/Clipse078/sportclubevo-webapp/pull/1155) | Assign goals to strategies from the goal summary and development tree | bc59ea79 | Yes | Yes | Yes | Yes |
| [#1156](https://github.com/Clipse078/sportclubevo-webapp/pull/1156) | Edit priority inline for strategies, goals and tasks | 08a776c2 | Yes | Yes | Yes | Yes |
| [#1157](https://github.com/Clipse078/sportclubevo-webapp/pull/1157) | Keep long titles clear of mobile delete buttons above priority rows | db9237ac | Yes | Yes | Yes | Yes |
| [#1158](https://github.com/Clipse078/sportclubevo-webapp/pull/1158) | Display saved priority changes in goal and strategy history | 82ea77fb | Yes | Yes | Yes | Yes |
| [#1159](https://github.com/Clipse078/sportclubevo-webapp/pull/1159) | Prepare dedicated ClamAV service for SportClubEvo | 481df402 | Yes | Yes | **No** | Yes |
| [#1161](https://github.com/Clipse078/sportclubevo-webapp/pull/1161) | Tenant-specific sponsor sender and restricted text-only delivery | acc30bce | Yes | Yes | Yes | Yes |
| [#1162](https://github.com/Clipse078/sportclubevo-webapp/pull/1162) | Finance overview · club workflows and budget progress | 21aa16f3 | Yes | Yes | **No** | Yes |
| [#1163](https://github.com/Clipse078/sportclubevo-webapp/pull/1163) | Isolated text-only sponsor reply registration | 33972264 | Yes | Yes | Yes | Yes |
| [#1164](https://github.com/Clipse078/sportclubevo-webapp/pull/1164) | Reduce sponsor directory and communication loading work | 230896ab | Yes | Yes | **No** | Yes |

All of the above have GitHub merged=true, base STAGE, and verified exact merge ancestry. Only #1159, #1162 and #1164 of these earlier merged PRs are missing from the live deployment. [#1160](https://github.com/Clipse078/sportclubevo-webapp/pull/1160) is a separate unmerged draft, source `2382f2d922c63d60092d84e99c6c4ff7bedb3105`; scanner packaging/real synthetic ClamAV CI is green, but operational private scanning and preserved attachment workflow proof remain unavailable. Do not treat #1159 as deployed scanner capacity or silently include #1160.

## Newer development in consolidated draft #1165

- Vereinsorganisation, team/season roster primary/additional placement, directory and private/foreign scope hardening.
- Three product roles, Benutzer & Zugriffsrechte, effective grant explanations, scopes, expiry/revocation, history, separate sensitive permissions. Real-account hosted reconciliation still must be done against isolated synthetic accounts; no automatic grants.
- Unified communication target groups, message/campaign preview, sponsor recipient and attachment privacy/sender scope, consent and forms. No actual delivery or publication.
- Vereinsentwicklung strategy/goal/task hierarchy, order/priority/meeting workflows, tenant-bound actions, actual DB regression and historical links.
- Sunrise shared vector masters, contextual selectors and status consistency; residual whole-app visual audit remains and not all icons have been replaced.
- Finance existing workflow regression, connected workspace plan and read-only synthetic two-tenant management/operating/register browser baselines. No new Finance runtime redesign until consolidated STAGE accepted.
- 364/364 exact isolated canonical migration ledger reconciled at 11:06, including the seven-item approved reconciliation; prior four additive roster/development migrations already applied once. Anonymous isolated refresh previously imported 1 strategy, 6 goals, 4 meetings, 35 tasks and 6 links. No replay or production private data copy.

## Release first: frozen candidate, one controlled deployment

1. Freeze further noncritical features/checkpoint churn and wait for all seven exact-head CI workflows, including strict full TypeScript and unmodified Next build. Earlier exact `988e87b146df30e1d81ca688f6f9eb54559ad728` now seven green [full build](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52108341772); successors need their own evidence.
2. Confirm current Vercel included usage/build allowance or separately approved bounded single-build cost. Existing read-only data exposed billing history, not included allowance. Do not purchase or silently incur additional metered build cost. No hosted migration replay.
3. Reconfirm the sole custom acceptance domain and exact verified acceptance database/environment/outbound suppression. Use only the authorized Git-source feature SHA to one isolated custom deployment; keep Git STAGE and production routing unchanged. Verify build logs, alias and unchanged live SHA.
4. Authenticated synthetic desktop/mobile acceptance of all modules, including Sunrise, three-role multi-account matrix, organisation/roster, private communication/consent, Finance existing views and error/empty paths; no real delivery, scan upload of private data, payment or publication.
5. Review the operational private scanner dependency and separate legacy attachment release; obtain approval for exact reviewed PROD release/migration readiness. No uncontrolled PROD changes. Follow the Tulip Digital/SCE manifest and branch protection/release process; protect live-linked branches only through separately scoped operator changes.

Open PR: [#1165](https://github.com/Clipse078/sportclubevo-webapp/pull/1165) · [Commit log](https://github.com/Clipse078/sportclubevo-webapp/pull/1165/commits) · [Changed files](https://github.com/Clipse078/sportclubevo-webapp/pull/1165/files). The latest head may advance past this snapshot; re-evaluate exact comparisons before any release.
