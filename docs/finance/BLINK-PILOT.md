# SportClubEvo · bLink pilot brief

Status: prepared locally, no access request sent, no approval or bank relationship assumed.

## Initial request for SIX review

Subject — SportClubEvo | bLink Service User test access

Hello SIX bLink team,

We are preparing a read-only banking integration for SportClubEvo, a Swiss sports club management platform. Please advise on Service User support portal registration, test access and the current connectivity template. We plan to use AIS and Consent as a Service to reconcile CHF QR invoices and display dated booked closing balances. We do not request payment initiation. We would like to validate with the simulator first, then evaluate UBS and Basler Kantonalbank for a two-bank club pilot.

Please confirm the supported AIS and consent versions, callback registration for multiple club domains, test certificate requirements, provider availability for association accounts, transaction detail prerequisites, fees and the admission timetable.

Thank you.

## Owner inputs before sending

Confirm legal entity and website, named portal users with roles and business email addresses, and whether an existing SIX case or portal account exists. Add a contact phone if available. Confirm two target banks and whether a club officer can authorise each connection. Never include private keys, account credentials, codes or unredacted statements. Review the SIX privacy notice before outreach.

## Registration sequence

1. [Contact SIX](https://www.six-group.com/en/products-services/banking-services/contacts/connectivity.html) for portal access. [SIX process](https://docs.blink.six-group.com/docs/onboarding/start-with-blink/) separates portal registration from contracting.
2. Complete the [Service User template](https://docs.blink.six-group.com/docs/onboarding/technical-onboarding/technical-onboarding-service-user/). Confirm D16–18 company details, D19–20 product, D21–22 approved SVG assets, D26–F29 contacts, AIS only, and applicable XE, XP and production callback URLs. Check [asset and connectivity requirements](https://docs.blink.six-group.com/docs/onboarding/technical-onboarding/registration_connectivity). Submit the form and public full-chain certificate through the support portal. Keep the corresponding private key in the approved secret store.
3. Request simulator access. Validate directory, permission state and read-only scope, then run the [integration checklist](CLUB-BANKING.md). Obtain separate approvals for contracts, infrastructure changes and bank testing. Record sign-off outside the source tree.

## Proposed two-bank acceptance matrix

[SIX provider matrix](https://docs.blink.six-group.com/docs/services/account-and-payment-services/service-provider-offering/) lists corporate camt.053 for UBS and BKB. Confirm club contract eligibility. BKB's published statement window is ten days. Exercise recovery before that expires. SCE's initial lookback is three days.

| Gate | UBS | BKB | Passing evidence |
|---|---|---|---|
| Club representative and eligible account confirmed | Pending | Pending | Named owner, no account numbers |
| Consent, cancellation and reauthorisation | Pending | Pending | Correct club return, no payments scope |
| Closing balance and booking date | Pending | Pending | Compare to dated CHF statement, including zero or debit |
| Exact vs partial, missing and duplicate QR credits | Pending | Pending | Exact once, others unchanged and available for review |
| Isolation and overlap | Pending | Pending | No cross-club history, no double posting on replay |
| Missed day, delayed statement, retry | Pending | Pending | Gap detected, overlap verified, no false fresh balance |
| Revocation and disabled admin | Pending | Pending | No subsequent fetch or posting |
| Reconciled invoice and reminder | Pending | Pending | Paid status, history, reminder excluded, no live mail |

Run with synthetic data first. For initial bank evidence use an isolated test tenant with no real invoices. The current adapter can mark exact matches paid. Do not run it against live club invoices before explicit approval. Stop on any false match, scope error, duplicate posting or unexplained balance discrepancy. Record environment, revision, test case, result and redacted evidence per bank. No live sign-off yet.
