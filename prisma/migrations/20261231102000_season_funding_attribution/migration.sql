-- CR058/059: explicit, tenant-bound attribution of existing obligations and already posted actuals. No financial posting or backfill.
CREATE UNIQUE INDEX "SeasonFundingSlice_tenantId_id_key" ON "FinanceSeasonFundingSlice"("tenantId","id");
CREATE UNIQUE INDEX "FinanceCommitment_tenantId_id_key" ON "FinanceCommitment"("tenantId","id");
CREATE UNIQUE INDEX "FinanceActualEntry_tenantId_id_key" ON "FinanceActualEntry"("tenantId","id");

CREATE TABLE "FinanceSeasonCommitmentAllocation" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "fundingSliceId" TEXT NOT NULL,
  "commitmentId" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceSeasonCommitmentAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SeasonCommitAlloc_slice_fkey" FOREIGN KEY ("tenantId","fundingSliceId") REFERENCES "FinanceSeasonFundingSlice"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SeasonCommitAlloc_commit_fkey" FOREIGN KEY ("tenantId","commitmentId") REFERENCES "FinanceCommitment"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeasonCommitAlloc_tenantId_id_key" ON "FinanceSeasonCommitmentAllocation"("tenantId","id");
CREATE UNIQUE INDEX "SeasonCommitAlloc_commit_slice_key" ON "FinanceSeasonCommitmentAllocation"("tenantId","commitmentId","fundingSliceId");
CREATE INDEX "SeasonCommitAlloc_slice_idx" ON "FinanceSeasonCommitmentAllocation"("tenantId","fundingSliceId");

CREATE TABLE "FinanceSeasonActualAllocation" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "commitmentAllocationId" TEXT NOT NULL,
  "actualEntryId" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL CHECK ("amountMinor" > 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceSeasonActualAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SeasonActualAlloc_commit_fkey" FOREIGN KEY ("tenantId","commitmentAllocationId") REFERENCES "FinanceSeasonCommitmentAllocation"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SeasonActualAlloc_actual_fkey" FOREIGN KEY ("tenantId","actualEntryId") REFERENCES "FinanceActualEntry"("tenantId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeasonActualAlloc_actual_commit_key" ON "FinanceSeasonActualAllocation"("tenantId","actualEntryId","commitmentAllocationId");
CREATE INDEX "SeasonActualAlloc_commit_idx" ON "FinanceSeasonActualAllocation"("tenantId","commitmentAllocationId");
