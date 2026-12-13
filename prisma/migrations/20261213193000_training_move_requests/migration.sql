CREATE TABLE "TrainingMoveRequest" (
 "id" TEXT PRIMARY KEY,
 "tenantId" TEXT NOT NULL,
 "sessionId" TEXT NOT NULL,
 "requesterId" TEXT NOT NULL,
 "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "originalStart" TIMESTAMP(3) NOT NULL,
 "originalEnd" TIMESTAMP(3) NOT NULL,
 "sessionVersion" TIMESTAMP(3) NOT NULL,
 "targetStart" TIMESTAMP(3) NOT NULL,
 "targetEnd" TIMESTAMP(3) NOT NULL,
 "timezone" TEXT NOT NULL,
 "summary" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
 "decidedBy" TEXT,
 "decidedAt" TIMESTAMP(3),
 CHECK ("targetEnd" > "targetStart"),
 CHECK ("status" <> 'APPROVED' OR ("decidedBy" IS NOT NULL AND "decidedBy" <> "requesterId"))
);
CREATE INDEX "TrainingMoveRequest_tenantId_status_requestedAt_idx" ON "TrainingMoveRequest" ("tenantId","status","requestedAt");
CREATE INDEX "TrainingMoveRequest_tenantId_sessionId_idx" ON "TrainingMoveRequest" ("tenantId","sessionId");
CREATE UNIQUE INDEX "training_one_pending_move" ON "TrainingMoveRequest" ("tenantId","sessionId") WHERE "status"='PENDING';
