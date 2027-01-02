import { Prisma } from "@prisma/client";
import type { DirectoryRowSource } from "./queries";
import { familyEdgeScope, type DirectoryFamilyChild } from "./family-edges";
import { DIRECTORY_STAFF_FUNCTION_KEYS, PERSON_FUNCTIONS } from "./functions";
import { DIRECTORY_PAGE_SIZE, DIRECTORY_ROLE_FUNCTIONS, parseDirectoryFilter, type DirectoryFilter } from "./directory-window";

type DirectorySqlDb = Pick<Prisma.TransactionClient, "$queryRaw">;
type MembershipSource = DirectoryRowSource["personMemberships"][number];
export type DirectoryPageSource = Omit<DirectoryRowSource,"personMemberships"> & {
  personMemberships: (Omit<MembershipSource,"startsAt"|"endsAt"> & {startsAt:string;endsAt:string|null})[];
};
export type DirectoryPageSelection = {
  ids:string[]; family:DirectoryFamilyChild[]; details:DirectoryPageSource[];
  page:number; pages:number; total:number; allCount:number; statusCount:number; assignedCount:number;
};

// JavaScript String.trim() whitespace, kept explicitly in sync with the canonical
// clubLabels external-team predicate. SQL whitespace classes depend on locale.
const JS_TRIM = "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

/**
 * For structured filters, select/count the entire authorized matching population
 * in PostgreSQL, then project the exact page in the same SQL snapshot. This
 * avoids a second relation fan-out and a transaction round trip; no shared cache.
 * Never query imported contact relations without the independent contact grant.
 * Free-text stays on the existing canonical JavaScript matcher until equivalent
 * Unicode case-folding and all derived badge search labels are proven in SQL.
 */
