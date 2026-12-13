# Club banking and invoice reconciliation

## Product decision

Clubs need one place to answer three questions. How much was booked on each bank account, which invoices are still open, and which payments require a human decision? Keep the register, reminders, payment history, file upload and connected accounts together under Finance → Rechnungen → Bankabgleich. Keep the invoice issuer IBAN separate from a consent to read statements. A chart of accounting profit cannot establish a bank balance.

## Research and implications

| Evidence | SCE decision |
|---|---|
| [bexio banking](https://www.bexio.com/de-CH/banking) and [bank catalogue](https://www.bexio.com/de-CH/alle-banken) offer multiple institutions, including UBS, AKB and PostFinance. | Show only providers configured for SCE. A bank appearing in bexio does not establish SCE coverage. |
| [UBS onboarding via bLink](https://help.bexio.com/s/article/000002010?language=en_US) requires appropriate reporting settings on the selected accounts. [Raiffeisen instructions](https://help.bexio.com/s/article/000002210?language=en_US) illustrate contract and channel differences. | Allow multiple connections and account statements per club. Confirm the specific club contract, detailed QR entries and availability for every pilot. |
| [bexio reconciliation](https://help.bexio.com/s/article/000002125?language=en_US) distinguishes QR automation, suggested matches, manual searches and statement upload. | Connected statement imports auto-post only exact full payments. File uploads retain their review step. No matching by similar name or amount alone. Keep partial payments and unusual references for review. |
| [SIX AIS](https://docs.blink.six-group.com/docs/services/account-and-payment-services/account-information-services/) offers statement and account services. Posting depends on bank processing. | Start with read-only daily camt.053 files. Label CHF closing balances by statement date. Do not add up mixed currencies or claim a real-time available balance. |
| [Consent as a Service](https://docs.blink.six-group.com/api-reference/authentication/consent-management/consent-management-2-with-caas/) keeps bank tokens with SIX. [Token management](https://docs.blink.six-group.com/api-reference/authentication/token-management/) describes expiry and refresh. | Request AIS only. Redirect to the selected bank, verify the permission on the server, stop on missing or expired consent. Never ask the club for bank passwords. No outbound payments. |

## Implementation and boundaries

- The owner must have finance view and admin permissions. A second admin may stop a connection. One link per tenant, admin and provider. Consent must include only club accounts. All authorised account statements under that permission can be read. Separate clubs must have separate grants.
- Initial connection creates a pending permission. After the bank redirects back, the administrator selects **Freigabe prüfen und Abruf starten**. A callback query alone never establishes consent. An active permission is checked before every download. Scheduled reads also check tenant and user status and effective permissions.
- The cron route selects up to three due links every 15 minutes. A link becomes eligible six hours after an attempt. Bank posting times, retries and queue length determine freshness. The first read starts three days before connection. Subsequent reads overlap the last successful sync by three days. Older history needs a reviewed import. Page limits and timeouts fail closed. Monitor long backlogs during pilot.
- Use only approved [SIX statement endpoints](https://docs.blink.six-group.com/api-reference/ais/v5/with-caas/retrieve-iso-20022-account-statement-ids/). Statements must pass the existing club parser. Exact tenant, issuer account, structured reference, CHF amount, booking day and eligible invoice state are required. Store masked account suffix, account digest, statement digest, CHF booked closing balance where unambiguous, review metadata and invoice events. Raw XML is not retained. Statement import and payment events share one database transaction, with a lock against disconnects. Invoice history survives disconnection.
- The review list is a recent exception summary, not an allocation ledger. Reversals, overpayments, underpayments, missing details and different QR settlement IBANs require investigation. Direct split allocation, automatic reversal, payment initiation and general-ledger posting remain deferred.
- Stopping blocks local reads first. If revocation fails, revoke at the bank and retry. Successful disconnection removes cached statement summaries. Last-known balances must always be read with the displayed date.

## Activation and pilot

Disabled by default. No shared migration, real consent, bank request or deployment is part of local verification. [SIX onboarding and technical validation](https://docs.blink.six-group.com/docs/onboarding/technical-onboarding/technical-onboarding-service-user/) are external dependencies. Confirm the enrolled API versions, permission status response fields, username validation, callback, provider IDs, bank-specific origins, certificate chain and request headers with SIX before enabling. Recheck [SIX header conventions](https://docs.blink.six-group.com/api-reference/authentication/custom-headers/).

1. Apply the club invoice migrations and 20261213153000_club_bank_links in an isolated environment after approval. Regenerate Prisma. Use only the SIX QA environment for initial validation.
2. Provision server-only SCE_BLINK_CERT and SCE_BLINK_KEY as base64 PEM through the deployment secret store. Set SCE_BLINK_CONSENT and SCE_BLINK_AIS to approved HTTPS base URLs without trailing slash. SCE_BLINK_CALLBACK must be an approved return URL to the signed-in invoice workspace. Validate return routing across tenant domains. SCE_BLINK_PROVIDERS is a JSON array of provider id, display name and exact HTTPS authorisation origin (fields id, name, origin). Use the current provider directory and validated institutions only. No provider IDs are preconfigured.
3. Enable SCE_BLINK_ENABLED only with the exact value true in the intended environment. The scheduler also requires CRON_SECRET. Acceptance side-effect controls apply to club-banking and cron. The production SIX host is blocked outside Vercel production.
4. Pilot with two different consented banks, multiple accounts and another tenant. Test cancellation, denial, lost permissions, account selection, same-day overlapping statements, negative balances, corrections, duplicate statement variants, timeouts, pagination, revocation and reconnect. Validate posting references against actual bank formats. Confirm invoice status, reminder exclusions and payment history agree. Obtain bank and club acceptance before any live rollout.
5. Monitor QA performance and payload sizes. The current implementation is a candidate integration and has not passed external technical validation. Never add credentials or real statements to this repository.

See [the pilot brief and acceptance matrix](BLINK-PILOT.md) for the initial access request and proposed UBS/BKB checks.

## Tenant setup · 13 December 2026

The invoice issuer account only supplies payment instructions. Automatic statement access requires separate account-information consent. A finance administrator reviews the named bank, email disclosure, matching behaviour and read-only scope before leaving SCE. Only approve the intended club account with the bank. Never ask for credentials or codes in SCE. After return verify permission and first sync. If revocation fails, retry and verify at the bank.

When direct access is unavailable, use [Raiffeisen's download instructions](https://www.raiffeisen.ch/rch/de/hilfe-und-kontakt/e-banking/camt-dateien-herunterladen.html) for XML with details. Preview and check exceptions before confirming matches. Import neither connects the bank nor initiates payments. [EBICS](https://www.raiffeisen.ch/rch/de/unternehmen/zahlungsverkehr/standards-und-schnittstellen/ebics.html) needs a bank agreement and separate integration. Do not advertise automatic Raiffeisen connectivity without confirmation. Test consent, cancellation, duplicate credits and revocation with synthetic data before enabling a live provider.
