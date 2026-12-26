CREATE TABLE IF NOT EXISTS "OrgWebsiteReview" (
  tenant text NOT NULL REFERENCES "Tenant"(id),
  season text NOT NULL REFERENCES "Season"(id),
  revision integer NOT NULL CHECK (revision > 0),
  selection jsonb NOT NULL,
  snapshot jsonb NOT NULL,
  approved boolean NOT NULL DEFAULT false,
  actor text NOT NULL,
  changed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant,season,revision)
);
