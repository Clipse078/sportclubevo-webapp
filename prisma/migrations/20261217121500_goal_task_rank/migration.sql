CREATE TABLE "GoalTaskRank" (
  "tenantId" TEXT NOT NULL,
  "targetId" TEXT NOT NULL REFERENCES "Target"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "taskId" TEXT NOT NULL REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "rank" INTEGER NOT NULL,
  PRIMARY KEY ("tenantId", "targetId", "taskId")
);
CREATE INDEX "GoalTaskRank_taskId_idx" ON "GoalTaskRank"("taskId");
CREATE INDEX "GoalTaskRank_targetId_idx" ON "GoalTaskRank"("targetId");
