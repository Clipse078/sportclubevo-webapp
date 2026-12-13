# SportClubEvo and Tulip Digital Admin · banking pilot

Status: prepared locally, no access request sent, no approval or bank relationship assumed.

## Initial request for SIX review

Subject — SportClubEvo | bLink Service User test access

Hello SIX bLink team,

We are preparing a read-only banking integration for SportClubEvo, a Swiss sports club management platform. Please advise on Service User support portal registration, test access and the current connectivity template. We plan to use AIS and Consent as a Service to reconcile CHF QR invoices and display dated booked closing balances. We do not request payment initiation. Tulip Digital - Duijster operates SportClubEvo. Can a Swiss registered sole proprietorship participate directly or through a partner? Please check for existing portal access. Is Raiffeisen available for club accounts? Can our future separate Tulip Digital Admin product use AIS for our own UBS business account, and would it need separate registration or consent configuration?

Please confirm the supported AIS and consent versions, callback registration for multiple club domains, test certificate requirements, provider availability for association accounts, transaction detail prerequisites, fees and the admission timetable.

Thank you.

## Owner inputs before sending

Operator and bank choices confirmed. Verify website, business contacts and authority separately for each account. Existing portal access is unknown. Check the [SIX admission criteria](https://www.six-group.com/dam/download/sites/blink/annex1-admission-criteria-de.pdf#page=5) with SIX before applying. Never include private keys, account credentials, codes or unredacted statements. Review the SIX privacy notice before outreach.

## Registration sequence

1. [Contact SIX](https://www.six-group.com/en/products-services/banking-services/contacts/connectivity.html) for portal access. [SIX process](https://docs.blink.six-group.com/docs/onboarding/start-with-blink/) separates portal registration from contracting.
2. Complete the [Service User template](https://docs.blink.six-group.com/docs/onboarding/technical-onboarding/technical-onboarding-service-user/). Confirm D16–18 company details, D19–20 product, D21–22 approved SVG assets, D26–F29 contacts, AIS only, and applicable XE, XP and production callback URLs. Check [asset and connectivity requirements](https://docs.blink.six-group.com/docs/onboarding/technical-onboarding/registration_connectivity). Submit the form and public full-chain certificate through the support portal. Keep the corresponding private key in the approved secret store.
3. Request simulator access. Validate directory, permission state and read-only scope, then run the [integration checklist](CLUB-BANKING.md). Obtain separate approvals for contracts, infrastructure changes and bank testing. Record sign-off outside the source tree.

## Proposed two-bank acceptance matrix

[SIX provider matrix](https://docs.blink.six-group.com/docs/services/account-and-payment-services/service-provider-offering/) lists UBS corporate camt.053. Raiffeisen was not listed at review. Both bank choices are owner-provided, neither connection is authorised. See [shared receivables](CLUB-INVOICING.md#shared-receivables-roadmap).

- FC Allschwil / Raiffeisen. Start with synthetic detailed camt.053 and separate camt.054 QR credits where needed. Manual import requires confirmation and does not persist account balances. Consent, balance and sync gates remain deferred until connected. Assess [EBICS](https://www.raiffeisen.ch/rch/de/unternehmen/zahlungsverkehr/standards-und-schnittstellen/ebics.html) separately with the club. No EBICS implementation yet.
- Tulip Digital Admin / UBS. Test simulator first, then verify business account eligibility, QR detail, consent and read-only statement access. Keep this outside club tenancy.

| Gate | FC Allschwil / Raiffeisen | Tulip Digital / UBS | Passing evidence |
|---|---|---|---|
| Account representative and eligible account confirmed | Pending | Pending | Named owner, no account numbers |
| Consent, cancellation and reauthorisation | Pending | Pending | Correct product and issuer return, no payments scope |
| Closing balance and booking date | Pending | Pending | Compare to dated CHF statement, including zero or debit |
| Exact vs partial, missing and duplicate QR credits | Pending | Pending | Exact once, others unchanged and available for review |
| Isolation and overlap | Pending | Pending | No cross-issuer history, no double posting on replay |
| Missed day, delayed statement, retry | Pending | Pending | Gap detected, overlap verified, no false fresh balance |
| Revocation and disabled admin | Pending | Pending | No subsequent fetch or posting |
| Reconciled invoice and reminder | Pending | Pending | Paid status, history, reminder excluded, no live mail |

Run with synthetic data first. For initial bank evidence use an separate test environment per issuer with no real invoices. The current adapter can mark exact matches paid. Do not run it against live invoices before explicit approval. Stop on any false match, scope error, duplicate posting or unexplained balance discrepancy. Record environment, revision, test case, result and redacted evidence per bank. No live sign-off yet.
