ALTER TABLE "ConsentInvitationDelivery"
 ADD COLUMN "preparationFingerprint" VARCHAR(64),
 ADD COLUMN "preparationSize" INTEGER;
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentDelivery_preparation_complete" CHECK (
 ("preparationFingerprint" IS NULL AND "preparationSize" IS NULL)
 OR ("campaignKey" IS NOT NULL AND "preparationFingerprint" IS NOT NULL AND "preparationFingerprint" ~ '^[a-f0-9]{64}$' AND "preparationSize" IS NOT NULL AND "preparationSize" BETWEEN 1 AND 25)
);
-- Historical rows are deliberately not backfilled: their complete original intent is unknown.
