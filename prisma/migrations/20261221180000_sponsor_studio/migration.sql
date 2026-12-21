CREATE TABLE "SponsorEdition" (
 "tenant" text NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
 "channel" text NOT NULL, "version" integer NOT NULL,
 "items" jsonb NOT NULL, "actor" text NOT NULL,
 "created" timestamptz NOT NULL DEFAULT now(), "live" timestamptz,
 "cancelled" timestamptz,
 PRIMARY KEY ("tenant","channel","version")
);
CREATE INDEX "SponsorEdition_at" ON "SponsorEdition" ("tenant","channel","live" DESC,"version" DESC) WHERE "cancelled" IS NULL;
CREATE TABLE "SponsorExposure" (
 "tenant" text NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
 "channel" text NOT NULL, "partner" text NOT NULL, "day" date NOT NULL,
 "views" integer NOT NULL DEFAULT 0, "clicks" integer NOT NULL DEFAULT 0,
 PRIMARY KEY ("tenant","channel","day","partner")
);
