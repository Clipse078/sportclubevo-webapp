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
  // The ordinary list does not need document search terms. Derive counts,
  // deadlines and balances from one key/currency rollup rather than scanning all
  // scoped documents once for statistics and again for balances. Keep the
  // original globally number-ordered term aggregation on text searches.
  const grouped = search ? Prisma.empty : Prisma.sql`
    currency_rows AS (
      SELECT key,currency,count(*) n,min(due) FILTER (WHERE unpaid) deadline,
        max(due) FILTER (WHERE unpaid) last_due,count(*) FILTER (WHERE status='PENDING') approvals,
        sum(amount) FILTER (WHERE unpaid) amount,
        sum(amount) FILTER (WHERE unpaid AND due<${day}) overdue
      FROM scoped GROUP BY key,currency
    ),`;
  const statistics = search ? Prisma.sql`
    SELECT key,count(*) n,min(due) FILTER (WHERE unpaid) deadline,
      max(due) FILTER (WHERE unpaid) last_due,count(*) FILTER (WHERE status='PENDING') approvals,
      string_agg(concat_ws(' ',number,title),' ' ORDER BY number DESC) terms
    FROM scoped GROUP BY key
  ` : Prisma.sql`
    SELECT key,sum(n) n,min(deadline) deadline,max(last_due) last_due,
      sum(approvals) approvals,''::text terms FROM currency_rows GROUP BY key
  `;
  const balances = search ? Prisma.sql`
    SELECT key,currency,sum(amount) amount,sum(amount) FILTER (WHERE due<${day}) overdue
    FROM scoped WHERE unpaid GROUP BY key,currency
  ` : Prisma.sql`
    SELECT key,currency,amount,overdue FROM currency_rows WHERE amount IS NOT NULL
  `;
  // PostgreSQL 16 cannot use column statistics from materialized CTEs. The
  // measured ordinary-list plan repeatedly scanned the 300-row statistics and
  // accounts CTEs in nested loops. Build a single keyed JSONB index for ordinary
  // stats and active-account multiplicities; lookup is independent of the
  // planner's guessed cardinality. This does not change response pagination.
  // Searches retain their ordered text aggregation and original statistics join.
  const statsIndex = search ? Prisma.empty : Prisma.sql`
    stats_index AS (
      SELECT coalesce(jsonb_object_agg(key,to_jsonb(s)-'key'),'{}'::jsonb) items FROM stats s
    ),`;
  const statsJoin = search ? Prisma.sql`LEFT JOIN stats s USING(key)` : Prisma.sql`
    CROSS JOIN stats_index i CROSS JOIN LATERAL
      jsonb_to_record(coalesce(i.items->a.key,'{}'::jsonb))
      s(n bigint,deadline text,last_due text,approvals bigint,terms text)`;
  // Scope, aggregate and filter before paging. Manual invoices stay distinct. All
  // metrics share the same snapshot, even on a zero-hit search or a shrinking page.
  const [result] = await db.$queryRaw<{ payload: RegisterPage }[]>`
    WITH parties AS (
      SELECT coalesce(source,'party:'||id) key,id,name,email,archived,customer,supplier
      FROM "ClubFinanceParty" WHERE "tenantId"=${tenant}
    ), docs AS (${source}), accounts AS (${accounts}), scoped AS (
      SELECT key,due,status,currency,amount ${search ? Prisma.sql`,number,title` : Prisma.empty},
        status NOT IN ('PAID','VOID') unpaid FROM docs WHERE ${inPeriod}
    ), ${grouped} stats AS (${statistics}), ${statsIndex} eligible AS (
      SELECT a.*,coalesce(s.n,0) n,deadline,last_due,coalesce(s.approvals,0) approvals,terms
      FROM accounts a ${statsJoin} WHERE ${period !== null ? Prisma.sql`s.n>0` : Prisma.sql`true`}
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
    ), account_balances AS (
      ${balances}
    ), sums AS (
      SELECT s.key,s.currency,sum(s.amount) amount FROM account_balances s JOIN window_rows w USING(key)
      GROUP BY s.key,s.currency
    ), row_balances AS (
      SELECT key,jsonb_agg(jsonb_build_object('currency',currency,'amountMinor',amount) ORDER BY currency) balances
      FROM sums GROUP BY key
    ), active_account_index AS (
      SELECT coalesce(jsonb_object_agg(key,n),'{}'::jsonb) items
      FROM (SELECT key,count(*) n FROM accounts WHERE NOT archived GROUP BY key) active_keys
    ), totals AS (
      SELECT currency,sum(amount * (i.items->>s.key)::bigint) amount,
        sum(overdue * (i.items->>s.key)::bigint) overdue
      FROM account_balances s CROSS JOIN active_account_index i
      WHERE i.items ? s.key GROUP BY currency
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
        'balances',coalesce(rb.balances,'[]')
      ) ORDER BY w.deadline NULLS LAST,lower(w.name),w.key) FROM window_rows w LEFT JOIN row_balances rb USING(key)),'[]')
    ) payload FROM bounds`;
  return result.payload;
}
