# FC Allschwil Fussballschule

## Pilot baseline

- CHF 80 per child for eight 90-minute sessions over July–September 2027.
- Saturday 10:00–11:30 is the initial cohort. Wednesday 14:30–15:30 is optional and requires a separate roster and capacity.
- Target 20–30 children, 3–4 trainers and roughly 7–8 children per trainer. Staff set capacity. CHF 500 annual trainer compensation is the budget basis.
- Proposed age band 7–9. Staff confirm eligibility, pitch, dates, roster and terms before publication.

## Intake and cohort visibility

POST to `/api/public/fc-allschwil/registrations` with `type: FUSSBALLSCHULE`, `cohortKey: summer-2027-saturday`, a UUID v4 `idempotencyKey`, child's first name, last name and YYYY-MM-DD birth date, guardian's first name, last name, email and phone, and privacy acknowledgement. Generate a new key per application and reuse it on transport retries. The child's name and birth date identify the applicant. The guardian is the operational contact. A successful response acknowledges intake.

Only the FC Allschwil tenant accepts this pilot cohort. Staff can filter the existing Anmeldungen inbox by Fussballschule and see and search for Sommer 2027 or Samstag. The drawer shows the cohort. A database uniqueness constraint scopes the key to the tenant and returns the same application ID on valid retries. The first request owns stored data.

## Deferred

Public website form, launch window and confirmation email belong to the website integration. Offers, seat holds, cohort roster, participant conversion, invoice delivery, payments and reminders are subsequent slices. Participation and ordinary club membership remain separate decisions. Tenant billing scope requires a product decision before implementation.

See [development log](FCA-FUSSBALLSCHULE-LOG.md).
