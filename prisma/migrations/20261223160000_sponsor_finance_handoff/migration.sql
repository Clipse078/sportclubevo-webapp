-- Preserve the existing free-text address; structured fields are populated only by an authorized editor.
ALTER TABLE "SponsorOrganisation"
 ADD COLUMN "invoiceStreet" TEXT,
 ADD COLUMN "invoiceHouseNumber" TEXT,
 ADD COLUMN "invoicePostalCode" TEXT,
 ADD COLUMN "invoiceCity" TEXT,
 ADD COLUMN "invoiceCountryCode" TEXT,
 ADD CONSTRAINT "SponsorOrganisation_billing_address_complete" CHECK (
   ("invoiceStreet" IS NULL AND "invoiceHouseNumber" IS NULL AND "invoicePostalCode" IS NULL AND "invoiceCity" IS NULL AND "invoiceCountryCode" IS NULL)
   OR ("invoiceStreet" IS NOT NULL AND "invoiceHouseNumber" IS NOT NULL AND "invoicePostalCode" IS NOT NULL AND "invoiceCity" IS NOT NULL AND "invoiceCountryCode" IS NOT NULL
       AND length(btrim("invoiceStreet")) BETWEEN 1 AND 38 AND length("invoiceHouseNumber") <= 8
       AND length(btrim("invoicePostalCode")) BETWEEN 1 AND 10 AND length(btrim("invoiceCity")) BETWEEN 1 AND 30 AND "invoiceCountryCode" ~ '^[A-Z]{2}$')
 );
ALTER TABLE "ClubInvoiceRequest" ADD COLUMN "workflowVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SPONSOR_INVOICE_WORKFLOW';
