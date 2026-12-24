CREATE TABLE "DevelopmentOrder" (
  "tenantId" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "ids" TEXT[] NOT NULL,
  PRIMARY KEY ("tenantId","scope")
);
ALTER TABLE "ClubStrategy" ADD COLUMN "lifecycle" TEXT CHECK ("lifecycle" IN ('Geplant','Aktiv','Pausiert','Abgeschlossen'));
