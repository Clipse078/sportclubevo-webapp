CREATE TABLE "ClubOperation" (
 tenant text NOT NULL REFERENCES "Tenant"(id), id text NOT NULL, kind text NOT NULL CHECK(kind IN ('stock','request')),
 revision integer NOT NULL CHECK(revision>0), body jsonb NOT NULL, actor text NOT NULL, action text NOT NULL,
 changed timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(tenant,kind,id,revision)
);