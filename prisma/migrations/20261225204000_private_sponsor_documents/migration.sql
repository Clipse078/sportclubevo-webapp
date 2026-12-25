CREATE TABLE "SponsorPrivateDocument" (
 id text PRIMARY KEY, tenant text NOT NULL, sponsor text NOT NULL REFERENCES "SponsorOrganisation"(id) ON DELETE RESTRICT,
 title text NOT NULL, category text NOT NULL, payload bytea NOT NULL,
 digest text NOT NULL, author text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 scan text NOT NULL DEFAULT 'PENDING' CHECK(scan IN ('PENDING','CLEAN','REJECTED')),
 "scannedDigest" text, archived timestamptz, "archivedBy" text,
 CHECK(octet_length(payload) BETWEEN 8 AND 3145728),
 CHECK(scan <> 'CLEAN' OR ("scannedDigest" IS NOT NULL AND "scannedDigest"=digest))
);
CREATE INDEX "SponsorPrivateDocument_scope" ON "SponsorPrivateDocument"(tenant,sponsor,created DESC);
CREATE UNIQUE INDEX "SponsorPrivateDocument_active" ON "SponsorPrivateDocument"(tenant,sponsor,digest) WHERE archived IS NULL;