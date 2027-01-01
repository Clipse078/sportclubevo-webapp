(async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {default:assert}=await import('node:assert/strict');
 const {readFileSync}=await import('node:fs');
 const db=new PGlite();
 const sql=readFileSync('prisma/migrations/20261228235000_development_archive_locks/migration.sql','utf8');
 const run=q=>db.exec(q);
 await run('CREATE TABLE "AuditLog"(id text,"tenantId" text,"entityType" text,"entityId" text,"moduleKey" text,action text,"actorUserId" text,"beforeJson" jsonb,"afterJson" jsonb,"metadataJson" jsonb,"createdAt" timestamp default now())');
 for(const name of new Set([...sql.matchAll(/ ON "([a-zA-Z]+)" /g)].map(m=>m[1]))){
 if(name!=='AuditLog')await run('CREATE TABLE "'+name+'"(id text,"tenantId" text default \'x\',status text,lifecycle text,"contextType" text,"contextId" text,"parentTaskId" text,"targetId" text,"clubStrategyId" text,"taskId" text,"commentId" text,title text,rank int,ids text[],scope text)');
 }
 await run(sql);
 await run(`INSERT INTO "ClubStrategy"(id,lifecycle) VALUES('s','Aktiv'); INSERT INTO "Target"(id,status) VALUES('g','ACTIVE'); INSERT INTO "ClubStrategyFocusTarget"("targetId","clubStrategyId") VALUES('g','s'); INSERT INTO "Task"(id,status,"contextType","contextId") VALUES('t','OPEN','TARGET','g')`);
 // No phantom history on duplicate link. Failed audit rolls back the unlink and its history.
 await run('CREATE UNIQUE INDEX fixture_ref ON "TaskDocumentReference" (id)');
 await run(`BEGIN; SELECT set_config('sce.actor','author',true);
   INSERT INTO "TaskDocumentReference"(id,"taskId") VALUES ('r','t');
   INSERT INTO "TaskDocumentReference"(id,"taskId") VALUES ('r','t') ON CONFLICT DO NOTHING;
   INSERT INTO "TaskComment"(id,"taskId",title) VALUES ('c','t','private text'); COMMIT`);
 const events=()=>db.query(`SELECT "actorUserId","afterJson" FROM "AuditLog" WHERE "entityId"='t'
    AND "moduleKey"='development.lifecycle' AND action LIKE 'RELATION_%' ORDER BY "afterJson"->>'source'`);
 const recorded=(await events()).rows;
 assert.deepEqual(recorded.map(e=>[e.actorUserId,e.afterJson.source]),
    [['author','TaskComment'],['author','TaskDocumentReference']]);
 assert.ok(!JSON.stringify(recorded).includes('private text'));
 assert.equal((await db.query("SELECT nullif(current_setting('sce.actor',true),'') AS actor")).rows[0].actor,null);
 await run(`BEGIN; ALTER TABLE "AuditLog" ADD CONSTRAINT audit_failure CHECK (action <> 'TASK_DOCUMENT_UNLINKED');
   SELECT set_config('sce.actor','editor',true);
   DELETE FROM "TaskDocumentReference" WHERE id='r'`);
 assert.equal((await events()).rows.length,3);
 await assert.rejects(run(`INSERT INTO "AuditLog"(action) VALUES ('TASK_DOCUMENT_UNLINKED')`),/audit_failure/);
 await run('ROLLBACK');
 assert.equal((await db.query('SELECT * FROM "TaskDocumentReference"')).rows.length,1);
 assert.deepEqual((await events()).rows,recorded);
 // A retry or an upsert must record only the actual changes.
 for(const [table,column,key] of [['TaskAssignee','taskId','t'],['TaskFollower','taskId','t'],
     ['TargetMetric','targetId','g'],['ClubStrategyOrgUnitAssignment','clubStrategyId','s']]){
   await run(`BEGIN; CREATE UNIQUE INDEX fixture_unique ON "${table}" (id);
     INSERT INTO "${table}"(id,"${column}",title) VALUES('one','${key}','first');
     INSERT INTO "${table}"(id,"${column}",title) VALUES('one','${key}','first') ON CONFLICT DO NOTHING;
     INSERT INTO "${table}"(id,"${column}",title) VALUES('one','${key}','second') ON CONFLICT(id) DO UPDATE SET title=excluded.title`);
   const changes=await db.query(`SELECT action FROM "AuditLog" WHERE "moduleKey"='development.lifecycle'
     AND "afterJson"->>'source'='${table}' ORDER BY action`);
   assert.deepEqual(changes.rows.map(r=>r.action),['RELATION_INSERT','RELATION_UPDATE']);
   await run('ROLLBACK');
 }
 // An unrelated audit entry with a colliding ID must never identify the editor.
 for (const [kind,expected] of [['Task',null],['Target','u']]) {
   await run('BEGIN');
   await run(`INSERT INTO "AuditLog"(id,"tenantId","entityType","entityId","moduleKey",action,"actorUserId")
     VALUES('probe','x','${kind}','g','targets','UPDATE','u');
     UPDATE "Target" SET title='Audit test' WHERE id='g';
     SET CONSTRAINTS sce_dev_journal IMMEDIATE`);
   const probe=await db.query(`SELECT "actorUserId" FROM "AuditLog" WHERE "moduleKey"='development.lifecycle'
     AND "entityId"='g' AND action='UPDATE' AND xmin=pg_current_xact_id()::xid`);
   assert.equal(probe.rows.length,1);
   assert.equal(probe.rows[0].actorUserId,expected);
   await run('ROLLBACK');
 }
 await run(`INSERT INTO "AuditLog"(id,"tenantId","entityType","entityId","moduleKey",action,"actorUserId","beforeJson","afterJson")
 VALUES ('order-probe','x','Target','g','targets','ORDER_CHANGED','u','{"position":3}','{"position":1}')`);
 assert.equal((await db.query(`SELECT id FROM "AuditLog" WHERE "moduleKey"='development.lifecycle' AND action='ORDER_CHANGED'
   AND "beforeJson"->>'position'='3' AND "afterJson"->>'position'='1' AND "actorUserId"='u'`)).rows.length,1);
 const goal=`UPDATE "Target" SET status='COMPLETED'`, reopen=`UPDATE "Task" SET status='OPEN'`;
 await assert.rejects(run(goal),/OPEN_CHILDREN/);
 const finishStrategy=`UPDATE "ClubStrategy" SET lifecycle='Abgeschlossen' WHERE id='s'`;
 await run(`UPDATE "Target" SET status='DRAFT' WHERE id='g'`);
 await assert.rejects(run(finishStrategy),/OPEN_CHILDREN/);
 await run(`UPDATE "Target" SET status='CANCELLED' WHERE id='g'`);
 await assert.rejects(run(finishStrategy),/OPEN_CHILDREN/);
 await run('BEGIN');
 await run(`UPDATE "Task" SET status='CANCELLED' WHERE id='t'`);
 await run(finishStrategy);
 for(const change of [
   `UPDATE "Target" SET status='ACTIVE' WHERE id='g'`,
   `UPDATE "Task" SET status='OPEN' WHERE id='t'`,
   `INSERT INTO "Task"(id,"tenantId",title,status,"contextType","contextId") VALUES('late','x','Late','OPEN','TARGET','g')`
 ]){
   await run('SAVEPOINT attempt');
   await assert.rejects(run(change),/ARCHIVED_PARENT/);
   await run('ROLLBACK TO SAVEPOINT attempt');
 }
 await run('ROLLBACK');
 await run(`UPDATE "Target" SET status='ACTIVE' WHERE id='g'`);
 // A new cycle must be rejected at the write that would create it.
 await assert.rejects(run(`UPDATE "Task" SET "parentTaskId"='t' WHERE id='t'`),/SCE_TASK_CYCLE/);
 await run(`INSERT INTO "Task"(id,status,"contextType","contextId","parentTaskId")
   VALUES('nested','CANCELLED','TARGET','g','t')`);
 await assert.rejects(run(`UPDATE "Task" SET "parentTaskId"='nested' WHERE id='t'`),/SCE_TASK_CYCLE/);
 await run(`DELETE FROM "Task" WHERE id='nested'`);
 // Cancelled children are still part of the closed hierarchy. Check actual
 // relation writes rather than only checking status on the Task row itself.
 const missed=[];
 async function expectLocked(label,statement){
   await run('SAVEPOINT lock_check');
   try {
     await run(statement);
     missed.push(label);
   } catch(error) {
     assert.match(error.message,/SCE_ARCHIVED_PARENT/);
   } finally {
     await run('ROLLBACK TO SAVEPOINT lock_check; RELEASE SAVEPOINT lock_check');
   }
 }
 for(const enclosing of ['goal','strategy','task']){
   await run('BEGIN');
   await run(`SELECT set_config('sce.actor','editor',true);
     INSERT INTO "Task"(id,status,"contextType","contextId","parentTaskId")
     VALUES('child','CANCELLED','TARGET','g','t');
     INSERT INTO "TaskComment"(id,"taskId",title) VALUES('child-comment','child','old');
     INSERT INTO "TaskDocumentReference"(id,"taskId") VALUES('child-file','child');
     UPDATE "Task" SET status='${enclosing==='task'?'DONE':'CANCELLED'}' WHERE id='t'`);
   if(enclosing==='goal')await run(goal);
   if(enclosing==='strategy'){
     await run(`UPDATE "Target" SET status='CANCELLED' WHERE id='g'`);
     await run(finishStrategy);
   }
   for(const [label,statement] of [
     ['comment',`UPDATE "TaskComment" SET title='changed' WHERE id='child-comment'`],
     ['mention',`INSERT INTO "TaskCommentMention"(id,"commentId") VALUES('m','child-comment')`],
     ['unlink',`DELETE FROM "TaskDocumentReference" WHERE id='child-file'`],
     ['link',`INSERT INTO "TaskDocumentReference"(id,"taskId") VALUES('late-ref','child')`],
     ['assign',`INSERT INTO "TaskAssignee"("taskId") VALUES('child')`],
     ['follow',`INSERT INTO "TaskFollower"("taskId") VALUES('child')`],
     ['backlog',`INSERT INTO "DevelopmentOrder"(scope,ids) VALUES('backlog:Task',ARRAY['child'])`],
     ['order',`INSERT INTO "AuditLog" ("tenantId","entityType","entityId","moduleKey",action) VALUES ('x','Task','child','tasks','ORDER_CHANGED')`],
   ])await expectLocked(enclosing+' '+label,statement);
   // Reopening the enclosing record restores edit rights without losing links.
   const [kind,key,field,state]=enclosing==='task'?['Task','t','status','OPEN']:
     enclosing==='goal'?['Target','g','status','ACTIVE']:['ClubStrategy','s','lifecycle','Aktiv'];
   await run(`SELECT set_config('sce.reopen','${kind}:${key}',true),set_config('sce.reason','Review',true);
     UPDATE "${kind}" SET "${field}"='${state}' WHERE id='${key}';
     UPDATE "TaskComment" SET title='changed' WHERE id='child-comment';
     SET CONSTRAINTS sce_dev_journal IMMEDIATE`);
   assert.equal((await db.query(`SELECT id FROM "TaskDocumentReference" WHERE id='child-file'`)).rows.length,1);
   assert.equal((await db.query(`SELECT id FROM "AuditLog" WHERE "moduleKey"='development.lifecycle'
     AND "entityId"='child' AND "actorUserId"='editor' AND action='RELATION_UPDATE'
     AND "afterJson"->>'source'='TaskComment'`)).rows.length,1);
   assert.equal((await db.query(`SELECT id FROM "AuditLog" WHERE "entityId"='${key}' AND action='REOPENED'
     AND "actorUserId"='editor' AND "afterJson"->>'reason'='Review'`)).rows.length,1);
   await run('ROLLBACK');
 }
 assert.deepEqual(missed,[]);
 // Ordinary tasks outside Vereinsentwicklung retain their previous behaviour.
 await run(`BEGIN; INSERT INTO "Task"(id,status) VALUES('outside','DONE');
   INSERT INTO "TaskComment"(id,"taskId") VALUES('normal','outside');
   INSERT INTO "Task"(id,status,"parentTaskId") VALUES('standalone','OPEN','outside');
   SET CONSTRAINTS sce_dev_journal IMMEDIATE`);
 assert.equal((await db.query(`SELECT id FROM "AuditLog" WHERE "moduleKey"='development.lifecycle'
   AND "entityId" IN ('outside','standalone')`)).rows.length,0);
 await run('ROLLBACK');
 await run(`UPDATE "Task" SET status='DONE'`);
 for(const q of [reopen,'DELETE FROM "Task"',`UPDATE "Task" SET title='x'`,`INSERT INTO "TaskComment"("taskId") VALUES('t')`]) await assert.rejects(run(q),/ARCHIVED/);
 await assert.rejects(run(`INSERT INTO "DevelopmentOrder"(scope,ids) VALUES('backlog:Task',ARRAY['t'])`),/ARCHIVED/);
 await assert.rejects(run(`INSERT INTO "AuditLog" ("tenantId","entityType","entityId","moduleKey",action) VALUES ('x','Task','t','tasks','ORDER_CHANGED')`),/ARCHIVED/);
 for(const name of ['TaskAssignee','TaskDocumentReference','TaskFollower']){
   await assert.rejects(run(`INSERT INTO "${name}"("tenantId","taskId") VALUES('x','t')`),/ARCHIVED/);
 }
 await assert.rejects(run(`INSERT INTO "GoalTaskRank"("tenantId","targetId","taskId",rank) VALUES('x','g','t',1)`),/ARCHIVED/);
 await assert.rejects(run(`UPDATE "ClubStrategy" SET lifecycle='Abgeschlossen'`),/OPEN_CHILDREN/);
 const unlock=`SELECT set_config('sce.reopen','Task:t',true),set_config('sce.actor','u',true);`;
 await assert.rejects(run(unlock+reopen),/ARCHIVED/);
 await run(unlock+`SELECT set_config('sce.reason','Test',true);`+reopen+'; SET CONSTRAINTS sce_dev_journal IMMEDIATE');
 assert.equal((await db.query(`SELECT * FROM "AuditLog" WHERE action='REOPENED' AND "actorUserId"='u' AND "entityType"='Task' AND "entityId"='t' AND "afterJson"->>'reason'='Test'`)).rows.length,1);
 await run(`UPDATE "Task" SET status='DONE';`+goal);
 await assert.rejects(run(unlock+`SELECT set_config('sce.reason','Test',true);`+reopen),/ARCHIVED_PARENT/);
 await assert.rejects(run(`INSERT INTO "TargetDocumentReference"("tenantId","targetId") VALUES('x','g')`),/ARCHIVED/);
 await assert.rejects(run(`DELETE FROM "ClubStrategyFocusTarget" WHERE "targetId"='g'`),/ARCHIVED/);
 await assert.rejects(run(`UPDATE "Target" SET title='changed' WHERE id='g'`),/ARCHIVED/);
 await assert.rejects(run('DELETE FROM "AuditLog"'),/IMMUTABLE/);
 await run(`ALTER TABLE "AuditLog" ADD CHECK(action!='CLOSED' OR "entityId"!='s')`);
 await assert.rejects(run(`UPDATE "ClubStrategy" SET lifecycle='Abgeschlossen'`),/check constraint/);
 assert.equal((await db.query('SELECT lifecycle FROM "ClubStrategy"')).rows[0].lifecycle,'Aktiv');
 await db.close();console.log('PASS');
})().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
