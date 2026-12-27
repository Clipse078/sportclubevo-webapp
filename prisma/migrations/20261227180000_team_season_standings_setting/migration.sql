-- Preserve provider-driven standings for existing and newly created seasons.
ALTER TABLE "TeamSeason" ADD COLUMN "standingsEnabled" BOOLEAN NOT NULL DEFAULT true;
