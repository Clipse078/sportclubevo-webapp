-- Non-financial, multi-value sponsor labels. Existing categories and deals stay unchanged.
ALTER TABLE "SponsorOrganisation"
  ADD COLUMN "websiteUrl" TEXT,
  ADD COLUMN "invoiceAddress" TEXT,
  ADD COLUMN "invoiceEmail" TEXT,
  ADD COLUMN "labels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill only the three explicit classifications from the FC Allschwil
-- source reconciliation of 23 December 2026. No name/category/contract inference.
-- Existing notes remain untouched; future labels are editable per tenant.
WITH reconciliation AS (
  SELECT "id", regexp_split_to_array("notes", E'\\r?\\n') AS lines
  FROM "SponsorOrganisation"
  WHERE "tenantId" IN (SELECT "id" FROM "Tenant" WHERE "key" = 'fc-allschwil')
    AND ("notes" LIKE '%Quelle: Offizielle Turnierwebsite FC Allschwil, geprüft 23.12.2026.%'
      OR "notes" LIKE '%Quelle: Offizielle Vereinswebsite FC Allschwil, geprüft 23.12.2026.%'
      OR "notes" LIKE '%Quelle: Bestätigt durch FC Allschwil, 23.12.2026.%')
), derived AS (
  SELECT "id", array_remove(ARRAY[
    CASE WHEN 'Sponsoring-Label: Vereinsponsor' = ANY(lines)
           AND 'Quelle: Offizielle Vereinswebsite FC Allschwil, geprüft 23.12.2026.' = ANY(lines)
         THEN 'Vereinssponsor' END,
    CASE WHEN 'Turniersponsoring: Marcel Fischer Cup 2027 Sponsor' = ANY(lines)
           AND 'Quelle: Offizielle Turnierwebsite FC Allschwil, geprüft 23.12.2026.' = ANY(lines)
         THEN 'Marcel Fischer Cup 2027' END,
    CASE WHEN 'Turniersponsoring: BGV-Cup 2027 Sponsor' = ANY(lines)
           AND ('Quelle: Offizielle Turnierwebsite FC Allschwil, geprüft 23.12.2026.' = ANY(lines)
                OR 'Quelle: Bestätigt durch FC Allschwil, 23.12.2026.' = ANY(lines))
         THEN 'BGV-Cup 2027' END
  ]::TEXT[], NULL) AS labels
  FROM reconciliation
)
UPDATE "SponsorOrganisation" AS sponsor
SET "labels" = derived.labels
FROM derived
WHERE sponsor."id" = derived."id"
  AND cardinality(derived.labels) > 0;


-- Recover only the five explicitly provided website URLs, never billing details.
UPDATE "SponsorOrganisation" AS sponsor SET "websiteUrl" = source.url
FROM (VALUES
  ('Gerber-Vogt AG', 'https://www.gerber-vogt.ch/'),
  ('Samariter Kleinbasel', 'https://www.samariter-kleinbasel.ch/de'),
  ('Tulip Digital', 'https://tulip-digital.ch/'),
  ('Dorfmetzgerei Birbaum', 'https://www.dorfmetzgerei-birbaum.ch/'),
  ('Autolorenz Allschwil GmbH', 'https://autolorenz.ch/')
) AS source(name, url)
WHERE sponsor."name" = source.name
  AND sponsor."tenantId" IN (SELECT "id" FROM "Tenant" WHERE "key" = 'fc-allschwil')
  AND 'Quelle: Bestätigt durch FC Allschwil, 23.12.2026.' = ANY(regexp_split_to_array(sponsor."notes", E'\\r?\\n'))
  AND ('Website: ' || source.url) = ANY(regexp_split_to_array(sponsor."notes", E'\\r?\\n'));
