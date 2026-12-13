CREATE TABLE "ClubFinanceParty" (
 "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "id" TEXT NOT NULL, "identity" TEXT NOT NULL, "source" TEXT,
 "name" TEXT NOT NULL, "email" TEXT NOT NULL, "address" JSONB NOT NULL,
 "customer" BOOLEAN NOT NULL, "supplier" BOOLEAN NOT NULL,
 "archived" BOOLEAN NOT NULL DEFAULT false, "version" INTEGER NOT NULL DEFAULT 1,
 "updatedBy" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
 PRIMARY KEY ("tenantId","id"), UNIQUE ("tenantId","identity"), UNIQUE ("tenantId","source"),
 CHECK ("customer" OR "supplier")
);
CREATE TABLE "ClubSupplierBill" (
 "tenantId" TEXT NOT NULL, "partyId" TEXT NOT NULL, "id" TEXT NOT NULL,
 "supplierName" TEXT NOT NULL, "number" TEXT NOT NULL, "normalized" TEXT NOT NULL, "title" TEXT NOT NULL,
 "issuedOn" TEXT NOT NULL, "dueOn" TEXT NOT NULL, "amountMinor" INTEGER NOT NULL,
 "currency" TEXT NOT NULL, "evidence" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "createdBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "approvedBy" TEXT, "approvedAt" TIMESTAMP(3), "closedBy" TEXT, "closedAt" TIMESTAMP(3), "paidOn" TEXT, "note" TEXT,
 PRIMARY KEY ("tenantId","id"), UNIQUE ("tenantId","partyId","normalized"),
 FOREIGN KEY ("tenantId","partyId") REFERENCES "ClubFinanceParty" ("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK ("amountMinor">0 AND "dueOn">="issuedOn"),
 CHECK ("status" IN ('PENDING','APPROVED','PAID','VOID')),
 CHECK ("approvedBy" IS NULL OR "approvedBy"<>"createdBy"),
 CHECK ("status" NOT IN ('APPROVED','PAID') OR ("approvedBy" IS NOT NULL AND "approvedAt" IS NOT NULL)),
 CHECK ("status"<>'PAID' OR ("paidOn" IS NOT NULL AND "paidOn">="issuedOn" AND "closedBy" IS NOT NULL))
);
CREATE INDEX "ClubSupplierBill_tenantId_status_dueOn_idx" ON "ClubSupplierBill"("tenantId","status","dueOn");
