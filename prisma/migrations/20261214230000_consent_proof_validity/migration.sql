-- Legacy evidence stays internal-only; no expiry or reviewer is inferred.
ALTER TABLE "PersonConsentAuthorityEvidence" ADD COLUMN "verifiedByPersonId" TEXT, ADD COLUMN "validUntil" TIMESTAMP(3);
ALTER TABLE "PersonConsentAuthorityEvidence" ADD CONSTRAINT "ConsentAuthority_reviewer_fkey"
 FOREIGN KEY ("tenantId","verifiedByPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PersonConsentAuthorityEvidence" ADD CONSTRAINT "ConsentAuthority_validity_check" CHECK (
 ("verifiedByPersonId" IS NULL AND "validUntil" IS NULL) OR
 ("verifiedByPersonId" IS NOT NULL AND "validUntil" IS NOT NULL AND "validUntil" > "verifiedAt" AND "validUntil" <= "verifiedAt" + INTERVAL '15 minutes')
);
