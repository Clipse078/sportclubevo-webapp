import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { operatorRoleKey } from "@/lib/permissions/workflow-role-prerequisites";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { reviewerLabels } from "../reviewer-labels";
import { standardCategories, canRead, type Report, type Ticket, type Summary } from "./workflow";

function reviewerScope(tenant:string) {
  const key = operatorRoleKey;
  return {
    isActive: true,
    tenantMemberships: { some: { tenantId: tenant, isActive: true, tenant: { status: "ACTIVE" } } },
    ...noTenantDenial(tenant,[key]),
    userRoles: {some:tenantRoleGrant(tenant,key)}
  } as const;
}

export async function caseContext() {
  const tenant = await requireActiveTenantId();
  const { user } = await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS, tenant);
  if (user.isImpersonating || (user.effectiveUserId && user.effectiveUserId !== user.id)) notFound();
  const [accounts, club] = await Promise.all([
    prisma.user.findMany({
      where: reviewerScope(tenant),
      select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" }
    }),
    prisma.tenant.findUnique({ where: { id: tenant }, select: { timezone: true } })
  ]);
  const reviewers = reviewerLabels(accounts.map(u => ({ id: u.id, name: [u.firstName, u.lastName].join(" ").trim() })));
  const eligible = reviewers.map(u => u.id);
  if (!eligible.includes(user.id)) notFound();
  let zone = club?.timezone || "UTC";
  try { new Intl.DateTimeFormat("de", { timeZone: zone }); } catch { zone = "UTC"; }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date());
  return { tenant, actor: user.id, eligible, reviewers, today, zone };
}
type Context = Awaited<ReturnType<typeof caseContext>>;

// Re-read only IDs, without memoized session permissions, at the end of the
// operation. Deny the response if the caller lost their role while reading.
export async function assertCurrentReviewers(ctx:Context, additional:string[]=[]){
  const ids=Array.from(new Set([ctx.actor,...additional]));
  const accounts=await prisma.user.findMany({
    where:{...reviewerScope(ctx.tenant),id:{in:ids}},select:{id:true}
  });
  const active=new Set(accounts.map(a=>a.id));
  if(!ids.every(id=>active.has(id)))notFound();
}

// The ACL on the current revision governs the entire case, including earlier entries.
export async function summaries(ctx:Context) {
  const {tenant,actor,today}=ctx;
  const rows=await prisma.$queryRaw<Summary[]>`
    SELECT r.id::text AS id, body->>'title' AS title, body->>'owner' AS owner,
      body->>'state' AS state, body->>'occurred' AS occurred, body->>'category' AS category,
      (body->>'sample')::boolean AS sample, coalesce((body->>'urgent')::boolean,false) AS urgent, m.pending, m.mine,
      coalesce(m.mine_due,'') AS "mineDue",
      CASE WHEN r.body->>'owner'=${actor} OR r.body->>'creator'=${actor}
        THEN coalesce(m.review_due,'') ELSE '' END AS "reviewDue",
      CASE WHEN r.body->>'owner'=${actor} OR r.body->>'creator'=${actor}
        THEN m.awaiting ELSE 0 END AS awaiting,
      CASE WHEN body->>'state' IN ('new','active')
        THEN coalesce(least(CASE WHEN body->>'due' >= ${today}::text THEN body->>'due' END,m.next_due),'')
        ELSE '' END AS "nextDue",
      CASE WHEN body->>'state' IN ('new','active')
        THEN coalesce(least(nullif(body->>'due',''),m.due),'') ELSE '' END AS due
    FROM (
      SELECT DISTINCT ON (id) id,body,changed FROM "DisciplineRevision"
      WHERE tenant=${tenant} ORDER BY id,revision DESC
    ) r
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS pending, min(task_due) AS due,
        min(task_due) FILTER (WHERE task_due >= ${today}::text) AS next_due,
        count(*) FILTER (WHERE review)::int AS awaiting,
        min(task_due) FILTER (WHERE review) AS review_due,
        count(*) FILTER (WHERE mine)::int AS mine,
        min(task_due) FILTER (WHERE mine) AS mine_due
      FROM (
        SELECT item->>'due' AS task_due, item->'feedback' IS NOT NULL AS review,
          item->'feedback' IS NULL AND coalesce(nullif(item->>'responsible',''),r.body->>'owner')=${actor} AS mine
        FROM jsonb_array_elements(r.body->'measures') item WHERE item->>'done'='false'
      ) tasks
    ) m
    WHERE (r.body->'readers') @> jsonb_build_array(${actor}::text)
    ORDER BY r.changed DESC, r.id`;
  await assertCurrentReviewers(ctx);
  return rows;
}

export async function current(ctx: Context, id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) notFound();
  const [record] = await prisma.$queryRaw<{body: Report; revision: number}[]>`
    SELECT body,revision FROM (
      SELECT body,revision FROM "DisciplineRevision" WHERE tenant=${ctx.tenant} AND id=${id}::uuid
      ORDER BY revision DESC LIMIT 1
    ) latest WHERE (body->'readers') @> jsonb_build_array(${ctx.actor}::text)`;
  if (!record || !canRead(record.body, ctx.actor, ctx.eligible)) notFound();
  return record;
}

export async function ticket(ctx: Context, id: string): Promise<Ticket> {
  const record = await current(ctx, id);
  const history = await prisma.$queryRaw<Ticket["history"]>`
    SELECT revision,action,actor,detail,to_char(changed AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS changed
    FROM "DisciplineRevision" WHERE tenant=${ctx.tenant} AND id=${id}::uuid
    AND (SELECT max(revision) FROM "DisciplineRevision" WHERE tenant=${ctx.tenant} AND id=${id}::uuid)=${record.revision}
    AND EXISTS (SELECT 1 FROM "DisciplineRevision" latest WHERE latest.tenant=${ctx.tenant}
      AND latest.id=${id}::uuid AND latest.revision=${record.revision}
      AND (latest.body->'readers') @> jsonb_build_array(${ctx.actor}::text))
    ORDER BY revision DESC`;
  if (!history.length) notFound();
  await assertCurrentReviewers(ctx);
  return { id, ...record, history };
}

// Suggestions are club-wide settings. Never infer them from private cases.
export async function getCategories(ctx: Context) {
  const [row]=await prisma.$queryRaw<{version:number;categories:string[]}[]>`
    SELECT version,categories FROM "DisciplineCategories" WHERE tenant=${ctx.tenant} ORDER BY version DESC LIMIT 1`;
  return row ?? {version:0,categories:standardCategories};
}
