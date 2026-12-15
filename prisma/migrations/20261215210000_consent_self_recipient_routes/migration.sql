CREATE TABLE "ConsentSelfRecipientRoute" (
 "tenantId" TEXT NOT NULL,
 "subjectPersonId" TEXT NOT NULL,
 "reviewedByPersonId" TEXT NOT NULL,
 "templateVersionId" TEXT NOT NULL,
 "wordingHash" VARCHAR(64) NOT NULL,
 "policyVersionId" TEXT NOT NULL,
 "policyWordingHash" VARCHAR(64) NOT NULL,
 "contactFingerprint" VARCHAR(64) NOT NULL,
 "reason" VARCHAR(2000) NOT NULL,
 "reviewedAt" TIMESTAMP(3) NOT NULL,
 "validUntil" TIMESTAMP(3) NOT NULL,
 "revokedAt" TIMESTAMP(3),
 CONSTRAINT "ConsentSelfRoute_pkey" PRIMARY KEY ("tenantId","subjectPersonId"),
 CONSTRAINT "ConsentSelfRoute_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentSelfRoute_subject_fkey" FOREIGN KEY ("tenantId","subjectPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentSelfRoute_reviewer_fkey" FOREIGN KEY ("tenantId","reviewedByPersonId") REFERENCES "Person"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentSelfRoute_template_fkey" FOREIGN KEY ("tenantId","templateVersionId","wordingHash") REFERENCES "PersonConsentTemplateVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentSelfRoute_policy_fkey" FOREIGN KEY ("tenantId","policyVersionId","policyWordingHash") REFERENCES "PersonConsentAuthorityPolicyVersion"("tenantId","id","wordingHash") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentSelfRoute_validity" CHECK ("validUntil">"reviewedAt" AND "validUntil"<="reviewedAt"+INTERVAL '7 days'),
 CONSTRAINT "ConsentSelfRoute_hashes" CHECK ("contactFingerprint" ~ '^[a-f0-9]{64}$' AND "wordingHash" ~ '^[a-f0-9]{64}$' AND "policyWordingHash" ~ '^[a-f0-9]{64}$'),
 CONSTRAINT "ConsentSelfRoute_reason" CHECK (length(btrim("reason"))>0)
);
CREATE INDEX "ConsentSelfRoute_expiry_idx" ON "ConsentSelfRecipientRoute"("tenantId","validUntil");
