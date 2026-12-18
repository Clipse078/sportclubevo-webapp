ALTER TABLE "ConsentInvitationDelivery" ADD COLUMN "reminderOfInvitationId" TEXT, ADD COLUMN "sentAt" TIMESTAMP(3);
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentReminder_original_fkey" FOREIGN KEY ("tenantId","reminderOfInvitationId") REFERENCES "PersonConsentInvitationLink"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConsentInvitationDelivery" ADD CONSTRAINT "ConsentReminder_distinct_invitation" CHECK ("reminderOfInvitationId" IS NULL OR ("reminderOfInvitationId"<>"invitationId" AND "campaignKey" IS NOT NULL));
CREATE UNIQUE INDEX "ConsentReminder_round_recipient_key" ON "ConsentInvitationDelivery"("tenantId","reminderOfInvitationId","campaignKey");
CREATE INDEX "ConsentReminder_history_idx" ON "ConsentInvitationDelivery"("tenantId","reminderOfInvitationId","createdAt");
