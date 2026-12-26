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
  -- Unsubmitted, unacknowledged drafts. Never simulate a review or assign new permissions.
  WITH selections(id,template,answers,note) AS (VALUES
    ('demo-request-01','d2d0e3b4-61ea-4d23-8716-fe4da7f02530'::uuid,
      jsonb_build_array((current_date+14)::text,'18','Halle'),'Beispiel · Für die Übung werden acht Trainingsbälle benötigt. Artikel und Team im Entwurf wählen.'),
    ('demo-request-02','d2d0e3b4-61ea-4d23-8716-fe4da7f02531'::uuid,
      '[]'::jsonb,'Beispiel · Hallentag vorbereiten und Raumbelegung prüfen.'),
    ('demo-request-03','d2d0e3b4-61ea-4d23-8716-fe4da7f02532'::uuid,
      jsonb_build_array('Halle A','Netz am mobilen Tor ersetzen','Normal'),'Beispiel · Reparatur in der Trainingspause einplanen.')
  )
  INSERT INTO "ClubOperation"(tenant,id,kind,revision,actor,action,body)
  SELECT 'sce-stage-fca',s.id,'request',1,admin_id,'Testentwurf angelegt',
    jsonb_build_object('title',t.definition->>'title','category','Testformular','sample',true,
      'owner',admin_id,'reviewer','','state','draft','reason','','note',s.note,
      'sheet',jsonb_build_object('template',jsonb_build_object('id',t.id,'version',t.version,'definition',t.definition),
        'answers',s.answers))
  FROM selections s JOIN "OperationTemplate" t ON t.tenant='sce-stage-fca' AND t.id=s.template AND t.version=1
  WHERE t.definition->>'title' LIKE 'Test · %'
    AND NOT EXISTS(SELECT 1 FROM "OperationTemplate" newer WHERE newer.tenant=t.tenant AND newer.id=t.id AND newer.version>1)
    AND NOT EXISTS(SELECT 1 FROM "ClubOperation" c WHERE c.tenant=t.tenant AND c.kind='request' AND c.id=s.id)
  ON CONFLICT DO NOTHING;
END $seed$;
