-- Immutable evidence of externally placed supplier order against an existing
-- approved finance obligation. No stock, finance or external order write.
CREATE TABLE "MaterialSupplierOrder" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "commitmentId" TEXT NOT NULL,
  "obligationKey" TEXT NOT NULL,
  "supplierId" TEXT NOT NULL,
  "externalOrderReference" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0),
  "body" JSONB NOT NULL CHECK (jsonb_typeof("body")='object' AND "body"->>'schema'='1'),
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MaterialSupplierOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MaterialSupplierOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MaterialSupplierOrder_tenantId_commitmentId_key" ON "MaterialSupplierOrder" ("tenantId","commitmentId");
CREATE UNIQUE INDEX "MaterialSupplierOrder_tenantId_obligationKey_key" ON "MaterialSupplierOrder" ("tenantId","obligationKey");
CREATE UNIQUE INDEX "MaterialSupplierOrder_supplier_reference_key" ON "MaterialSupplierOrder" ("tenantId","supplierId","externalOrderReference");

-- Immutable physical receipt events; canonical cart+stock claims cannot be reused across orders.
CREATE UNIQUE INDEX "MaterialSupplierOrder_tenantId_id_key" ON "MaterialSupplierOrder" ("tenantId","id");
CREATE TABLE "MaterialSupplierOrderEvent" (
  "tenantId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "kind" TEXT NOT NULL CHECK ("kind"='receipt'),
  "reference" TEXT NOT NULL CHECK (length("reference") BETWEEN 1 AND 160),
  "body" JSONB NOT NULL CHECK (jsonb_typeof("body")='object' AND "body"->>'kind'="kind"),
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MaterialSupplierOrderEvent_pkey" PRIMARY KEY ("tenantId","orderId","revision"),
  CONSTRAINT "MaterialSupplierOrderEvent_order_fkey" FOREIGN KEY ("tenantId","orderId") REFERENCES "MaterialSupplierOrder"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MaterialSupplierOrderEvent_reference_key" ON "MaterialSupplierOrderEvent" ("tenantId","orderId","kind","reference");
CREATE TABLE "MaterialSupplierReceiptClaim" (
  "tenantId" TEXT NOT NULL,
  "cartId" TEXT NOT NULL,
  "article" TEXT NOT NULL,
  "stockRevision" INTEGER NOT NULL CHECK ("stockRevision" > 0),
  "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
  "orderId" TEXT NOT NULL,
  "eventRevision" INTEGER NOT NULL CHECK ("eventRevision" > 0),
  CONSTRAINT "MaterialSupplierReceiptClaim_pkey" PRIMARY KEY ("tenantId","cartId","article","stockRevision"),
  CONSTRAINT "MaterialSupplierReceiptClaim_event_fkey" FOREIGN KEY ("tenantId","orderId","eventRevision") REFERENCES "MaterialSupplierOrderEvent"("tenantId","orderId","revision") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MaterialSupplierReceiptClaim_tenantId_orderId_eventRevision_idx" ON "MaterialSupplierReceiptClaim" ("tenantId","orderId","eventRevision");
