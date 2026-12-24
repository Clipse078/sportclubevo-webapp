CREATE TABLE "TenantModuleSender" (
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "moduleKey" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "emailAddress" TEXT NOT NULL,
  "challenge" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "revision" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TenantModuleSender_pkey" PRIMARY KEY ("tenantId","moduleKey")
);
