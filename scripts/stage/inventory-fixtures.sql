DO $seed$
DECLARE admin_id text;
BEGIN
  IF current_database() <> 'sce_acceptance' OR NOT EXISTS (
    SELECT 1 FROM "Tenant" WHERE id='sce-stage-fca' AND key='fc-allschwil-stage' AND status='ACTIVE'
  ) THEN RAISE EXCEPTION 'STAGE only'; END IF;
  SELECT DISTINCT u.id INTO STRICT admin_id
    FROM "User" u JOIN "TenantMembership" m ON m."userId"=u.id
    JOIN "UserRole" a ON a."userId"=u.id AND a."tenantId"=m."tenantId"
    JOIN "Role" r ON r.id=a."roleId" AND r."tenantId"=m."tenantId"
    JOIN "RolePermission" rp ON rp."roleId"=r.id
    JOIN "Permission" p ON p.id=rp."permissionId"
    WHERE m."tenantId"='sce-stage-fca' AND u."isActive" AND m."isActive"
      AND r.scope='TENANT' AND NOT r."isArchived" AND NOT r."isTemplate"
      AND a."orgUnitId" IS NULL AND a."scopeMode" IS NULL
      AND p.scope='TENANT' AND p.key='users.manage_memberships'
      AND NOT EXISTS (
        SELECT 1 FROM "UserPermissionOverride" denied
        WHERE denied."tenantId"=m."tenantId" AND denied."userId"=u.id
          AND denied."permissionId"=p.id AND denied.effect='DENY' AND p."grantableByAdmin"
      );
  WITH samples(id,title,variant,category,location,total,minimum,repair) AS (VALUES
    ('demo-inv-01','Trainingsbälle','Grösse 4','Bälle','Halle A',24,8,0),
    ('demo-inv-02','Trainingsbälle','Grösse 5','Bälle','Halle B',5,6,0),
    ('demo-inv-03','Markierwesten','Orange · M','Bekleidung','Lager Nord',40,10,0),
    ('demo-inv-04','Markierwesten','Blau · S','Bekleidung','Lager Nord',22,8,0),
    ('demo-inv-05','Mobile Tore','Klein','Ausrüstung','Halle A',6,2,2),
    ('demo-inv-06','Ballpumpen','Handpumpe','Zubehör','Lager Süd',4,3,1),
    ('demo-inv-07','Stoppuhren','Digital','Zeitmessung','Halle C',12,4,0),
    ('demo-inv-08','Absperrbänder','25 m','Veranstaltungen','Lager Süd',9,2,0),
    ('demo-inv-09','Faltpavillon','3 × 3 m','Veranstaltungen','Lager Süd',2,1,0)
  )
  INSERT INTO "ClubOperation"(tenant,kind,id,revision,actor,action,body)
    SELECT 'sce-stage-fca','stock',s.id,1,admin_id,'Testbestand erfasst',
      jsonb_build_object('sample',true,'title',s.title,'category',s.category,'variant',s.variant,
        'location',s.location,'minimum',s.minimum,'detail','','archived',false,'note','Fiktiver Testbestand',
        'stock',jsonb_build_object('total',s.total,'repair',s.repair,'loans','{}'::jsonb))
    FROM samples s WHERE NOT EXISTS (
      SELECT 1 FROM "ClubOperation" c WHERE c.tenant='sce-stage-fca' AND c.kind='stock' AND c.id=s.id
    ) ON CONFLICT DO NOTHING;
END $seed$;
