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
  INSERT INTO "OperationTemplate"(tenant,id,version,actor,definition)
  VALUES
  ('sce-stage-fca','d2d0e3b4-61ea-4d23-8716-fe4da7f02530',1,admin_id,
  '{"title":"Test · Material für Training","instructions":"Bedarf beschreiben und unten den Lagerartikel für die Ausgabe auswählen.","archived":false,"fields":[{"label":"Trainingsdatum","type":"date","required":true,"options":[]},{"label":"Teilnehmende","type":"number","required":true,"options":[]},{"label":"Einsatzort","type":"choice","required":true,"options":["Halle","Aussenanlage"]}]}'),
  ('sce-stage-fca','d2d0e3b4-61ea-4d23-8716-fe4da7f02531',1,admin_id,
  '{"title":"Test · Veranstaltung","instructions":"Interne Prüfung eines fiktiven Vereinsanlasses.","archived":false,"fields":[{"label":"Anlass","type":"text","required":true,"options":[]},{"label":"Termin","type":"date","required":true,"options":[]},{"label":"Raum geprüft","type":"check","required":true,"options":[]}]}'),
  ('sce-stage-fca','d2d0e3b4-61ea-4d23-8716-fe4da7f02532',1,admin_id,
  '{"title":"Test · Reparaturbedarf","instructions":"Keine personenbezogenen Angaben eintragen.","archived":false,"fields":[{"label":"Standort","type":"text","required":true,"options":[]},{"label":"Beschreibung","type":"text","required":true,"options":[]},{"label":"Priorität","type":"choice","required":true,"options":["Normal","Dringend"]}]}')
  ON CONFLICT DO NOTHING;
END $seed$;
