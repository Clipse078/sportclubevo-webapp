-- New nullable canonical relation; only backfill records whose task and club agree.
ALTER TABLE "Notification" ADD COLUMN "taskNoticeTaskId" TEXT;
UPDATE "Notification" AS n
SET "taskNoticeTaskId" = t."id"
FROM "Task" AS t
WHERE n."taskNoticeTaskId" IS NULL
  AND n."entityType" = 'TASK'
  AND n."entityId" = t."id"
  AND n."tenantId" = t."tenantId";
CREATE INDEX "Notification_taskNoticeTaskId_idx" ON "Notification"("taskNoticeTaskId");
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_taskNoticeTaskId_fkey"
  FOREIGN KEY ("taskNoticeTaskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
