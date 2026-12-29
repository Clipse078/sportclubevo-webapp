# SCE integration review · 29 December 2026

Base STAGE and PROD at initial reconciliation `37713ee237691d704203c840f2fc1fa5850a32bf`. This draft collects the changes below without closing or merging their source branches. The full hashes identify the reviewed snapshots.

| PR | Source commit | Scope |
| --- | --- | --- |
| #1176 | `48539404303ba334b772d45b604d3dabfd06a744` | Vereinsentwicklung: Archiv, Schreibschutz und Wiederöffnung mit Verlauf |
| #1177 | `2362fdfd7c9e543bc23064e2beaaba65bbfa45e8` | CR078: keep Verantwortlich search results and actions visible |
| #1178 | `81307d23c04a6b24ffccb34cf0508aa3a066371a` | CR079: support lists and checkboxes in Ziel descriptions |
| #1179 | `96314f7813f6716a9ad08756db0163e898b72f1b` | CR003: check current Workspace access for strategy document references |
| #1180 | `1726dce3aa54113fb576a3dbdb02d2441eb964e4` | Reconcile CR001–079 against STAGE and PROD at 37713ee |
| #1181 | `384f3c9c56036bc5d33f2bcda898852960cae4a7` | CR080: unified notifications and unread assignment journey |
| #1182 | `5c0bc44cb63c9d51a2589b77c62aa6151650e018` | CR021: respect seasonal team publication in public event feeds |
| #1183 | `4817352324cff4f9aa11ffbe47ba96dea7fa3e52` | CR080: refresh web notification bell on return and cross-tab changes |
| #1184 | `dcdaf1a883fc2a698fca786911a0915380b662ae` | CR081: global SCE search design and German query interpretation |
| #1185 | `50908407168ff345f4d44cd1b130dba4b3e25b7e` | CR082: shared person preview and meeting minutes target image |
| #1186 | `741bf17b80bda4b57f8fc61600c5c447a25fcb64` | CR076 Guard native club notice identity and approval dates |
| #1187 | `97836153730fa3018e2ef4b3d94329eb822b2a31` | CR075 Keep native action refresh and feedback within the initiating account |
| #1188 | `e6c219eede61006f7edf402ec0f5d620bb3ad391` | CR074 Verify tenant, document and version identity before storage access |
| #1189 | `07e2533207d3ca79247560b27c9065257c7dbb2f` | CR075 Guard personal participation writes against stale authority |
| #1190 | `fd677a9c8fb09d13f136ac3e5dc8cfa54c8f9cd4` | CR026 and CR075 Bind team documents to the current membership and roster |
| #1191 | `97518c9d687ad598c11affa0264a6a460ef4cf6e` | CR026 and CR075 Restrict team attendance reads to the current roster and events |
| #1192 | `29686d1f09e22781d8850a240855f861f4cf1345` | CR026 and CR075 Save team attendance and audit entries atomically |
| #1193 | `dbc67d965b77dd65145bddaea0a88557e836cd90` | CR026 and CR075 Align team participation rosters, counts and event ownership |
| #1194 | `40620843e9a0f13bcaf6b62a911e91004b6deee0` | CR075 Restore planning access and publication regression checks |
| #1195 | `8b6eabcd8811de5131c7a7af4427fef6f26ef5c5` | CR075 Save manager participation responses and their audit records atomically |
| #1196 | `bd65850d9462d3744cc3b8c9e98a0f7904a29e82` | CR075 Keep empty team permissions empty in all three planning composers |
| #1197 | `b34e622ee6c9e9fec28dd899189a263b90a17af2` | CR075 Align planning team permissions with active organisational scope |
| #1198 | `ee67d688e885a3c9316b708034912de4dabcbe84` | CR075 Bind activity creation and draft resume to live club membership |
| #1199 | `c55118cba740f13db2d995a641633c3a61ab5ef8` | CR075 Use shared planning actions and guard the club event directory |
| #1200 | `1fd28e673949034f90767e1d6a7cedec55513f83` | CR074 Preserve private Workspace access after the final rule is removed |
| #1201 | `c9dd1017903c607b8cc6bccd69377086429325d9` | CR026 and CR075 Recheck staff management and audit role changes atomically |
| #1202 | `402664d705f8a463dee29ea664504cb9fc175b55` | CR021 Preserve seasonal visibility and require audited team publication changes |
| #1203 | `d8e8f92dc6eddbf798578255f06b2022ab78b627` | CR075 Isolate team organisation, competition and provider labels by club |
| #1204 | `b3bd07197b9343e025594a91287084ed0a20d87d` | CR026 and CR075 Restrict trainer suggestions to the current team placement |
| #1205 | `cea6911183890edd2af4607e561c8c5e59d54098` | CR026 Apply roster and birth-year rules before limiting people search |

