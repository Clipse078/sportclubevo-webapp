CREATE TABLE IF NOT EXISTS "DisciplineCategories" (
  tenant text NOT NULL REFERENCES "Tenant"(id),
  version integer NOT NULL CHECK (version > 0),
  categories text[] NOT NULL CHECK (cardinality(categories) BETWEEN 1 AND 30),
  actor text NOT NULL,
  changed timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant,version)
);
