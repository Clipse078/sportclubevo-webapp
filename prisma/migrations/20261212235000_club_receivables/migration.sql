CREATE TABLE "ClubInvoiceProfile" (
  "tenantId" TEXT PRIMARY KEY, "issuer" JSONB NOT NULL,
  "updatedBy" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "ClubInvoice" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "number" TEXT NOT NULL,
  "batch" TEXT NOT NULL, "target" TEXT NOT NULL, "snapshot" JSONB NOT NULL,
  "reference" TEXT NOT NULL, "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0),
  "issuedOn" TEXT NOT NULL, "dueOn" TEXT NOT NULL CHECK ("dueOn" >= "issuedOn"),
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN','PAID','VOID')),
  "sentAt" TIMESTAMP(3), "remindedOn" TEXT, "dispatch" TEXT, "pdf" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClubInvoice_tenantId_id_key" UNIQUE ("tenantId","id"), CONSTRAINT "ClubInvoice_tenantId_number_key" UNIQUE ("tenantId","number"), CONSTRAINT "ClubInvoice_tenantId_reference_key" UNIQUE ("tenantId","reference"),
  CONSTRAINT "ClubInvoice_tenantId_batch_target_key" UNIQUE ("tenantId","batch","target")
);
CREATE INDEX "ClubInvoice_tenantId_status_dueOn_idx" ON "ClubInvoice" ("tenantId","status","dueOn");
CREATE TABLE "ClubInvoiceEvent" (
  "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "invoiceId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL, "kind" TEXT NOT NULL, "detail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClubInvoiceEvent_tenantId_invoiceId_fkey" FOREIGN KEY ("tenantId","invoiceId") REFERENCES "ClubInvoice" ("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ClubInvoiceEvent_tenantId_invoiceId_createdAt_idx" ON "ClubInvoiceEvent" ("tenantId","invoiceId","createdAt");
