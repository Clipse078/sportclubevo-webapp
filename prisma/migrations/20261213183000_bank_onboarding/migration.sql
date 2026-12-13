CREATE TABLE "ClubBankOnboarding" (
  "tenantId" TEXT NOT NULL,
  "bank" TEXT NOT NULL CHECK ("bank" = 'raiffeisen'),
  "state" TEXT NOT NULL CHECK ("state" IN ('REQUESTED','REVIEW','WAITING','CANCELLED')),
  "requestedBy" TEXT NOT NULL,
  "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("tenantId","bank"),
  CONSTRAINT "ClubBankOnboarding_tenant_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClubBankOnboarding_state_updatedAt_idx" ON "ClubBankOnboarding" ("state","updatedAt");
