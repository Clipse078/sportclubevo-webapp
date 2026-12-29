-- Existing lifecycle values are the source of truth. Never copy or purge club data.
CREATE FUNCTION sce_dev_guard_parent(kind text, ident text, tenant text, moving_task text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  locked boolean;
  current_task text := ident;
  parent_task text;
  goal text;
  task_kind text;
  visited text[] := '{}';
BEGIN
  IF ident IS NULL THEN RETURN; END IF;
  IF kind='Target' THEN
    SELECT status='COMPLETED' INTO locked FROM "Target" WHERE id=ident AND ("tenantId"=tenant OR tenant IS NULL) FOR UPDATE;
    -- Include cancelled goals and existing records that predate these guards.
    IF NOT locked THEN
      PERFORM sce_dev_guard_parent('ClubStrategy', f."clubStrategyId", f."tenantId")
        FROM "ClubStrategyFocusTarget" f WHERE f."targetId"=ident
        AND (f."tenantId"=tenant OR tenant IS NULL) ORDER BY f."clubStrategyId";
    END IF;
  ELSIF kind='ClubStrategy' THEN
    SELECT lifecycle='Abgeschlossen' INTO locked FROM "ClubStrategy" WHERE id=ident AND "tenantId"=tenant FOR UPDATE;
  ELSIF kind='Task' THEN
    -- Relation edits do not update Task itself. Lock its chain here as well.
    -- Cancelled work can remain under a completed task, goal or strategy.
    WHILE current_task IS NOT NULL LOOP
      IF current_task=moving_task OR current_task=ANY(visited) THEN RAISE EXCEPTION 'SCE_TASK_CYCLE' USING ERRCODE='23514'; END IF;
      visited := array_append(visited,current_task);
      SELECT status='DONE', "contextType", "contextId", "parentTaskId"
        INTO locked,task_kind,goal,parent_task FROM "Task"
        WHERE id=current_task AND "tenantId"=tenant FOR UPDATE;
      IF NOT FOUND OR task_kind IS DISTINCT FROM 'TARGET' THEN RETURN; END IF;
      IF locked THEN RAISE EXCEPTION 'SCE_ARCHIVED_PARENT' USING ERRCODE='23514'; END IF;
      PERFORM sce_dev_guard_parent('Target',goal,tenant);
      current_task := parent_task;
    END LOOP;
  END IF;
  IF locked THEN RAISE EXCEPTION 'SCE_ARCHIVED_PARENT' USING ERRCODE='23514'; END IF;
END $$;

CREATE FUNCTION sce_dev_record_lock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  oldrow jsonb := to_jsonb(OLD);
  newrow jsonb := to_jsonb(NEW);
  item jsonb := coalesce(newrow,oldrow);
  ident text := item->>'id';
  tenant text := item->>'tenantId';
  field text := CASE WHEN TG_TABLE_NAME='ClubStrategy' THEN 'lifecycle' ELSE 'status' END;
  terminal text := TG_ARGV[0];
  was_closed boolean := coalesce(oldrow->>field=terminal,false);
  closing boolean := coalesce(newrow->>field=terminal,false);
BEGIN
  IF TG_TABLE_NAME='Task' THEN
    IF TG_OP <> 'DELETE' AND NEW."parentTaskId" IS NOT NULL THEN
      PERFORM sce_dev_guard_parent('Task',NEW."parentTaskId",tenant,
        CASE WHEN NEW."contextType"='TARGET' THEN ident END);
    END IF;
    IF TG_OP <> 'INSERT' AND OLD."parentTaskId" IS NOT NULL THEN
      PERFORM sce_dev_guard_parent('Task',OLD."parentTaskId",tenant);
    END IF;
    IF coalesce(oldrow->>'contextType','') <> 'TARGET' AND coalesce(newrow->>'contextType','') <> 'TARGET' THEN RETURN coalesce(NEW,OLD); END IF;
    IF oldrow->>'contextType'='TARGET' THEN PERFORM sce_dev_guard_parent('Target',oldrow->>'contextId',tenant); END IF;
    IF newrow->>'contextType'='TARGET' THEN PERFORM sce_dev_guard_parent('Target',newrow->>'contextId',tenant); END IF;
    IF closing AND EXISTS (SELECT 1 FROM "Task" WHERE "tenantId"=tenant AND "parentTaskId"=ident AND status NOT IN ('DONE','CANCELLED')) THEN
      RAISE EXCEPTION 'SCE_OPEN_CHILDREN' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='Target' THEN
    PERFORM sce_dev_guard_parent('ClubStrategy',f."clubStrategyId",tenant) FROM "ClubStrategyFocusTarget" f
      WHERE f."tenantId"=tenant AND f."targetId"=ident ORDER BY f."clubStrategyId";
    IF closing AND EXISTS (SELECT 1 FROM "Task" WHERE "tenantId"=tenant AND "contextType"='TARGET'
      AND "contextId"=ident AND status NOT IN ('DONE','CANCELLED')) THEN
      RAISE EXCEPTION 'SCE_OPEN_CHILDREN' USING ERRCODE='23514';
    END IF;
  ELSIF closing AND EXISTS (
    SELECT 1 FROM "ClubStrategyFocusTarget" f JOIN "Target" t ON t.id=f."targetId" AND t."tenantId"=tenant
    WHERE f."tenantId"=tenant AND f."clubStrategyId"=ident AND (
      t.status NOT IN ('COMPLETED','CANCELLED') OR EXISTS (
        SELECT 1 FROM "Task" work WHERE work."tenantId"=tenant AND work."contextType"='TARGET'
          AND work."contextId"=t.id AND work.status NOT IN ('DONE','CANCELLED')
      )
    )
  ) THEN RAISE EXCEPTION 'SCE_OPEN_CHILDREN' USING ERRCODE='23514';
  END IF;
  IF was_closed THEN
    IF TG_OP <> 'UPDATE' OR current_setting('sce.reopen',true) IS DISTINCT FROM (TG_TABLE_NAME||':'||ident)
      OR nullif(btrim(current_setting('sce.reason',true)),'') IS NULL
      OR nullif(current_setting('sce.actor',true),'') IS NULL
      OR (newrow->>field) IS DISTINCT FROM TG_ARGV[1]
      OR (newrow - field - 'updatedAt' - CASE WHEN TG_TABLE_NAME='Task' THEN 'completedAt' ELSE 'updatedAt' END)
         IS DISTINCT FROM (oldrow - field - 'updatedAt' - CASE WHEN TG_TABLE_NAME='Task' THEN 'completedAt' ELSE 'updatedAt' END)
    THEN RAISE EXCEPTION 'SCE_ARCHIVED' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN coalesce(NEW,OLD);
END $$;

-- Record safe change metadata in the same transaction. No file contents or comment bodies.
CREATE FUNCTION sce_dev_event(kind text, ident text, tenant text, event text, origin text, oldrow jsonb, newrow jsonb) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  actor text := nullif(current_setting('sce.actor',true),'');
  changed jsonb;
BEGIN
  IF tenant IS NULL OR ident IS NULL THEN RETURN; END IF;
  SELECT jsonb_agg(k ORDER BY k) INTO changed FROM jsonb_object_keys(coalesce(oldrow,'{}') || coalesce(newrow,'{}')) AS k
    WHERE k NOT IN ('updatedAt','createdAt') AND oldrow->k IS DISTINCT FROM newrow->k;
  IF changed IS NULL THEN RETURN; END IF;
  IF actor IS NULL THEN
    SELECT min(a."actorUserId") INTO actor FROM "AuditLog" a
      WHERE a."tenantId"=tenant AND a."entityId"=ident AND a."actorUserId" IS NOT NULL
        AND a."entityType"=kind AND a."moduleKey"<>'development.lifecycle'
        AND a.xmin=pg_current_xact_id()::xid
      HAVING count(DISTINCT a."actorUserId")=1;
  END IF;
  INSERT INTO "AuditLog" (id,"tenantId","entityType","entityId","moduleKey",action,"actorUserId","beforeJson","afterJson","metadataJson")
  VALUES(gen_random_uuid()::text,tenant,kind,ident,'development.lifecycle',event,actor,
    jsonb_build_object('position',CASE WHEN event IN ('ORDER_CHANGED','BACKLOG_CHANGED') THEN oldrow->'position' END,
      'status',coalesce(oldrow->>'status',oldrow->>'lifecycle')),
    jsonb_build_object('position',CASE WHEN event IN ('ORDER_CHANGED','BACKLOG_CHANGED') THEN newrow->'position' END,
      'status',coalesce(newrow->>'status',newrow->>'lifecycle'),'source',origin,'fields',changed,
      'reason',CASE WHEN event='REOPENED' THEN current_setting('sce.reason',true) END),
    jsonb_build_object('origin',origin));
END $$;

CREATE FUNCTION sce_dev_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  a jsonb := to_jsonb(OLD);
  b jsonb := to_jsonb(NEW);
  r jsonb := coalesce(b,a);
  current_state text := coalesce(b->>'status',b->>'lifecycle');
  previous_state text := coalesce(a->>'status',a->>'lifecycle');
BEGIN
  IF TG_TABLE_NAME='Task' AND coalesce(a->>'contextType','')<>'TARGET' AND coalesce(b->>'contextType','')<>'TARGET' THEN RETURN NULL; END IF;
  PERFORM sce_dev_event(TG_TABLE_NAME,r->>'id',r->>'tenantId',
    CASE WHEN current_state=TG_ARGV[0] THEN 'CLOSED' WHEN previous_state=TG_ARGV[0] THEN 'REOPENED' ELSE TG_OP END,TG_TABLE_NAME,a,b);
  RETURN NULL;
END $$;

CREATE FUNCTION sce_dev_relation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  r jsonb;
  ident text;
  tenant text;
  seen text;
BEGIN
  FOREACH r IN ARRAY ARRAY[to_jsonb(OLD),to_jsonb(NEW)] LOOP
    IF r IS NULL THEN CONTINUE; END IF;
    tenant := r->>'tenantId';
    ident := r->>TG_ARGV[1];
    IF TG_TABLE_NAME='TargetDataPoint' THEN SELECT "targetId" INTO ident FROM "TargetMetric" WHERE id=r->>'metricId'; END IF;
    IF TG_TABLE_NAME='TaskCommentMention' THEN SELECT "taskId" INTO ident FROM "TaskComment" WHERE id=r->>'commentId'; END IF;
    IF ident IS NULL OR ident=seen THEN CONTINUE; END IF;
    seen := ident;
    IF tenant IS NULL THEN SELECT "tenantId" INTO tenant FROM "Target" WHERE id=ident; END IF;
    IF TG_ARGV[0]='Task' AND NOT EXISTS(SELECT 1 FROM "Task" WHERE id=ident AND "tenantId"=tenant AND "contextType"='TARGET') THEN CONTINUE; END IF;
    PERFORM sce_dev_guard_parent(TG_ARGV[0],ident,tenant);
    PERFORM sce_dev_event(TG_ARGV[0],ident,tenant,'RELATION_'||TG_OP,TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW));
  END LOOP;
  RETURN coalesce(NEW,OLD);
