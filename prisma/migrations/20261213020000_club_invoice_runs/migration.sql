CREATE TABLE "ClubInvoiceRun" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "actorId" TEXT NOT NULL,
  "batch" TEXT NOT NULL, "activeKey" TEXT,
  "total" INTEGER NOT NULL, "processed" INTEGER NOT NULL DEFAULT 0,
  "issued" INTEGER NOT NULL DEFAULT 0, "version" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'queued', "problem" TEXT, "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("status" IN ('queued','paused','done','stopped')),
  CHECK ("issued" >= 0 AND "issued" <= "processed" AND "processed" <= "total")
);
CREATE UNIQUE INDEX "ClubInvoiceRun_tenantId_activeKey_key" ON "ClubInvoiceRun"("tenantId","activeKey");
CREATE INDEX "ClubInvoiceRun_status_updatedAt_idx" ON "ClubInvoiceRun"("status","updatedAt");
CREATE INDEX "ClubInvoiceRun_tenantId_createdAt_idx" ON "ClubInvoiceRun"("tenantId","createdAt");
