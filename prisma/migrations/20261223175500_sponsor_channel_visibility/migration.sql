-- Additive only. Existing engagement-based Infoboard decisions remain unchanged.
ALTER TABLE "SponsorOrganisation"
 ADD COLUMN "infoboardVisible" BOOLEAN,
 ADD COLUMN "websiteVisible" BOOLEAN NOT NULL DEFAULT FALSE;