END $$;

CREATE FUNCTION sce_dev_history_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."moduleKey"='development.lifecycle' THEN RAISE EXCEPTION 'SCE_IMMUTABLE_HISTORY' USING ERRCODE='23514'; END IF;
  RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER sce_dev_immutable BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION sce_dev_history_protect();

CREATE TRIGGER sce_dev_lock BEFORE INSERT OR UPDATE OR DELETE ON "ClubStrategy" FOR EACH ROW EXECUTE FUNCTION sce_dev_record_lock('Abgeschlossen','Aktiv');
CREATE CONSTRAINT TRIGGER sce_dev_journal AFTER INSERT OR UPDATE OR DELETE ON "ClubStrategy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sce_dev_history('Abgeschlossen');
CREATE TRIGGER sce_dev_lock BEFORE INSERT OR UPDATE OR DELETE ON "Target" FOR EACH ROW EXECUTE FUNCTION sce_dev_record_lock('COMPLETED','ACTIVE');
CREATE CONSTRAINT TRIGGER sce_dev_journal AFTER INSERT OR UPDATE OR DELETE ON "Target" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sce_dev_history('COMPLETED');
CREATE TRIGGER sce_dev_lock BEFORE INSERT OR UPDATE OR DELETE ON "Task" FOR EACH ROW EXECUTE FUNCTION sce_dev_record_lock('DONE','OPEN');
CREATE CONSTRAINT TRIGGER sce_dev_journal AFTER INSERT OR UPDATE OR DELETE ON "Task" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sce_dev_history('DONE');
-- AFTER skips ignored duplicates and records only the winning side of an upsert.
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskAssignee" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskFollower" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskAccessGrant" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskComment" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskCommentMention" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
-- A duplicate link uses ON CONFLICT DO NOTHING. Journal only actual changes.
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "TaskDocumentReference" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "DevelopmentSprintTaskMembership" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_task AFTER INSERT OR UPDATE OR DELETE ON "DevelopmentUnplannedTaskRank" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');
CREATE TRIGGER sce_dev_target AFTER INSERT OR UPDATE OR DELETE ON "TargetMetric" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_target AFTER INSERT OR UPDATE OR DELETE ON "TargetDataPoint" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_target AFTER INSERT OR UPDATE OR DELETE ON "TargetDocumentReference" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_target AFTER INSERT OR UPDATE OR DELETE ON "ClubStrategyFocusTarget" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_target AFTER INSERT OR UPDATE OR DELETE ON "InitiativeTargetLink" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_clubstrategy AFTER INSERT OR UPDATE OR DELETE ON "ClubStrategyFocusTarget" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('ClubStrategy','clubStrategyId');
CREATE TRIGGER sce_dev_clubstrategy AFTER INSERT OR UPDATE OR DELETE ON "ClubStrategyDocumentReference" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('ClubStrategy','clubStrategyId');
CREATE TRIGGER sce_dev_clubstrategy AFTER INSERT OR UPDATE OR DELETE ON "ClubStrategyOrgUnitAssignment" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('ClubStrategy','clubStrategyId');

