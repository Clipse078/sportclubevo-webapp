-- SCE: explicit tenant-designated team for SFV Spieldetails on Resultate surfaces.
ALTER TABLE "TenantSfvConfig" ADD COLUMN "spieldetailsTeamId" TEXT;

ALTER TABLE "TenantSfvConfig" ADD CONSTRAINT "TenantSfvConfig_spieldetailsTeamId_fkey"
  FOREIGN KEY ("spieldetailsTeamId") REFERENCES "Team"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "TenantSfvConfig_spieldetailsTeamId_idx" ON "TenantSfvConfig"("spieldetailsTeamId");