CREATE TABLE "StaffAvailability" (
  "tenantId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "state" TEXT NOT NULL CHECK ("state" IN ('available', 'away', 'limited')),
  "updatedBy" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("tenantId","personId","day"),
  FOREIGN KEY ("tenantId","personId") REFERENCES "Person"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
