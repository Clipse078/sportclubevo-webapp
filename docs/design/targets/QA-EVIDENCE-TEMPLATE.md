# SCE CR visual acceptance evidence (required before STAGE feature deployment)

Use one record per CR or explicitly linked group of CRs; write a real record in the scoped PR or a versioned QA record linked from it. Keep this template blank. Do not mark PASS without actual execution. Only commit privacy-safe evidence with synthetic/authorized fixtures and redacted identifying details. A secure authorized evidence link may be used instead of storing images containing private data.

| Field | Required evidence |
|---|---|
| CR IDs / scope | Each applicable ID, affected route, state and workflow |
| Candidate | Exact commit SHA, build, local or isolated preview, test date |
| Visual reference(s) | Versioned gallery file link(s); additional approved references if needed |
| Design deviation | None, or documented material deviation and owner approval link |
| Desktop | Actual screenshot link(s), browser, viewport (representative 1280/1440/1920px), theme and synthetic role; target comparison and functional result |
| Mobile | Actual screenshot link(s), browser or device, viewport (representative 360/390/430px), theme and synthetic role; target comparison and functional result |
| Responsive / states | No unintended overflow or clipping; usable touch controls, dialogs, tables and navigation; loading, empty, error, success, long content and restricted access as applicable |
| Accessibility | Keyboard navigation, focus visibility/order, labels, contrast, screen reader semantics where relevant |
| Workflow and scope | Written acceptance criteria, create/edit/delete or relevant actions, role/tenant negative checks, cache/freshness where relevant |
| Performance | Baseline and candidate under documented conditions; relevant budgets; no material regressions |
| Native impact | CR077 applicability and separate native acceptance or reasoned N/A |
| Quality | UI / UX / workflow / overall 9.5/10 goals independently evidenced; no inferred score |
| Regression | Focused tests, integrated build/regression and permission checks, data/migration safety where relevant |
| Disposition | PASS / HOLD / reasoned N/A; blocking issues and owner if HOLD |
| STAGE after deployment | Isolated alias, deployed SHA, actual signed-in desktop/mobile smoke, permissions; date and outcome |
| PROD | Separate release-owner approval, never implied by STAGE |

## Gate rule

All applicable pre-STAGE fields must be verified for all CRs included in the integrated candidate before deployment to STAGE. Desktop and mobile are distinct acceptance checks; a screenshot or a generated target alone is insufficient. Technical-only or documentation-only work records why visual QA is not applicable and its appropriate technical evidence. An unfinished, failed, or unverified applicable check blocks release; document accurate results, not fabricated approval. After deployment verify the actual STAGE build and repeat relevant desktop/mobile smoke and access checks. No PROD deployment without explicit approval for the exact release.
