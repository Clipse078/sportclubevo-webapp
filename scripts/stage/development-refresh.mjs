// Snapshot inputs contain exclusively closed enums and local ordinal references.
// No network I/O. Operator must prove both endpoint identities independently.
const tenant = 'sce-stage-fca';
const prefix = 'sce-refresh-dev-v1-';
const enums = {
  priority: ['LOW','NORMAL','HIGH','URGENT'],
  lifecycle: [null,'Geplant','Aktiv','Pausiert','Abgeschlossen'],
  category: ['SPORTLICHE_ENTWICKLUNG','MITGLIEDERWACHSTUM','FINANZEN','AUSBILDUNG','MEDIEN_SOZIALES','GOVERNANCE'],
  targetStatus: ['DRAFT','ACTIVE','PAUSED','COMPLETED','CANCELLED'],
  period: ['SEASON','QUARTER','YEAR','CUSTOM'],
  meetingStatus: ['PLANNED','COMPLETED','CANCELLED'],
  taskStatus: ['OPEN','IN_PROGRESS','WAITING','DONE','CANCELLED'],
};
const check = (ok) => { if (!ok) throw new Error('Invalid anonymous development snapshot'); };
const fields = (o, names) => check(o && typeof o === 'object' && Object.keys(o).sort().join(',') === names.sort().join(','));
const valid = (key, v) => check(enums[key].includes(v));
function validate(s) {
  fields(s, ['strategies','targets','meetings','tasks','links']);
  for (const [key, cap] of Object.entries({ strategies:1000, targets:1000, meetings:1000, tasks:2000, links:5000 })) {
    check(Array.isArray(s[key]) && s[key].length <= cap);
    if (key !== 'links') s[key].forEach((r,i) => check(r?.n === i+1));
  }
  for (const r of s.strategies) { fields(r,['n','priority','lifecycle']); valid('priority',r.priority); valid('lifecycle',r.lifecycle); }
  for (const r of s.targets) { fields(r,['n','category','status','period','priority']); valid('category',r.category); valid('targetStatus',r.status); valid('period',r.period); valid('priority',r.priority); }
  for (const r of s.meetings) { fields(r,['n','status']); valid('meetingStatus',r.status); }
  const ref = (v,k) => Number.isInteger(v) && v >= 1 && v <= s[k].length;
  for (const r of s.tasks) { fields(r,['n','status','priority','target','meeting']); valid('taskStatus',r.status); valid('priority',r.priority); check((r.target === null || ref(r.target,'targets')) && (r.meeting === null || ref(r.meeting,'meetings')) && (r.target === null || r.meeting === null)); }
  const pairs = new Set(); const positions = new Set();
  for (const r of s.links) { fields(r,['strategy','target','position']); check(ref(r.strategy,'strategies') && ref(r.target,'targets') && Number.isInteger(r.position) && r.position >= 1 && r.position <= 1000); const pair=`${r.strategy}:${r.target}`; const pos=`${r.strategy}:${r.position}`; check(!pairs.has(pair) && !positions.has(pos)); pairs.add(pair); positions.add(pos); }
}
const literal = (v) => v === null ? 'NULL' : Number.isInteger(v) ? String(v) : `'${v.replaceAll("'","''")}'`;
const ident = (kind,n) => prefix+kind+'-'+String(n).padStart(4,'0');
const title = (kind,n) => `STAGE · ${kind} ${String(n).padStart(3,'0')}`;
const guard = `DO $refresh$ BEGIN
 IF current_database() <> 'sce_acceptance' OR current_schema() <> 'public'
 OR NOT EXISTS (SELECT 1 FROM public."Tenant" WHERE id='sce-stage-fca' AND key='fc-allschwil-stage' AND status='ACTIVE')
 OR EXISTS (SELECT 1 FROM public."Tenant" WHERE status='ACTIVE' AND (id,key) NOT IN (
 ('sce-stage-fca','fc-allschwil-stage'),('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha'),
 ('sce-acceptance-tenant-beta','sce-acceptance-club-beta'),('sce-acceptance-tenant-attention','sce-acceptance-club-attention')))
 THEN RAISE EXCEPTION 'Wrong isolated STAGE refresh identity'; END IF;
 END $refresh$`;
