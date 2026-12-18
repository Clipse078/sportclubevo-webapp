# Live consent runtime

The production adapter is separate from synthetic acceptance. Nothing is enabled by default. No secrets or environment settings have been installed by this change; no real email is sent during tests.

Required server configuration: SCE_CONSENT_LIVE_ENABLED=true, SCE_CONSENT_LIVE_DELIVERY_ENABLED=true, VERCEL_ENV=production; SCE_CONSENT_LIVE_TENANTS maps each exact tenant ID to origin, policyVersionId, policyWordingHash, templateVersionId, templateWordingHash and approvalReference. Origin must be canonical HTTPS. Version/hash pairs must resolve to approved records; template must be CLUB_MEDIA. Uses the application Prisma client, never the synthetic acceptance database.

Secrets: SCE_CONSENT_LIVE_CODE_SECRET is canonical base64 of 32 random bytes; SCE_CONSENT_LIVE_SIGNING_KEY_ID, SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY (Ed25519) and SCE_CONSENT_LIVE_VERIFICATION_KEYS (JSON public-only PEM map with active matching key). Keep old public keys when rotating; durable public registry/revocation tooling remains open.

Verification codes use the existing sendMail service (Resend). No direct provider bypass, logs or plaintext test inbox. Recipient is resolved from the server-owned invitation; no browser recipient field exists. Existing mail configuration and external-side-effect policy still apply. Provider delivery idempotency key is hashed.

Each request must match the configured tenant origin and exact template version/hash. Per-tenant/token shared throttles apply before invitation lookup; token is supplied only in the POST body. All live declarations are conservatively REVIEW_REQUIRED until an authorized staff decision; mailbox ownership never automatically proves authority. Staff review UI and approved tenant setup remain mandatory before enablement. This is a delivery/runtime foundation, not a completed production rollout.

Pending: staff review interface and authorized tenant setup, separate privacy acknowledgment, retained public verification-key publication/revocation, operational retention/purge, end-to-end live adapter tests with mocked email and isolated production-like data, measured quality/performance, migration/readiness review. Existing real users, templates, email distribution and production settings remain untouched.

Validation: 15 local native checks passed across live policy isolation/key validation, public journey boundaries and synthetic runtime regression. This does not establish end-to-end production email or database behavior. Active collection pins the configured approved template. Retired invitations may access withdrawal using their own hash-verified wording; existing public services enforce withdrawal-only status. This additional path still requires isolated integration verification.
