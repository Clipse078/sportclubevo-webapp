CREATE TYPE "TeamStaffRole" AS ENUM ('TRAINER', 'ASSISTANT', 'PHYSIO', 'CARE', 'EQUIPMENT');

CREATE TABLE "TeamStaffAssignment" (
  "id" TEXT PRIMARY KEY,
  "teamSeasonId" TEXT NOT NULL REFERENCES "TeamSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "personId" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "role" "TeamStaffRole" NOT NULL,
  "readDocuments" BOOLEAN NOT NULL DEFAULT false,
  "recordAttendance" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "TeamStaffAssignment_teamSeasonId_personId_role_key"
  ON "TeamStaffAssignment" ("teamSeasonId", "personId", "role");
CREATE INDEX "TeamStaffAssignment_personId_teamSeasonId_idx"
  ON "TeamStaffAssignment" ("personId", "teamSeasonId");
