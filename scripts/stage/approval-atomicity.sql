-- Run within a single transaction on isolated STAGE only. No persistent data.
DO $smoke$
DECLARE attempt int; affected int;
BEGIN
  IF current_database()<>'sce_acceptance' OR NOT EXISTS (
    SELECT 1 FROM "Tenant" WHERE id='sce-stage-fca' AND key='fc-allschwil-stage'
  ) THEN RAISE EXCEPTION 'STAGE only'; END IF;
  CREATE TEMP TABLE approval_test (LIKE "ClubOperation" INCLUDING ALL) ON COMMIT DROP;
  INSERT INTO pg_temp.approval_test(tenant,id,kind,revision,body,actor,action) VALUES
    ('sce-stage-fca','a','request',1,'{"state":"submitted"}','applicant','Test'),
    ('sce-stage-fca','b','request',1,'{"state":"submitted"}','applicant','Test'),
    ('sce-stage-fca','ball','stock',1,'{"stock":{"total":12,"loans":{}}}','inventory','Test');
  -- Replay A, then try B against a stock revision just consumed by A.
  FOR attempt IN 1..3 LOOP
    BEGIN
      INSERT INTO pg_temp.approval_test(tenant,id,kind,revision,body,actor,action)
        VALUES('sce-stage-fca',CASE WHEN attempt=3 THEN 'b' ELSE 'a' END,'request',2,
          '{"state":"approved"}','reviewer','Test') ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS affected=ROW_COUNT;
      IF affected=0 THEN RAISE EXCEPTION USING ERRCODE='P9001'; END IF;
      INSERT INTO pg_temp.approval_test(tenant,id,kind,revision,body,actor,action)
        VALUES('sce-stage-fca','ball','stock',2,'{"stock":{"total":12,"loans":{"team:test":8}}}',
          'reviewer','Test') ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS affected=ROW_COUNT;
      IF affected=0 THEN RAISE EXCEPTION USING ERRCODE='P9002'; END IF;
      IF attempt<>1 THEN RAISE EXCEPTION 'Duplicate execution'; END IF;
    EXCEPTION
      WHEN SQLSTATE 'P9001' THEN IF attempt<>2 THEN RAISE; END IF;
      WHEN SQLSTATE 'P9002' THEN IF attempt<>3 THEN RAISE; END IF;
    END;
  END LOOP;
  IF (SELECT count(*) FROM pg_temp.approval_test)<>5 OR EXISTS(
    SELECT 1 FROM pg_temp.approval_test WHERE id='b' AND revision=2
  ) THEN RAISE EXCEPTION 'Atomicity regression'; END IF;
END $smoke$;
