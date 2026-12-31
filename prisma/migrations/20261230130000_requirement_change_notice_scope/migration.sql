-- Additive relation; historic notification delivery and read state are unchanged.
ALTER TABLE "Notification" ADD COLUMN "requirementNoticeRecipientId" TEXT;
CREATE INDEX "Notification_requirementNoticeRecipientId_idx" ON "Notification"("requirementNoticeRecipientId");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_requirementNoticeRecipientId_fkey" FOREIGN KEY ("requirementNoticeRecipientId") REFERENCES "RequirementRecipient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
