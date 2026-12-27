-- Keep established matches and seasons visible until a club explicitly enables tournament mode.
ALTER TABLE "TeamSeason" ADD COLUMN "tournamentOnly" BOOLEAN NOT NULL DEFAULT false;
