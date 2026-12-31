-- CR058: additive, reviewed season funding planning; no backfill or spending authority.
CREATE TABLE "FinanceSeasonFundingPlan" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "budgetVersionId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "contextRevision" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceSeasonFundingPlan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FinanceSeasonFundingPlan_budgetVersionId_key" ON "FinanceSeasonFundingPlan"("budgetVersionId");
CREATE UNIQUE INDEX "FinanceSeasonFundingPlan_tenantId_id_key" ON "FinanceSeasonFundingPlan"("tenantId","id");
ALTER TABLE "FinanceSeasonFundingPlan" ADD CONSTRAINT "FinanceSeasonFundingPlan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSeasonFundingPlan" ADD CONSTRAINT "FinanceSeasonFundingPlan_budgetVersionId_fkey" FOREIGN KEY ("budgetVersionId") REFERENCES "FinanceBudgetVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSeasonFundingPlan" ADD CONSTRAINT "FinanceSeasonFundingPlan_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "FinanceSeasonFundingSlice" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "teamSeasonId" TEXT NOT NULL,
  "budgetLineId" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0),
  "fundingFrom" DATE NOT NULL,
  "fundingThrough" DATE NOT NULL,
  CONSTRAINT "FinanceSeasonFundingSlice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceSeasonFundingSlice_period_check" CHECK ("fundingFrom" <= "fundingThrough")
);
CREATE UNIQUE INDEX "FinanceSeasonFundingSlice_planId_teamSeasonId_budgetLineId_key" ON "FinanceSeasonFundingSlice"("planId","teamSeasonId","budgetLineId");
CREATE INDEX "FinanceSeasonFundingSlice_tenantId_teamSeasonId_idx" ON "FinanceSeasonFundingSlice"("tenantId","teamSeasonId");
CREATE INDEX "FinanceSeasonFundingSlice_budgetLineId_idx" ON "FinanceSeasonFundingSlice"("budgetLineId");
ALTER TABLE "FinanceSeasonFundingSlice" ADD CONSTRAINT "FinanceSeasonFundingSlice_tenantId_planId_fkey" FOREIGN KEY ("tenantId","planId") REFERENCES "FinanceSeasonFundingPlan"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceSeasonFundingSlice" ADD CONSTRAINT "FinanceSeasonFundingSlice_teamSeasonId_fkey" FOREIGN KEY ("teamSeasonId") REFERENCES "TeamSeason"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceSeasonFundingSlice" ADD CONSTRAINT "FinanceSeasonFundingSlice_budgetLineId_fkey" FOREIGN KEY ("budgetLineId") REFERENCES "FinanceBudgetLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
