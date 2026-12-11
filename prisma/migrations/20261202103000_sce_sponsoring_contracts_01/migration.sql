-- CreateEnum
CREATE TYPE "SponsorContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'TERMINATED');

-- CreateTable
CREATE TABLE "SponsorContract" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sponsorOrganisationId" TEXT NOT NULL,
    "status" "SponsorContractStatus" NOT NULL DEFAULT 'DRAFT',
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "cancellationNoticeDays" INTEGER,
    "internalNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SponsorContract_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SponsorContract_tenantId_sponsorOrganisationId_idx" ON "SponsorContract"("tenantId", "sponsorOrganisationId");

-- CreateIndex
CREATE INDEX "SponsorContract_tenantId_status_idx" ON "SponsorContract"("tenantId", "status");

-- CreateIndex
CREATE INDEX "SponsorContract_sponsorOrganisationId_status_idx" ON "SponsorContract"("sponsorOrganisationId", "status");

-- AddForeignKey
ALTER TABLE "SponsorContract" ADD CONSTRAINT "SponsorContract_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SponsorContract" ADD CONSTRAINT "SponsorContract_sponsorOrganisationId_fkey" FOREIGN KEY ("sponsorOrganisationId") REFERENCES "SponsorOrganisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;