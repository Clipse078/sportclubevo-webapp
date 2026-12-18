# Reviewed live two-file execution

The live adapter is disabled by default. No settings are installed by this change. Existing synthetic Preview acceptance remains separately bound by clubcornerAcceptancePolicy.

## Explicit configuration

Require VERCEL_ENV=production, NODE_ENV=production and an authoritative runtime classified as Stage or Prod by getRuntimeEnvironment. Acceptance, Preview, Local, Test and unknown runtimes are rejected. Stage on Vercel Preview therefore remains unavailable through this adapter.

Set SCE_CLUBCORNER_LIVE_ENABLED=true only for the verified destination. SCE_CLUBCORNER_LIVE_TARGET is a JSON object with exactly these seven nonempty string fields:

| Field | Binding |
|---|---|
| tenantId | Exact currently authorized tenant |
| clubNumber | Explicit Clubcorner namespace, 1–12 digits; never derive from SFV API ID |
| databaseHost | Exact DATABASE_URL hostname |
| databaseName | Exact decoded PostgreSQL database name |
| membersSha256 | Lowercase SHA-256 of approved original directory bytes |
| playersSha256 | Lowercase SHA-256 of approved original player-export bytes |
| approvalReference | Review/change reference for those original files and destination |

Known isolated acceptance database names and synthetic consent-test tenants are rejected. Configuration is an operational gate, not evidence that record-level choices, memberships, consent authority or release acceptance are complete.

## Execution sequence

Fresh tenant import and organization permissions precede file reads. Both files must be nonempty Uint8Array values, together at most 750000 bytes. Verify their separate SHA-256 fingerprints before inspection or persistence, on both review and confirmation. Changed/swapped exports require renewed source approval. The existing fresh canonical snapshot, explicit review choices, graph digest, transactional validation and idempotency remain mandatory. Unresolved rows still block the import; this change does not silently omit or resolve exceptions.

Changing guardian/team/role choices does not alter approved source bytes, but does alter the reviewed graph digest and requires a new confirmation. Live invitation and provider settings remain separate and disabled. This adapter neither sends mail nor grants public-consent authority.

## Validation

18 focused native policy/execution checks pass, including default denial, wrong tenant/database/runtime, malformed binding, changed/swapped/empty/oversized bytes, repeat verification on confirmation and retained isolated Preview behavior. Ten upload/confirmation action checks pass. No shared migration or real import was run. CI and deployed acceptance for this new revision remain pending. Performance rating remains Unverified; bounded local hashing is not a measured performance certification.
