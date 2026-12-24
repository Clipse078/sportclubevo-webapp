-- Additive: existing billing addresses and engagement dates remain unchanged.
ALTER TABLE "SponsorOrganisation" ADD COLUMN "invoiceAddressSameAsCompany" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SponsorEngagement" ADD COLUMN "contractId" TEXT;
CREATE UNIQUE INDEX "SponsorContract_id_tenantId_sponsorOrganisationId_key" ON "SponsorContract"("id","tenantId","sponsorOrganisationId");
CREATE INDEX "SponsorEngagement_tenantId_contractId_idx" ON "SponsorEngagement"("tenantId","contractId");
ALTER TABLE "SponsorEngagement" ADD CONSTRAINT "SponsorEngagement_contractId_tenantId_sponsorId_fkey"
  FOREIGN KEY ("contractId","tenantId","sponsorId") REFERENCES "SponsorContract"("id","tenantId","sponsorOrganisationId") ON DELETE RESTRICT ON UPDATE NO ACTION;
