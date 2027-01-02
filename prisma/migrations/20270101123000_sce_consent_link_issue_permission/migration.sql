-- OA11: consent link issuance is a tenant-scoped permission used by the signed-in directory review fixture.
INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","createdAt","updatedAt")
VALUES (gen_random_uuid()::text,'consent.link.issue','Issue consent links','PEOPLE','TENANT',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
