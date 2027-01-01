import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { hasFinancePermission, type FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { authorize } from "./service";
import { today } from "./model";

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const pageRequest = z.object({
  role: z.enum(["customers", "suppliers"]),
  search: z.string().trim().max(200),
  filter: z.enum(["all", "open", "late", "approve", "archive"]),
  page: z.number().int().min(1).max(1000000),
  period: z.object({ start: month, end: month, cutoff: z.string().date().nullable() })
    .refine(p => p.start <= p.end && (!p.cutoff || p.cutoff.startsWith(p.end))).nullable(),
});
export type RegisterRequest = z.infer<typeof pageRequest>;
type Balance = { currency: string; amountMinor: number };
type RegisterLine = {
  key: string; name: string; email: string; singleNumber: string | null;
  documents: number; deadline: string | null; allLate: boolean; balances: Balance[];
};
export type RegisterPage = {
  total: number; page: number; size: number; active: number; approvals: number; outside: boolean;
  available: boolean; open: Balance[]; late: Balance[]; rows: RegisterLine[];
};

export async function registerBounds(db: PrismaClient, ctx: FinanceAuthContext, role: RegisterRequest["role"]) {
  authorize(ctx);
  const where = { tenantId: ctx.tenantId };
  const args = { where, _min: { issuedOn: true }, _max: { issuedOn: true } } as const;
  const range = role === "suppliers" ? await db.clubSupplierBill.aggregate(args) : await db.clubInvoice.aggregate(args);
  return [range._min.issuedOn, range._max.issuedOn];
}

// The list needs only names and billing email. Detail still uses contacts() for full
// recipient eligibility. Never read live people or sponsors for a finance-only actor.
function directory(ctx: FinanceAuthContext, suppliers: boolean) {
  const tenant = ctx.tenantId;
  const now = new Date();
  const people = !suppliers && hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW);
  const sponsors = !suppliers && hasFinancePermission(ctx, PERMISSIONS.SPONSORING_VIEW);
  return Prisma.sql`
    SELECT NULL::text AS key, NULL::text AS name, NULL::text AS email WHERE false
    ${people ? Prisma.sql`
      UNION ALL SELECT 'member:' || p.id, concat_ws(' ',p."firstName",p."lastName"), coalesce(p.email,'')
      FROM "Person" p WHERE p."tenantId"=${tenant} AND p."isActive"
        AND EXISTS (SELECT 1 FROM "PersonMembership" m WHERE m."tenantId"=p."tenantId"
          AND m."personId"=p.id AND m.status='ACTIVE' AND m."startsAt"<=${now}
          AND (m."endsAt" IS NULL OR m."endsAt">=${now}))` : Prisma.empty}
    ${sponsors ? Prisma.sql`
      UNION ALL SELECT 'sponsor:' || s.id, s.name,
        coalesce(nullif(trim(s."invoiceEmail"),''), c.email,'')
      FROM "SponsorOrganisation" s LEFT JOIN (
        SELECT "sponsorOrganisationId", CASE WHEN count(*)=1 THEN trim(max(email)) END email
        FROM "SponsorContact" WHERE "tenantId"=${tenant} AND "isActive" AND "isPrimary"
        GROUP BY "sponsorOrganisationId"
      ) c ON c."sponsorOrganisationId"=s.id
      WHERE s."tenantId"=${tenant} AND s.status='ACTIVE'` : Prisma.empty}`;
}

