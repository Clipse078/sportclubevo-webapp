-- Additive effective-dated configuration. No classification, tariff or invoice backfill.
CREATE TABLE "MembershipTariffLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "tariffId" UUID NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MembershipTariffLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MembershipTariffLink_dates_check" CHECK ("endsOn" IS NULL OR "endsOn" >= "startsOn")
);
CREATE UNIQUE INDEX "MembershipTariffLink_pair_start_key"
  ON "MembershipTariffLink"("tenantId", "categoryId", "tariffId", "startsOn");
CREATE INDEX "MembershipTariffLink_tenantId_tariffId_idx" ON "MembershipTariffLink"("tenantId", "tariffId");
CREATE INDEX "MembershipTariffLink_tenantId_startsOn_endsOn_idx" ON "MembershipTariffLink"("tenantId", "startsOn", "endsOn");
ALTER TABLE "MembershipTariffLink" ADD CONSTRAINT "MembershipTariffLink_tenantId_categoryId_fkey"
  FOREIGN KEY ("tenantId", "categoryId") REFERENCES "MembershipCategory"("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "MembershipTariffLink" ADD CONSTRAINT "MembershipTariffLink_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "ClubInvoiceProfile"("tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT;
