ALTER TABLE "FinanceBudgetVersion" ADD COLUMN "allocations" JSONB, ADD COLUMN "allocationRevision" INTEGER NOT NULL DEFAULT 0;
