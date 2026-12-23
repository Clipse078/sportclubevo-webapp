-- Non-financial, multi-value sponsor labels. Existing categories and deals stay unchanged.
ALTER TABLE "SponsorOrganisation" ADD COLUMN "labels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Recover only explicit, line-based classifications entered during website reconciliation.
-- No inference from sponsor names, categories, contact or contract data; retain source notes.
UPDATE "SponsorOrganisation" AS sponsor
SET "labels" = ARRAY(
  SELECT DISTINCT btrim(substr(line, length('Turniersponsoring: ') + 1))
  FROM regexp_split_to_table(sponsor."notes", E'\\r?\\n') AS line
  WHERE starts_with(line, 'Turniersponsoring: ')
    AND length(btrim(substr(line, length('Turniersponsoring: ') + 1))) BETWEEN 1 AND 100
  ORDER BY 1
)
WHERE sponsor."notes" LIKE '%Turniersponsoring: %'
  AND sponsor."notes" LIKE '%Quelle: Offizielle Turnierwebsite %';
