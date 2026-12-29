-- Additive only. Existing notifications and preferences are not altered.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'STRATEGY_ASSIGNED';
ALTER TYPE "NotificationEntityType" ADD VALUE IF NOT EXISTS 'TARGET';
ALTER TYPE "NotificationEntityType" ADD VALUE IF NOT EXISTS 'STRATEGY';

ALTER TABLE "Notification" ADD COLUMN "assignmentTargetId" TEXT,
ADD COLUMN "assignmentStrategyId" TEXT;
CREATE INDEX "Notification_assignmentTargetId_idx" ON "Notification"("assignmentTargetId");
CREATE INDEX "Notification_assignmentStrategyId_idx" ON "Notification"("assignmentStrategyId");
CREATE INDEX "Notification_tenantId_recipientUserId_type_readAt_idx" ON "Notification"("tenantId", "recipientUserId", "type", "readAt");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_assignmentTargetId_fkey"
FOREIGN KEY ("assignmentTargetId") REFERENCES "Target"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_assignmentStrategyId_fkey"
FOREIGN KEY ("assignmentStrategyId") REFERENCES "ClubStrategy"("id") ON DELETE SET NULL ON UPDATE CASCADE;
