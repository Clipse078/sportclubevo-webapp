ALTER TABLE "ConsentInvitationDelivery" ADD COLUMN "providerCheckState" VARCHAR(16), ADD COLUMN "providerCheckReason" VARCHAR(64), ADD COLUMN "providerCheckedAt" TIMESTAMP(3);
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentDelivery_provider_check_complete" CHECK (
 ("providerCheckState" IS NULL AND "providerCheckReason" IS NULL AND "providerCheckedAt" IS NULL)
 OR ("providerCheckState" IS NOT NULL AND "providerCheckState" IN ('ALLOWED','BLOCKED','UNKNOWN') AND "providerCheckReason" IS NOT NULL AND "providerCheckedAt" IS NOT NULL)
);