CREATE TRIGGER sce_dev_rank AFTER INSERT OR UPDATE OR DELETE ON "GoalTaskRank" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Target','targetId');
CREATE TRIGGER sce_dev_task_rank AFTER INSERT OR UPDATE OR DELETE ON "GoalTaskRank" FOR EACH ROW EXECUTE FUNCTION sce_dev_relation('Task','taskId');

CREATE FUNCTION sce_dev_order_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  label text := coalesce(NEW.scope,OLD.scope);
  tenant text := coalesce(NEW."tenantId",OLD."tenantId");
  token text;
  kind text;
  ident text;
  previous integer;
  following integer;
  membership boolean := label IN ('backlog:Task','backlog:ClubStrategy','backlog:Target');
BEGIN
  IF label LIKE 'strategy:%' THEN
    PERFORM sce_dev_guard_parent('ClubStrategy',split_part(label,':',2),tenant);
  END IF;
  FOR token IN SELECT DISTINCT unnest(coalesce(OLD.ids,'{}') || coalesce(NEW.ids,'{}')) ORDER BY 1 LOOP
    previous := array_position(OLD.ids,token);
    following := array_position(NEW.ids,token);
    IF previous IS NOT DISTINCT FROM following OR (membership AND previous IS NOT NULL AND following IS NOT NULL) THEN CONTINUE; END IF;
    kind := CASE WHEN membership THEN split_part(label,':',2) WHEN label='backlog:rank' THEN split_part(token,':',1)
      WHEN label='root' THEN 'ClubStrategy' ELSE 'Target' END;
    ident := CASE WHEN label='backlog:rank' THEN split_part(token,':',2) ELSE token END;
    -- A first snapshot also includes hidden, already closed siblings.
    IF NOT membership AND previous IS NULL THEN CONTINUE; END IF;
    PERFORM sce_dev_guard_parent(kind,ident,tenant);
    IF membership THEN
      PERFORM sce_dev_event(kind,ident,tenant,'BACKLOG_CHANGED',label,jsonb_build_object('position',previous),jsonb_build_object('position',following));
    END IF;
  END LOOP;
  RETURN coalesce(NEW,OLD);
END $$;
CREATE TRIGGER sce_dev_order BEFORE INSERT OR UPDATE OR DELETE ON "DevelopmentOrder" FOR EACH ROW EXECUTE FUNCTION sce_dev_order_guard();

-- The API records the actual changed positions, including on first sort.
CREATE FUNCTION sce_dev_sort_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action='ORDER_CHANGED' AND NEW."moduleKey" IN ('targets','tasks') AND NEW."entityType" IN ('ClubStrategy','Target','Task') THEN
    IF NEW."entityType"='Task' AND NOT EXISTS (SELECT 1 FROM "Task" WHERE id=NEW."entityId" AND "tenantId"=NEW."tenantId" AND "contextType"='TARGET') THEN RETURN NEW; END IF;
    PERFORM sce_dev_guard_parent(NEW."entityType",NEW."entityId",NEW."tenantId");
    PERFORM sce_dev_event(NEW."entityType",NEW."entityId",NEW."tenantId",'ORDER_CHANGED','Reihenfolge',NEW."beforeJson",NEW."afterJson");
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sce_dev_sort AFTER INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION sce_dev_sort_history();
