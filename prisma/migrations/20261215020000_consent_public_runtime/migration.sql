CREATE TABLE "PersonConsentRateBucket" (
 "tenantId" TEXT NOT NULL,"keyHash" VARCHAR(64) NOT NULL,"windowStart" TIMESTAMP(3) NOT NULL,"count" INTEGER NOT NULL,"expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "PersonConsentRateBucket_pkey" PRIMARY KEY ("tenantId","keyHash","windowStart"),
 CONSTRAINT "ConsentRate_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ConsentRate_values_check" CHECK ("keyHash" ~ '^[a-f0-9]{64}$' AND "count" BETWEEN 1 AND 10000 AND "expiresAt">"windowStart")
);
CREATE INDEX "ConsentRate_expiry_idx" ON "PersonConsentRateBucket"("expiresAt");
CREATE TABLE "PersonConsentSyntheticDelivery" (
 "id" TEXT PRIMARY KEY,"tenantId" TEXT NOT NULL,"ciphertextJson" JSONB NOT NULL,"expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ConsentSynthetic_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ConsentSynthetic_only_check" CHECK ("tenantId" ~ '^sce-consent-test-' AND jsonb_typeof("ciphertextJson")='object')
);
CREATE INDEX "ConsentSynthetic_expiry_idx" ON "PersonConsentSyntheticDelivery"("tenantId","expiresAt");
