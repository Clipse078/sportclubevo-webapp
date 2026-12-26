CREATE TABLE "RosterPlanDraft" (
    "tenantId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "fromSeasonId" TEXT NOT NULL,
    "toSeasonId" TEXT NOT NULL,
    "proposals" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RosterPlanDraft_pkey" PRIMARY KEY ("tenantId", "ownerId", "fromSeasonId", "toSeasonId"),
    CONSTRAINT "RosterPlanDraft_distinct_seasons" CHECK ("fromSeasonId" <> "toSeasonId"),
    CONSTRAINT "RosterPlanDraft_positive_revision" CHECK ("revision" > 0),
    CONSTRAINT "RosterPlanDraft_proposals_array" CHECK (jsonb_typeof("proposals") = 'array'),
    CONSTRAINT "RosterPlanDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RosterPlanDraft_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RosterPlanDraft_fromSeasonId_fkey" FOREIGN KEY ("fromSeasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RosterPlanDraft_toSeasonId_fkey" FOREIGN KEY ("toSeasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RosterPlanDraft_ownerId_idx" ON "RosterPlanDraft"("ownerId");
CREATE INDEX "RosterPlanDraft_fromSeasonId_idx" ON "RosterPlanDraft"("fromSeasonId");
CREATE INDEX "RosterPlanDraft_toSeasonId_idx" ON "RosterPlanDraft"("toSeasonId");
