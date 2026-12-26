BEGIN;

ALTER TABLE "PlayerSquadMember" ADD COLUMN "rosterPrimarySeasonId" TEXT;

CREATE UNIQUE INDEX "TeamSeason_id_seasonId_key" ON "TeamSeason" ("id", "seasonId");
CREATE UNIQUE INDEX "PlayerSquadMember_personId_rosterPrimarySeasonId_key"
  ON "PlayerSquadMember" ("personId", "rosterPrimarySeasonId");

ALTER TABLE "PlayerSquadMember"
  ADD CONSTRAINT "PlayerSquadMember_primary_team_season_fkey"
  FOREIGN KEY ("teamSeasonId", "rosterPrimarySeasonId") REFERENCES "TeamSeason" ("id", "seasonId")
  ON UPDATE RESTRICT ON DELETE CASCADE,
  ADD CONSTRAINT "PlayerSquadMember_primary_active_check"
  CHECK ("rosterPrimarySeasonId" IS NULL OR "status" IN ('ACTIVE', 'ABSENT', 'INJURED'));

CREATE FUNCTION clear_ended_roster_primary() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" NOT IN ('ACTIVE', 'ABSENT', 'INJURED') THEN
    NEW."rosterPrimarySeasonId" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clear_ended_roster_primary
  BEFORE UPDATE OF "status" ON "PlayerSquadMember"
  FOR EACH ROW EXECUTE FUNCTION clear_ended_roster_primary();

COMMIT;
