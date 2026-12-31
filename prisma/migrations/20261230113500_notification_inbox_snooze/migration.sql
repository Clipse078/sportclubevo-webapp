-- Additive inbox preference only; existing notifications retain active visibility.
ALTER TABLE "Notification" ADD COLUMN "snoozedUntil" TIMESTAMP(3);
CREATE INDEX "Notification_tenantId_recipientUserId_snoozedUntil_idx" ON "Notification"("tenantId", "recipientUserId", "snoozedUntil");