export async function selectStructuredDirectoryPage(
  db:DirectorySqlDb, tenantId:string, day:string, includeContact:boolean, input:DirectoryFilter,
):Promise<DirectoryPageSelection> {
  if (!tenantId) throw Error("Tenant required");
  const filter=parseDirectoryFilter(input);
  if (filter.query) throw Error("Structured directory window does not accept text search");
  const roleKeys=DIRECTORY_ROLE_FUNCTIONS[filter.role]??[];
  const roleMatch=roleKeys.length ? Prisma.sql`a."functionKey" IN (${Prisma.join(roleKeys)})` : Prisma.sql`FALSE`;
  const staffCases=Prisma.join(Object.entries(DIRECTORY_STAFF_FUNCTION_KEYS).map(([role,key])=>Prisma.sql`WHEN ${role} THEN ${key}`)," ");
  const familyPrefix=includeContact ? Prisma.sql`
    ${familyEdgeScope(tenantId,day)},
    family_links AS (
      SELECT p.id AS "parentId", c.id AS "childId",
        coalesce(nullif(trim(c."displayName"),''),trim(concat_ws(' ',c."firstName",c."lastName"))) AS "childName",
        coalesce(nullif(trim(p."displayName"),''),trim(concat_ws(' ',p."firstName",p."lastName"))) AS "parentName"
      FROM edges e JOIN children c ON c.id=e.child
      JOIN "Person" p ON p.id=e.parent AND p."tenantId"=${tenantId} AND p."isActive"
    ),` : Prisma.sql`WITH family_links AS (
      SELECT NULL::text AS "parentId", NULL::text AS "childId", NULL::text AS "childName", NULL::text AS "parentName" WHERE FALSE
    ),`;
  const rolePredicate = filter.role==="alle" ? Prisma.sql`TRUE`
    : filter.role==="ohne_zuordnung" ? Prisma.sql`"isActive" AND NOT assigned`
    : filter.role==="trainer_staff" ? Prisma.sql`trainer OR role_match`
    : filter.role==="spieler" ? Prisma.sql`player OR role_match`
    : filter.role==="mitglieder" ? Prisma.sql`member`
    : filter.role==="funktionen" ? Prisma.sql`functionary`
    : Prisma.sql`role_match`;
  const result=await db.$queryRaw<DirectoryPageSelection[]>(Prisma.sql`
    ${familyPrefix}
    scoped_people AS (
      SELECT p.id,p."lastName",p."firstName",p."isActive",p."isPlayer",p."isTrainer",
        (p."isReferee" OR p."isFunctionary" OR cardinality(p."customFunctions")>0) AS functionary,
        CASE WHEN jsonb_typeof(p."footballJson"->'externalTeams')='array' THEN
          EXISTS (SELECT 1 FROM jsonb_array_elements(p."footballJson"->'externalTeams') AS ext(value)
            WHERE jsonb_typeof(ext.value)='string' AND btrim(ext.value#>>'{}',${JS_TRIM})<>'')
          ELSE FALSE END AS has_external
      FROM "Person" p WHERE p."tenantId"=${tenantId}
    ),
    current_teams AS (
      SELECT ts.id,ts."teamId",ts."seasonId" FROM "TeamSeason" ts
      JOIN "Team" t ON t.id=ts."teamId" AND t."tenantId"=${tenantId} AND t."isActive"
      JOIN "Season" s ON s.id=ts."seasonId" AND s."isActive"
      WHERE ts.status='ACTIVE'
    ),
    scoped_assignments AS (
      SELECT a."personId",a."functionKey",a."teamId",a."orgUnitId",a.id,a."seasonId",'assignment'::text AS source,NULL::text AS staff_role
      FROM "PersonAssignment" a JOIN scoped_people p ON p.id=a."personId"
      JOIN "OrgUnit" o ON o.id=a."orgUnitId" AND (o."tenantId"=${tenantId} OR o."tenantId" IS NULL)
      LEFT JOIN "Team" t ON t.id=a."teamId"
      LEFT JOIN "Season" s ON s.id=a."seasonId"
      WHERE a."tenantId"=${tenantId} AND a.status='ACTIVE' AND (a."seasonId" IS NULL OR s."isActive")
        AND (a."teamId" IS NULL OR (t.id IS NOT NULL AND (t."tenantId"=${tenantId} OR t."tenantId" IS NULL)))
      UNION ALL
      SELECT m."personId",${PERSON_FUNCTIONS.PLAYER}::text,t."teamId",NULL::text,m.id,t."seasonId",'squad',NULL::text
      FROM "PlayerSquadMember" m JOIN scoped_people p ON p.id=m."personId" JOIN current_teams t ON t.id=m."teamSeasonId"
      WHERE m.status IN ('ACTIVE','INJURED','ABSENT')
      UNION ALL
      SELECT a."personId",(CASE a.role::text ${staffCases} END)::text,t."teamId",NULL::text,a.id,t."seasonId",'staff',a.role::text
      FROM "TeamStaffAssignment" a JOIN scoped_people p ON p.id=a."personId" JOIN current_teams t ON t.id=a."teamSeasonId"
    ),
    assignment_flags AS (
      SELECT a."personId",TRUE AS any_assignment,
        bool_or(${roleMatch}) AS role_match,
        bool_or(a."teamId"=${filter.teamId}) AS team_match,
        bool_or(a."orgUnitId"=${filter.orgUnitId}) AS unit_match
      FROM scoped_assignments a GROUP BY a."personId"
    ),
    scoped_members AS (
      SELECT m.id,m."personId",m."membershipType",m."categoryId",m."startsAt",m."endsAt",
        CASE WHEN m.id LIKE 'csv-membership-%' THEN m.notes ELSE NULL END AS notes
      FROM "PersonMembership" m JOIN scoped_people p ON p.id=m."personId"
      WHERE m."tenantId"=${tenantId} AND m.status='ACTIVE'
        AND m."startsAt"<${day}::date+interval '1 day' AND (m."endsAt" IS NULL OR m."endsAt">=${day}::date)
    ),
    current_members AS (SELECT DISTINCT "personId" FROM scoped_members),
    current_trainers AS (
      SELECT DISTINCT m."personId" FROM "TrainerTeamMember" m JOIN scoped_people p ON p.id=m."personId"
      JOIN current_teams t ON t.id=m."teamSeasonId" WHERE m.status='ACTIVE'
    ),
    family_parents AS (SELECT DISTINCT "parentId" FROM family_links),
    facts AS (
      SELECT p.id,p."lastName",p."firstName",p."isActive",
        p."isPlayer" AS player,p.functionary,
        (p."isTrainer" OR tr."personId" IS NOT NULL) AS trainer,
        m."personId" IS NOT NULL AS member,
        (p."isPlayer" OR p.functionary OR p.has_external OR m."personId" IS NOT NULL OR
          fp."parentId" IS NOT NULL OR coalesce(a.any_assignment,FALSE)) AS assigned,
        coalesce(a.role_match,FALSE) AS role_match,
        coalesce(a.team_match,FALSE) AS team_match,coalesce(a.unit_match,FALSE) AS unit_match
      FROM scoped_people p
      LEFT JOIN assignment_flags a ON a."personId"=p.id
      LEFT JOIN current_members m ON m."personId"=p.id
      LEFT JOIN current_trainers tr ON tr."personId"=p.id
      LEFT JOIN family_parents fp ON fp."parentId"=p.id
    ),
    counts AS (
      SELECT count(*)::int AS "allCount",count(*) FILTER(WHERE "isActive"=${filter.status==="active"})::int AS "statusCount",
        count(*) FILTER(WHERE "isActive"=${filter.status==="active"} AND assigned)::int AS "assignedCount"
      FROM facts
    ),
    matches AS (
      SELECT id,"lastName","firstName" FROM facts
      WHERE "isActive"=${filter.status==="active"} AND (${rolePredicate})
        AND (${!filter.teamId} OR team_match) AND (${!filter.orgUnitId} OR unit_match)
    ),
    match_count AS (SELECT count(*)::int AS total FROM matches),
    page_count AS (SELECT total,greatest(1,(total+${DIRECTORY_PAGE_SIZE-1})/${DIRECTORY_PAGE_SIZE})::int AS pages FROM match_count),
    bounds AS (SELECT total,pages,least(${filter.page}::int,pages-1)::int AS page FROM page_count),
    page_rows AS (
      SELECT id,"lastName","firstName" FROM matches ORDER BY "lastName","firstName",id
      OFFSET (SELECT page*${DIRECTORY_PAGE_SIZE} FROM bounds) LIMIT ${DIRECTORY_PAGE_SIZE}
    ),
    page_assignment_details AS (
      SELECT a."personId",a.id,a.source,a."functionKey",a.staff_role,
        CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('id',t.id,'name',t.name,'shortName',t."shortName") END AS team,
        CASE WHEN o.id IS NULL THEN NULL ELSE jsonb_build_object('id',o.id,'name',o.name) END AS unit,
        CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object('name',s.name) END AS season
      FROM scoped_assignments a JOIN page_rows b ON b.id=a."personId"
      LEFT JOIN "Team" t ON t.id=a."teamId" LEFT JOIN "OrgUnit" o ON o.id=a."orgUnitId"
      LEFT JOIN "Season" s ON s.id=a."seasonId"
    ),
    page_membership_details AS (
      SELECT m."personId",m.id,jsonb_build_object(
        'id',m.id,'membershipType',m."membershipType",'notes',m.notes,
        'startsAt',to_char(m."startsAt",'YYYY-MM-DD'),'endsAt',to_char(m."endsAt",'YYYY-MM-DD'),
        'category',CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('tenantId',c."tenantId",'name',c.name,'colorHex',c."colorHex") END
      ) AS detail
      FROM scoped_members m JOIN page_rows b ON b.id=m."personId"
      LEFT JOIN "MembershipCategory" c ON c.id=m."categoryId" AND c."tenantId"=${tenantId} AND c."legacyType"=m."membershipType"
    ),
    -- Aggregate bounded relations once, rather than re-scanning the page
    -- relation CTEs for each person and each assignment source.
    page_membership_groups AS (
      SELECT "personId",jsonb_agg(detail ORDER BY id) AS memberships
      FROM page_membership_details GROUP BY "personId"
    ),
    page_assignment_groups AS (
      SELECT "personId",
        jsonb_agg(jsonb_build_object('id',id,'functionKey',"functionKey",'status','ACTIVE','orgUnit',unit,'team',team,'season',season) ORDER BY id)
          FILTER (WHERE source='assignment') AS assignments,
        jsonb_agg(jsonb_build_object('id',id,'teamSeason',jsonb_build_object('team',team,'season',season)) ORDER BY id)
          FILTER (WHERE source='squad') AS squad,
        jsonb_agg(jsonb_build_object('id',id,'role',staff_role,'teamSeason',jsonb_build_object('team',team,'season',season)) ORDER BY id)
          FILTER (WHERE source='staff') AS staff
      FROM page_assignment_details GROUP BY "personId"
    ),
    -- The paired PostgreSQL plan repeatedly scanned the tenant Person index
    -- for every page row (782 rows x 40 loops). Materialize the exact bounded
    -- primary-key set once; even a tenant-index plan now scans it at most once.
    -- Do not select private contact payloads when contact access is absent.
    page_people AS MATERIALIZED (
      SELECT p.id,p."firstName",p."lastName",p."displayName",p."isActive",p."isPlayer",p."isTrainer",
        p."isFunctionary",p."isReferee",p."customFunctions",
        ${includeContact?Prisma.sql`p.email`:Prisma.sql`NULL::text AS email`},p."imageUrl",p."userId",
        p."footballJson"->'externalTeams' AS external_teams
      FROM "Person" p
      WHERE p."tenantId"=${tenantId} AND p.id=ANY(ARRAY(SELECT id FROM page_rows))
    ),
    page_details AS (
      SELECT b.id,b."lastName",b."firstName",jsonb_build_object(
        'id',p.id,'firstName',p."firstName",'lastName',p."lastName",'displayName',p."displayName",
        'isActive',p."isActive",'isPlayer',p."isPlayer",'isTrainer',p."isTrainer",
        'isFunctionary',p."isFunctionary",'isReferee',p."isReferee",'customFunctions',p."customFunctions",
        'email',${includeContact?Prisma.sql`p.email`:Prisma.sql`NULL::text`},'imageUrl',p."imageUrl",
        'userId',CASE WHEN p."userId" IS NULL THEN NULL ELSE 'linked' END,
        'footballJson',jsonb_build_object('externalTeams',p.external_teams),
        'personMemberships',coalesce(m.memberships,'[]'::jsonb),
        'trainerTeamMembers',CASE WHEN tr."personId" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('id','current')) ELSE '[]'::jsonb END,
        'personAssignments',coalesce(a.assignments,'[]'::jsonb),
        'playerSquadMembers',coalesce(a.squad,'[]'::jsonb),
        'staffAssignments',coalesce(a.staff,'[]'::jsonb)
      ) AS detail
      FROM page_rows b JOIN page_people p ON p.id=b.id
      LEFT JOIN page_membership_groups m ON m."personId"=p.id
      LEFT JOIN page_assignment_groups a ON a."personId"=p.id
      LEFT JOIN current_trainers tr ON tr."personId"=p.id
    )
    SELECT counts.*,bounds.*,
      ARRAY(SELECT id FROM page_rows ORDER BY "lastName","firstName",id) AS ids,
      coalesce((SELECT jsonb_agg(detail ORDER BY "lastName","firstName",id) FROM page_details),'[]'::jsonb) AS details,
      coalesce((SELECT jsonb_agg(jsonb_build_object('parentId',f."parentId",'childName',f."childName")
        ORDER BY f."childName",f."parentName",f."childId",f."parentId")
        FROM family_links f JOIN page_rows b ON b.id=f."parentId"),'[]'::jsonb) AS family
    FROM counts CROSS JOIN bounds
  `);
  const row=result[0];
  if (!row || !Array.isArray(row.ids) || row.ids.length>DIRECTORY_PAGE_SIZE || !Array.isArray(row.details) ||
    row.details.length!==row.ids.length || row.details.some((person,i)=>person.id!==row.ids[i])) throw Error("Invalid directory window");
  return {...row,family:includeContact?row.family.map(({parentId,childName})=>({parentId,childName})):[]};
}
