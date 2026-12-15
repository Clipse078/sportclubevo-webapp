ALTER TABLE "TrainingMoveRequest"
  DROP CONSTRAINT "TrainingMoveRequest_status_check",
  ADD CONSTRAINT "TrainingMoveRequest_status_check" CHECK (
    "status" IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')
    OR ("status" = 'DIRECT' AND "decidedBy" IS NULL AND "decidedAt" IS NOT NULL)
  );
