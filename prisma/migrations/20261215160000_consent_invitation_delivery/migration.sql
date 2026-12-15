CREATE TABLE "ConsentInvitationDelivery" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "tenantId" TEXT NOT NULL,
 "invitationId" TEXT NOT NULL,
 "dedupeKey" VARCHAR(64) NOT NULL,
 "createdByPersonId" TEXT NOT NULL,
 "state" VARCHAR(16) NOT NULL DEFAULT 'PREPARED',
 "envelopeJson" JSONB,
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "leaseToken" TEXT,
 "leaseUntil" TIMESTAMP(3),
 "firstAttemptAt" TIMESTAMP(3),
 "providerMessageId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ConsentInvitationDelivery_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitationDelivery_tenantId_invitationId_fkey" FOREIGN KEY ("tenantId","invitationId") REFERENCES "PersonConsentInvitationLink"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "ConsentInvitationDelivery_state_check" CHECK ("state" IN ('PREPARED','SENDING','UNCERTAIN','SENT','HELD','EXPIRED','CANCELLED')),
 CONSTRAINT "ConsentInvitationDelivery_attempts_check" CHECK ("attempts" BETWEEN 0 AND 3)
);
CREATE UNIQUE INDEX "ConsentInvitationDelivery_tenantId_dedupeKey_key" ON "ConsentInvitationDelivery"("tenantId","dedupeKey");
CREATE UNIQUE INDEX "ConsentInvitationDelivery_tenantId_invitationId_key" ON "ConsentInvitationDelivery"("tenantId","invitationId");
CREATE INDEX "ConsentInvitationDelivery_tenantId_state_createdAt_idx" ON "ConsentInvitationDelivery"("tenantId","state","createdAt");