// One atomic, bounded transaction. Never rerun changed snapshots under this
// namespace: a prior ID is an explicit stop, not an overwrite or silent skip.
export function developmentRefreshPlan(s, { date = '2026-12-27' } = {}) {
  validate(s); check(/^\d{4}-\d{2}-\d{2}$/.test(date));
  const shifted = (days) => { const d = new Date(`${date}T18:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString(); };
  const plan = ["SET LOCAL lock_timeout = '3s'", "SET LOCAL statement_timeout = '15s'", 'SET LOCAL search_path = public, pg_catalog', guard,
    'LOCK TABLE public."ClubStrategy", public."Target", public."Meeting", public."Task", public."ClubStrategyFocusTarget" IN SHARE ROW EXCLUSIVE MODE',
    `DO $refresh$ BEGIN IF ${['ClubStrategy','Target','Meeting','Task','ClubStrategyFocusTarget'].map(t=>`EXISTS (SELECT 1 FROM public."${t}" WHERE id LIKE '${prefix}%')`).join(' OR ')} THEN RAISE EXCEPTION 'Refresh namespace already in use'; END IF; END $refresh$`];
  const add = (table, cols, rows) => { if(rows.length) plan.push(`INSERT INTO public."${table}" (${cols.map(c=>`"${c}"`).join(',')}) VALUES ${rows.map(r=>'('+r.map(literal).join(',')+',clock_timestamp())').join(',')}`); };
  add('ClubStrategy',['id','tenantId','title','priority','lifecycle','updatedAt'],s.strategies.map(r=>[ident('strategy',r.n),tenant,title('Strategie',r.n),r.priority,r.lifecycle]));
  add('Target',['id','tenantId','title','category','status','period','priority','updatedAt'],s.targets.map(r=>[ident('goal',r.n),tenant,title('Ziel',r.n),r.category,r.status,r.period,r.priority]));
  add('Meeting',['id','tenantId','slug','title','status','meetingDate','updatedAt'],s.meetings.map(r=>[ident('meeting',r.n),tenant,ident('meeting',r.n),title('Sitzung',r.n),r.status, shifted(r.status==='PLANNED'?r.n:-r.n)]));
  add('Task',['id','tenantId','title','status','priority','contextType','contextId','dueAt','completedAt','updatedAt'],s.tasks.map(r=>[ident('task',r.n),tenant,title('Aufgabe',r.n),r.status,r.priority,r.target?'TARGET':r.meeting?'MEETING':null,r.target?ident('goal',r.target):r.meeting?ident('meeting',r.meeting):null,shifted((r.n%11)-5),r.status==='DONE'?shifted(-r.n):null]));
  add('ClubStrategyFocusTarget',['id','tenantId','clubStrategyId','targetId','sortOrder','createdAt'],s.links.map((r,i)=>[ident('link',i+1),tenant,ident('strategy',r.strategy),ident('goal',r.target),r.position]));
  plan.push(guard);
  plan.push(`DO $refresh$ BEGIN IF NOT (${Object.entries({ClubStrategy:s.strategies,Target:s.targets,Meeting:s.meetings,Task:s.tasks,ClubStrategyFocusTarget:s.links}).map(([t,rows])=>`(SELECT count(*) = ${rows.length} FROM public."${t}" WHERE "tenantId"='${tenant}' AND id LIKE '${prefix}%')`).join(' AND ')}) THEN RAISE EXCEPTION 'Refresh postflight mismatch'; END IF; END $refresh$`);
  plan.push(`SELECT ${Object.entries({ClubStrategy:s.strategies,Target:s.targets,Meeting:s.meetings,Task:s.tasks,ClubStrategyFocusTarget:s.links}).map(([t,rows])=>`(SELECT count(*) = ${rows.length} FROM public."${t}" WHERE "tenantId"='${tenant}' AND id LIKE '${prefix}%') AS "${t}"`).join(',')}`);
  return plan;
}