export async function registerPage(db: PrismaClient, ctx: FinanceAuthContext, input: RegisterRequest): Promise<RegisterPage> {
  authorize(ctx);
  const { role, period, search, filter, page } = pageRequest.parse(input);
  const suppliers = role === "suppliers";
  const tenant = ctx.tenantId;
  const day = today();
  const size = 30;
  if (suppliers && !search && filter === "all" && period === null) {
    type FastSupplierRow = { kind:"account"|"total"; key:string|null; name:string|null; email:string|null; archived:boolean; documents:number; deadline:string|null; last_due:string|null; approvals:number; single_number:string|null; currency:string|null; amount:number|null; overdue:number|null; total_count:number; total_approvals:number; current_page:number; available:boolean };
    const fastRows = await db.$queryRaw<FastSupplierRow[]>`
      WITH parties AS MATERIALIZED (
        SELECT coalesce(source,'party:'||id) key,id,name,email,archived,supplier
        FROM "ClubFinanceParty" WHERE "tenantId"=${tenant}
      ), docs AS MATERIALIZED (
        SELECT p.key,b.number,b."dueOn" due,b.status,b.currency,b."amountMinor" amount
        FROM "ClubSupplierBill" b JOIN parties p ON p.id=b."partyId"
        WHERE b."tenantId"=${tenant}
      ), grouped AS MATERIALIZED (
        SELECT key,currency,count(*) documents,
          min(due) FILTER (WHERE status NOT IN ('PAID','VOID')) deadline,
          max(due) FILTER (WHERE status NOT IN ('PAID','VOID')) last_due,
          count(*) FILTER (WHERE status='PENDING') approvals,
          (sum(amount) FILTER (WHERE status NOT IN ('PAID','VOID')))::int amount,
          (sum(amount) FILTER (WHERE status NOT IN ('PAID','VOID') AND due<${day}))::int overdue,
          max(number) FILTER (WHERE key LIKE 'single:%') single_number
        FROM docs GROUP BY key,currency
      ), stats AS (
        SELECT key,sum(documents)::int documents,min(deadline) deadline,max(last_due) last_due,
          sum(approvals)::int approvals,max(single_number) single_number
        FROM grouped GROUP BY key
      ), accounts AS (
        SELECT p.key,p.name,p.email,p.archived,coalesce(s.documents,0) documents,s.deadline,s.last_due,
          coalesce(s.approvals,0) approvals,s.single_number
        FROM parties p LEFT JOIN stats s USING(key) WHERE p.supplier
      ), bounds AS (
        SELECT count(*)::int total_count,coalesce(sum(approvals),0)::int total_approvals,
          least(${page}::bigint,greatest(1,(count(*)+29)/30))::int current_page,
          EXISTS(SELECT FROM accounts) available
        FROM accounts WHERE NOT archived
      ), window_accounts AS (
        SELECT * FROM accounts WHERE NOT archived
        ORDER BY deadline NULLS LAST,lower(name),key
        LIMIT 30 OFFSET (SELECT (current_page-1)*30 FROM bounds)
      ), totals AS (
        SELECT currency,sum(amount)::int amount,sum(overdue)::int overdue
        FROM grouped g JOIN parties p USING(key)
        WHERE NOT p.archived GROUP BY currency
      )
      SELECT 'account'::text kind,w.key,w.name,w.email,w.archived,w.documents,w.deadline,w.last_due,w.approvals,w.single_number,
        g.currency,g.amount,g.overdue,b.total_count,b.total_approvals,b.current_page,b.available
      FROM window_accounts w CROSS JOIN bounds b LEFT JOIN grouped g USING(key)
      UNION ALL
      SELECT 'total'::text kind,NULL,NULL,NULL,false,0,NULL,NULL,0,NULL,t.currency,t.amount,t.overdue,
        b.total_count,b.total_approvals,b.current_page,b.available
      FROM totals t CROSS JOIN bounds b`;
    const rowsByKey = new Map<string, RegisterLine & { approvals:number }>();
    const totals = new Map<string, { amount:number; overdue:number|null }>();
    let totalCount=0,totalApprovals=0,currentPage=page,available=false;
    for (const row of fastRows) {
      totalCount=row.total_count; totalApprovals=row.total_approvals; currentPage=row.current_page; available=row.available;
      if (row.kind === "total") {
        if (row.currency && row.amount !== null) totals.set(row.currency,{amount:row.amount,overdue:row.overdue});
        continue;
      }
      if (!row.key || !row.name) continue;
      let account = rowsByKey.get(row.key);
      if (!account) {
        account = { key:row.key,name:row.name,email:row.email ?? "",singleNumber:row.single_number,documents:row.documents,
          deadline:row.deadline,allLate:Boolean(row.last_due && row.last_due < day),balances:[],approvals:row.approvals };
        rowsByKey.set(row.key,account);
      }
      if (row.currency && row.amount !== null) account.balances.push({currency:row.currency,amountMinor:row.amount});
    }
    return {total:totalCount,page:currentPage,size,available,active:totalCount,approvals:totalApprovals,outside:false,
      open:[...totals.keys()].sort().map(currency=>({currency,amountMinor:totals.get(currency)!.amount})),
      late:[...totals.keys()].sort().flatMap(currency=>totals.get(currency)!.overdue===null?[]:[{currency,amountMinor:totals.get(currency)!.overdue!}]),
      rows:[...rowsByKey.values()].map(({approvals,...row})=>({...row,balances:[...row.balances].sort((a,b)=>a.currency.localeCompare(b.currency))}))};
  }
  const inPeriod = period ? Prisma.sql`issued >= ${period.start + "-01"}
    AND issued <= ${period.cutoff ?? period.end + "-31"}` : Prisma.sql`true`;
  const source = suppliers ? Prisma.sql`
    SELECT p.key, b.number, ${search ? Prisma.sql`b.title` : Prisma.sql`NULL::text`} title, b."issuedOn" issued, b."dueOn" due, b.status,
      b.currency, b."amountMinor" amount
    FROM "ClubSupplierBill" b JOIN parties p ON p.id=b."partyId" WHERE b."tenantId"=${tenant}
  ` : Prisma.sql`
    SELECT CASE WHEN target LIKE 'manual:%' THEN 'single:' || id ELSE target END key,
      number, ${search ? Prisma.sql`snapshot->'terms'->>'title'` : Prisma.sql`NULL::text`} title, "issuedOn" issued, "dueOn" due, status,
      'CHF'::text currency, "amountMinor" amount, snapshot->'debtor'->>'name' name,
      snapshot->'debtor'->>'email' email FROM "ClubInvoice" WHERE "tenantId"=${tenant}
  `;
  // The supplier projection has no live member/sponsor directory and every
  // supplier document already joins its tenant's stored party. Avoid sorting
  // every bill and full-joining an empty directory just to recover the same
  // party name/email. The conditional number retains legacy single-key parity.
  const accounts = suppliers ? Prisma.sql`
    SELECT p.key, p.name, p.email, p.archived,
      l.single_number
    FROM parties p LEFT JOIN (
      SELECT key,max(number) single_number FROM docs WHERE key LIKE 'single:%' GROUP BY key
    ) l USING(key) WHERE p.supplier
  ` : Prisma.sql`
    WITH directory AS (${directory(ctx, false)}), latest AS (
      SELECT DISTINCT ON (key) key, name, email, number FROM docs ORDER BY key, number DESC
    )
    SELECT key, coalesce(CASE WHEN NOT coalesce(p.archived,false) THEN c.name END,p.name,l.name,'') name,
      coalesce(p.email,c.email,l.email,'') email,coalesce(p.archived,false) archived,
      CASE WHEN key LIKE 'single:%' THEN l.number END AS single_number
    FROM parties p FULL JOIN directory c USING(key) FULL JOIN latest l USING(key)
    WHERE p.customer OR c.key IS NOT NULL OR l.key IS NOT NULL
  `;
  // Scope, aggregate and filter before paging. Manual invoices stay distinct. All
  // metrics share the same snapshot, even on a zero-hit search or a shrinking page.
  const [result] = await db.$queryRaw<{ payload: RegisterPage }[]>`
    WITH parties AS (
      SELECT coalesce(source,'party:'||id) key,id,name,email,archived,customer,supplier
      FROM "ClubFinanceParty" WHERE "tenantId"=${tenant}
    ), docs AS (${source}), accounts AS MATERIALIZED (${accounts}), scoped AS (
      SELECT d.key,d.due,d.status,d.currency,d.amount,a.archived,a.key IS NOT NULL account_exists ${search ? Prisma.sql`,d.number,d.title` : Prisma.empty},
        d.status NOT IN ('PAID','VOID') unpaid FROM docs d LEFT JOIN accounts a USING(key) WHERE ${inPeriod}
    ), stats AS (
      SELECT key,count(*) n,min(due) FILTER (WHERE unpaid) deadline,
        max(due) FILTER (WHERE unpaid) last_due, count(*) FILTER (WHERE status='PENDING') approvals,
        ${search ? Prisma.sql`string_agg(concat_ws(' ',number,title),' ' ORDER BY number DESC)` : Prisma.sql`''::text`} terms
      FROM scoped GROUP BY key
    ), eligible AS (
      SELECT a.*,coalesce(s.n,0) n,deadline,last_due,coalesce(s.approvals,0) approvals,terms
      FROM accounts a LEFT JOIN stats s USING(key) WHERE ${period !== null ? Prisma.sql`s.n>0` : Prisma.sql`true`}
    ), matches AS (
      SELECT * FROM eligible WHERE archived=${filter === "archive"}
        AND ${filter === "open" ? Prisma.sql`deadline IS NOT NULL` : filter === "late" ? Prisma.sql`deadline<${day}`
          : filter === "approve" ? Prisma.sql`approvals>0` : Prisma.sql`true`}
        AND ${search ? Prisma.sql`strpos(lower(concat_ws(' ',name,email,terms)),lower(${search}::text))>0` : Prisma.sql`true`}
    ), bounds AS (
      SELECT count(*) total, least(${page}::bigint,greatest(1,(count(*)+29)/30)) current_page FROM matches
    ), window_rows AS (
      SELECT * FROM matches ORDER BY deadline NULLS LAST,lower(name),key
      LIMIT 30 OFFSET (SELECT (current_page-1)*30 FROM bounds)
    ), account_balances AS MATERIALIZED (
      -- Emit per-account balances and non-archived currency totals in one
      -- aggregate pass. The grouping sets row with a null key is totals-only.
      SELECT s.key,s.currency,
        sum(s.amount) amount,
        sum(s.amount) FILTER (WHERE s.due<${day}) overdue,
        sum(s.amount) FILTER (WHERE NOT coalesce(s.archived,false)) total_amount,
        sum(s.amount) FILTER (WHERE NOT coalesce(s.archived,false) AND s.due<${day}) total_overdue
      FROM scoped s
      WHERE s.unpaid AND s.account_exists
      GROUP BY GROUPING SETS ((s.key,s.currency),(s.currency))
    ), sums AS (
      SELECT s.key,s.currency,s.amount FROM account_balances s
      JOIN window_rows w USING(key) WHERE s.key IS NOT NULL
    ), totals AS (
      SELECT currency,total_amount amount,total_overdue overdue
      FROM account_balances WHERE key IS NULL
    )
    SELECT jsonb_build_object(
      'total',total,'page',current_page,'size',${size}::int,
      'available',EXISTS(SELECT FROM accounts),
      'active',(SELECT count(*) FROM eligible WHERE NOT archived),
      'approvals',(SELECT coalesce(sum(approvals),0) FROM eligible WHERE NOT archived),
      'outside',EXISTS(SELECT FROM docs WHERE status NOT IN ('PAID','VOID') AND NOT (${inPeriod})),
      'open',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'amountMinor',amount) ORDER BY currency) FROM totals),'[]'),
      'late',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'amountMinor',overdue) ORDER BY currency) FROM totals WHERE overdue IS NOT NULL),'[]'),
      'rows',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'key',w.key,'name',w.name,'email',w.email,'singleNumber',w.single_number,
        'documents',w.n,'deadline',w.deadline,'allLate',coalesce(w.last_due<${day},false),
        'balances',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency,'amountMinor',amount)
          ORDER BY currency) FROM sums WHERE sums.key=w.key),'[]')
      ) ORDER BY deadline NULLS LAST,lower(name),key) FROM window_rows w),'[]')
    ) payload FROM bounds`;
  return result.payload;
}
