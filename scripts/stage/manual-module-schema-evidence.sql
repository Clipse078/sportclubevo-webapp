-- Read-only schema evidence for the seven specific 24/25 Dec migrations.
-- Never reads table rows, role data, sponsor documents or case text.
WITH wanted(name) AS (VALUES ('TenantModuleSender'),('SponsorPrivateDocument'),('ClubOperation'),('DisciplineRevision'),('OperationTemplate'),('OrgWebsiteReview'),('DisciplineCategories')),
rel AS (SELECT c.* FROM pg_catalog.pg_class c JOIN wanted w ON w.name=c.relname WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p'))
SELECT w.name, CASE WHEN r.oid IS NULL THEN NULL ELSE jsonb_build_object(
 'kind',r.relkind::text,'persistence',r.relpersistence::text,'rls',r.relrowsecurity,'forceRls',r.relforcerowsecurity,
 'options',r.reloptions,'partition',r.relispartition,
 'columns',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid),'generated',a.attgenerated::text,'identity',a.attidentity::text) ORDER BY a.attnum),'[]') FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',c.conname,'definition',pg_get_constraintdef(c.oid),'valid',c.convalidated,'defer',c.condeferrable,'initiallyDeferred',c.condeferred) ORDER BY c.conname),'[]') FROM pg_catalog.pg_constraint c WHERE c.conrelid=r.oid),
 'indexes',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',i.indexrelid::regclass::text,'definition',pg_get_indexdef(i.indexrelid),'valid',i.indisvalid AND i.indisready) ORDER BY i.indexrelid::regclass::text),'[]') FROM pg_catalog.pg_index i WHERE i.indrelid=r.oid),
 'triggers',(SELECT coalesce(jsonb_agg(pg_get_triggerdef(t.oid) ORDER BY t.tgname),'[]') FROM pg_catalog.pg_trigger t WHERE t.tgrelid=r.oid AND NOT t.tgisinternal),
 'policies',(SELECT coalesce(jsonb_agg(p.polname ORDER BY p.polname),'[]') FROM pg_catalog.pg_policy p WHERE p.polrelid=r.oid),
 'rules',(SELECT coalesce(jsonb_agg(pg_get_ruledef(x.oid) ORDER BY x.rulename),'[]') FROM pg_catalog.pg_rewrite x WHERE x.ev_class=r.oid)
) END AS definition FROM wanted w LEFT JOIN rel r ON r.relname=w.name ORDER BY w.name;
