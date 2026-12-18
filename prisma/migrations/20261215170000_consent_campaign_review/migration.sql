ALTER TABLE "ConsentInvitationDelivery"
 ADD COLUMN "campaignKey" VARCHAR(180),
 ADD COLUMN "reviewFingerprint" VARCHAR(64),
 ADD COLUMN "reviewedAt" TIMESTAMP(3),
 ADD COLUMN "reviewedByPersonId" TEXT,
 ADD COLUMN "lastAttemptByPersonId" TEXT;
CREATE INDEX "ConsentInvitationDelivery_tenantId_campaignKey_createdAt_idx" ON "ConsentInvitationDelivery"("tenantId","campaignKey","createdAt");
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentDelivery_review_complete" CHECK (
 ("reviewFingerprint" IS NULL AND "reviewedAt" IS NULL AND "reviewedByPersonId" IS NULL)
 OR ("reviewFingerprint" IS NOT NULL AND "reviewFingerprint" ~ '^[a-f0-9]{64}$' AND "reviewedAt" IS NOT NULL AND "reviewedByPersonId" IS NOT NULL)
);
