import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export type FamilyEdge = { childId:string; parentId:string; childName:string; parentName:string; parentEmail:string|null; parentPhone:string|null; childImage:string|null; parentImage:string|null; imported:boolean };
export type DirectoryFamilyChild = Pick<FamilyEdge,"parentId"|"childName">;
type FamilyReadDb = Pick<Prisma.TransactionClient,"$queryRaw">;

const MAX_PARENT_PAGE = 100;

// Resolve candidates against the whole active tenant before restricting a display
// window. Otherwise a parent outside that window could hide a duplicate contact.
// Read-only navigation, not consent, payer authority, account access or sending.
export function familyEdgeScope(tenantId:string, today:string) {
  return Prisma.sql`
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
      SELECT DISTINCT l."personId" AS child, CASE WHEN trim(g->>'email') LIKE '%@%.%' THEN lower(trim(g->>'email'))
        ELSE 'tel:'||regexp_replace(g->>'phone','[^0-9]','','g') END AS contact
      FROM latest l CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(l.contacts)='array' THEN l.contacts ELSE '[]'::jsonb END
      ) g WHERE trim(g->>'email') LIKE '%@%.%' OR (coalesce(trim(g->>'email'),'')='' AND length(regexp_replace(g->>'phone','[^0-9]','','g')) BETWEEN 7 AND 15)
    ), people AS (
      SELECT id, lower(trim(email)) AS contact FROM "Person" WHERE "tenantId"=${tenantId} AND "isActive" AND email IS NOT NULL
      UNION ALL
      SELECT id,'tel:'||regexp_replace(phone,'[^0-9]','','g') FROM "Person" WHERE "tenantId"=${tenantId} AND "isActive" AND phone IS NOT NULL
    ), candidates AS (
      SELECT m.child, m.contact, p.id AS parent,
        (p.id LIKE 'csv-consent-contact-%' OR p.id LIKE 'csv-consent-parent-%') AS placeholder,
        rank() OVER (PARTITION BY m.child,m.contact,
          (p.id LIKE 'csv-consent-contact-%' OR p.id LIKE 'csv-consent-parent-%')
          ORDER BY CASE WHEN a.id IS NOT NULL THEN 0 ELSE 1 END) AS priority
      FROM mailboxes m JOIN people p ON p.contact=m.contact AND p.id<>m.child
      LEFT JOIN "GuardianRelationship" a ON a."tenantId"=${tenantId} AND a."childPersonId"=m.child AND a."guardianPersonId"=p.id
      WHERE NOT EXISTS (SELECT 1 FROM children other WHERE other.id=p.id)
    ), edges AS (
      SELECT child,min(parent) AS parent FROM candidates WHERE priority=1 GROUP BY child,contact,placeholder HAVING count(*)=1
      UNION
      SELECT "childPersonId","guardianPersonId" FROM "GuardianRelationship" WHERE "tenantId"=${tenantId}
    )`;
}

export async function familyEdges(tenantId:string, today:string, focus:string|null = null, db:FamilyReadDb = prisma) {
  return db.$queryRaw<FamilyEdge[]>(Prisma.sql`
    ${familyEdgeScope(tenantId,today)}
    SELECT c.id AS "childId", p.id AS "parentId", p.email AS "parentEmail",p.phone AS "parentPhone",
      coalesce(nullif(trim(c."displayName"),''),trim(concat_ws(' ',c."firstName",c."lastName"))) AS "childName",
      coalesce(nullif(trim(p."displayName"),''),trim(concat_ws(' ',p."firstName",p."lastName"))) AS "parentName",
      c."imageUrl" AS "childImage",p."imageUrl" AS "parentImage", a.id IS NULL AS imported
    FROM edges e JOIN children c ON c.id=e.child JOIN "Person" p ON p.id=e.parent AND p."tenantId"=${tenantId} AND p."isActive"
    LEFT JOIN "GuardianRelationship" a ON a."tenantId"=${tenantId} AND a."childPersonId"=c.id AND a."guardianPersonId"=p.id
    WHERE ${focus}::text IS NULL OR c.id=${focus} OR p.id=${focus}
    ORDER BY "childName","parentName"
  `);
}

/** The directory needs only names associated with a parent, not telephone,
 * mailbox, photo, detailed source flags or the other profile identity.
 * Callers must separately authorize PEOPLE_CONTACT_VIEW for this tenant.
 * A future server directory window may pass its bounded parent ID set; omitting
 * the argument preserves whole-directory search until that UI is paginated.
 */
export async function familyDirectoryChildren(
  tenantId:string, today:string, parentIds?:readonly string[], db:FamilyReadDb = prisma,
):Promise<DirectoryFamilyChild[]> {
  if (parentIds !== undefined && (!Array.isArray(parentIds) || parentIds.length > MAX_PARENT_PAGE ||
      parentIds.some(id => typeof id !== "string" || !id.trim() || id.length > 180))) {
    throw new Error("Invalid family directory page");
  }
  if (parentIds?.length === 0) return [];
  const parentWindow = parentIds === undefined ? Prisma.empty
    : Prisma.sql`WHERE p.id IN (${Prisma.join([...new Set(parentIds)])})`;
  const rows = await db.$queryRaw<DirectoryFamilyChild[]>(Prisma.sql`
    ${familyEdgeScope(tenantId,today)}
    SELECT p.id AS "parentId",
      coalesce(nullif(trim(c."displayName"),''),trim(concat_ws(' ',c."firstName",c."lastName"))) AS "childName"
    FROM edges e JOIN children c ON c.id=e.child JOIN "Person" p ON p.id=e.parent AND p."tenantId"=${tenantId} AND p."isActive"
    ${parentWindow}
    ORDER BY "childName",coalesce(nullif(trim(p."displayName"),''),trim(concat_ws(' ',p."firstName",p."lastName"))),c.id,p.id
  `);
  // Explicit output projection also prevents unexpected query/client fields escaping.
  return rows.map(({parentId,childName}) => ({parentId,childName}));
}