## Dependencies and resolutions

- #1176 precedes the two #1183 notification migrations. Apply migrations in lexical order on a disposable copy first. Preserve lifecycle history in integration fixtures. Verify existing open, archived and backlog records before any hosted rollout.
- #1176, #1183 and #1185 share the owner and strategy writes. Keep the closed-record guard and bind the actor to the transaction. Require a durable audit event before publishing an assignment and revalidate the assignee. #1177 and #1178 share the resulting detail flows.
- #1181 defines CR080. #1183 implements web assignment events and the bell. #1184 and #1185 consume live authorization. Budget-check the combined navigation and meeting bundles. Regenerate route inventories from the combined API tree.
- #1179, #1188, #1190 and #1200 share Workspace access requirements. Keep direct uploads disabled. Preserve existing links and require current read authority.
- #1182 and #1202 share seasonal publication. #1189 through #1199 and #1201 through #1205 must be reviewed together for tenant, roster and event scope. Deny stale membership and empty team grants.
- #1186 and #1187 share the native client. Keep the policy endpoint inactive pending trusted versions, club approval and device verification.
- #1180 is the register snapshot. Source draft notes are historical evidence, not a release status.

## Held separately

- #1160 `2382f2d922c63d60092d84e99c6c4ff7bedb3105` — Scanner and quarantine infrastructure conflicts with the current upload hold.
- #1166 `5747bafa033eef43b41e9b662bbfc53da5cdb32b` — Older mobile demo conflicts with the current native client.
- #1167 `6b3d06a8ac5c52065fc372afc66168fdf949ddf4` — Database TLS change needs independent connection and cold-start verification.
- #1168 `3d3efbb169821870ded5de66ecb2fbf47daea3d5` — Direct upload activation remains explicitly out of scope.

## Release decision

Require full build, integrated regression, permission and migration checks before STAGE. Verify desktop, mobile, data preservation and performance on the exact STAGE revision. PROD requires separate approval. No outbound or paid service activation.

## Integration follow-up

[Initial GitHub run](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52480644165) at `e20c36f` passed build, type checking, finance, communication, organisation and native client. Club regressions found 28 failures in 12 files. The second revision aligns them with canonical redirects, permission checks, the archived tree, task ordering and document controls. Local rerun passed 72/72 in those files. The complete suite must run on the new head.

Local synthetic checks passed 30/30 assignment, badge and search cases against 374 replayed migrations via the in-memory adapter. Archive trigger checks passed. Privacy passed 49/49 after a setup timeout on a concurrent run. Client passed 105 tests plus mounted screen flows. Focused web UI and service suites passed 146 tests. No hosted data or device sign-off.

The bell now supports tab-local opt-in refresh, verifies focus at poll time and differentiates goal and strategy alerts. Search offers personal shortcuts and a separate card for the selected authorised person, with initials and an existing profile route. No extra directory fields are fetched. A membership change remounts the native privacy view, and closing it clears the result. Native activation and unreviewed outbound delivery remain off.
