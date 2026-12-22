import { prisma } from "@/lib/db/prisma";

export type FamilyEdge = { childId:string; parentId:string; childName:string; parentName:string; parentEmail:string|null; childImage:string|null; parentImage:string|null; imported:boolean };

// Read-only navigation. Never use these projections for consent, account access or sending.
export async function familyEdges(tenantId:string, today:string, focus:string|null = null) {
  return prisma.$queryRaw<FamilyEdge[]>`
    WITH children AS (
      SELECT id, "firstName", "lastName", "displayName", "imageUrl" FROM "Person"
      WHERE "tenantId"=${tenantId} AND "isActive"
        AND "dateOfBirth"::date <= ${today}::date
        AND "dateOfBirth"::date > (${today}::date - interval '18 years')::date
    ), latest AS (
      SELECT DISTINCT ON (s."personId",s.source,s."sourceRecordKind") s."personId",s."contactJson"->'guardians' AS contacts
      FROM "PersonImportContactSnapshot" s JOIN children c ON c.id=s."personId"
      WHERE s."tenantId"=${tenantId}
      ORDER BY s."personId",s.source,s."sourceRecordKind",s."createdAt" DESC,s.id DESC
    ), mailboxes AS (
      SELECT DISTINCT l."personId" AS child, lower(trim(g->>'email')) AS email
      FROM latest l CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(l.contacts)='array' THEN l.contacts ELSE '[]'::jsonb END
      ) g WHERE g->>'email' LIKE '%@%.%'
    ), candidates AS (
      SELECT m.child, m.email, p.id AS parent,
        rank() OVER (PARTITION BY m.child,m.email ORDER BY
          CASE WHEN a.id IS NOT NULL THEN 0 WHEN p.id LIKE 'csv-consent-contact-%' OR p.id LIKE 'csv-consent-parent-%' THEN 1 ELSE 2 END) AS priority
      FROM mailboxes m JOIN "Person" p ON p."tenantId"=${tenantId} AND p."isActive"
        AND lower(trim(p.email))=m.email AND p.id<>m.child
      LEFT JOIN "GuardianRelationship" a ON a."tenantId"=${tenantId} AND a."childPersonId"=m.child AND a."guardianPersonId"=p.id
      WHERE NOT EXISTS (SELECT 1 FROM children other WHERE other.id=p.id)
    ), edges AS (
      SELECT child,min(parent) AS parent FROM candidates WHERE priority=1 GROUP BY child,email HAVING count(*)=1
      UNION
      SELECT "childPersonId","guardianPersonId" FROM "GuardianRelationship" WHERE "tenantId"=${tenantId}
    )
    SELECT c.id AS "childId", p.id AS "parentId", p.email AS "parentEmail",
      coalesce(nullif(trim(c."displayName"),''),trim(concat_ws(' ',c."firstName",c."lastName"))) AS "childName",
      coalesce(nullif(trim(p."displayName"),''),trim(concat_ws(' ',p."firstName",p."lastName"))) AS "parentName",
      c."imageUrl" AS "childImage",p."imageUrl" AS "parentImage", a.id IS NULL AS imported
    FROM edges e JOIN children c ON c.id=e.child JOIN "Person" p ON p.id=e.parent AND p."tenantId"=${tenantId} AND p."isActive"
    LEFT JOIN "GuardianRelationship" a ON a."tenantId"=${tenantId} AND a."childPersonId"=c.id AND a."guardianPersonId"=p.id
    WHERE ${focus}::text IS NULL OR c.id=${focus} OR p.id=${focus}
    ORDER BY "childName","parentName"
  `;
}
