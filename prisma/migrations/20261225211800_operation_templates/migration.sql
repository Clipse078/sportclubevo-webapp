CREATE TABLE IF NOT EXISTS "OperationTemplate" (
  tenant text NOT NULL REFERENCES "Tenant"(id),
  id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0),
  definition jsonb NOT NULL,
  actor text NOT NULL,
  changed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant,id,version),
  CHECK (definition ?& ARRAY['title','instructions','fields','archived']),
  CHECK (jsonb_typeof(definition->'fields')='array')
);
