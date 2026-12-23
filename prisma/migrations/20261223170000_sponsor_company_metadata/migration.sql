-- Optional organisation contact data, deliberately separate from QR invoice recipient data.
ALTER TABLE "SponsorOrganisation"
 ADD COLUMN "companyStreet" TEXT,
 ADD COLUMN "companyPostalCode" TEXT,
 ADD COLUMN "companyCity" TEXT,
 ADD COLUMN "companyCountry" TEXT,
 ADD COLUMN "companyPhone" TEXT,
 ADD COLUMN "companyEmail" TEXT;
