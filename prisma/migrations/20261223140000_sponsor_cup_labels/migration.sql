-- Non-financial, multi-value sponsor labels. Existing categories and deals stay unchanged.
ALTER TABLE "SponsorOrganisation" ADD COLUMN "labels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Recover only explicit, line-based classifications entered during website reconciliation.
-- No inference from sponsor names, categories, contact or contract data; retain source notes.
UPDATE "SponsorOrganisation" AS sponsor
SET "labels" = ARRAY(
  SELECT DISTINCT derived.label
  FROM (
    SELECT CASE
      WHEN starts_with(line, 'Turniersponsoring: ')
        AND sponsor."notes" LIKE '%Quelle: Offizielle Turnierwebsite %'
        THEN regexp_replace(btrim(substr(line, length('Turniersponsoring: ') + 1)), ' Sponsor$', '')
      WHEN starts_with(line, 'Sponsoring-Label: ')
        AND sponsor."notes" LIKE '%Quelle: Offizielle Vereinswebsite %'
        THEN btrim(substr(line, length('Sponsoring-Label: ') + 1))
    END AS label
    FROM regexp_split_to_table(sponsor."notes", E'\\r?\\n') AS line
  ) AS derived
  WHERE length(derived.label) BETWEEN 1 AND 100
  ORDER BY derived.label
  LIMIT 30
)
WHERE sponsor."notes" LIKE '%Turniersponsoring: %'
   OR sponsor."notes" LIKE '%Sponsoring-Label: %';
