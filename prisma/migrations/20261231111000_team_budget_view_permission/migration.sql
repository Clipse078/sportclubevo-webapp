-- CR058: catalog only. No trainer, role, user or tenant permission assignment.
-- The reader additionally requires an exact active own trainer team-season.
INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","createdAt","updatedAt")
VALUES (gen_random_uuid()::text,'teams.budget.view','View assigned team season budget','TEAMS','TENANT',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
