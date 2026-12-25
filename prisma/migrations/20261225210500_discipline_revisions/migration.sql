CREATE TABLE IF NOT EXISTS "DisciplineRevision" (
  tenant text NOT NULL REFERENCES "Tenant"(id),
  id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  body jsonb NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  changed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant, id, revision),
  CHECK (body ?& ARRAY['creator','owner','readers','state','title','category','occurred','facts','measures','due']),
  CHECK (jsonb_typeof(body->'readers') = 'array' AND jsonb_typeof(body->'measures') = 'array'),
  CHECK (body->>'state' IN ('new','active','closed','archived'))
);
CREATE INDEX IF NOT EXISTS "DisciplineRevision_visibility" ON "DisciplineRevision" USING gin ((body->'readers'));
