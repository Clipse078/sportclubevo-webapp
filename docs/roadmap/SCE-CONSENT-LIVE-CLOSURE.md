# Consent live closure

15 December 2026. Work continues on feature/clubcorner-consent / draft PR #1044. No STAGE merge, real invitations or production activation.

## Parallel tracks

1. Club approval: draft FCA-Medienfreigaben-Freigabepaket.md delivered privately for review. Not approved. Resolve controller address/contact, channels/accounts/recipients, child naming, retention, processors/international transfers and named approver. Do not copy personal import data into source.
2. Technical completion: implement and verify the gates below before live activation. Approval of a draft does not waive technical gates.

## Required behavior and evidence

| Gate | Acceptance |
|---|---|
| Separate privacy notice | Version/hash and presentation/acknowledgment event are distinct from optional media choices. No inferred grant and no bundled marketing consent. Record actual processor/recipient configuration. |
| Subject and guardian rights | Explicit representation declaration; unresolved rights or known objection blocks grants. A later positive response must not clear an unresolved conflict. Staff review is tenant-scoped, permission checked and audited. |
| Individual images | General category permission is insufficient: make intended image and publication context available for review before publication. Record asset/context/version linkage and cancellation/withdrawal. |
| Video channels | Video permission must not imply permission for every channel. Bind purpose and channel explicitly. |
| Sponsorship | Default disabled for initial live scope; future permission names sponsor, asset, purpose, channel and duration. No member-list disclosure implied. |
| Keys | Publish trusted public registry separately; retain old verification keys, explicit revocation policy and archival verification; never publish signing secrets. |
| Audit and retention | Least-privilege access, documented retention, bounded/idempotent purge and backup handling. Do not invent statutory retention durations. Initial IP capture remains disabled pending justified policy. |
| Imports/internationalization | Source totals reconcile to accepted/rejected/duplicate records; country/provider-neutral CSV defaults, explicit adapters and policy/channel configuration per tenant. |
| Quality/performance | Measure dataset, revision, environment and budgets under AGENTS.md; missing evidence stays unverified. No score inferred from code. |

## Current evidence

13838f4d3b3506d520a17e3fc5be36180cb3b60c: all three GitHub Actions workflows and Vercel passed. Receipt integrity/offline local checks: 7 passed. Deployed original receipt verified with independently fetched public registry; altered subject rejected. Declaration/choices/review synthetic screens checked at 320/390/1440/3440 without horizontal overflow. Updated receipt browser download and full measured quality/performance acceptance still open.

## Source basis

EDOEB, consulted 15 December 2026:
- https://www.edoeb.admin.ch/de/datenschutz-in-vereinen
- https://www.edoeb.admin.ch/de/umgang-mit-fotos

The individual-image/context requirement comes from the official photo guidance. Conservative objection blocking and initial sponsor disablement are proposed club operating rules, not claims of statutory requirements.
