import {UploadCloud} from "lucide-react";
import Link from "next/link";
import {importAccess,availableTeams} from "@/lib/people/member-import-service";
import {availableMemberImportSources} from "@/lib/people/member-import-sources";
import {MemberUpload} from "@/components/admin/persons/MemberUpload";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import MembershipDirectory from "@/components/admin/persons/MembershipDirectory";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

type Params = { import?:string; q?: string; status?: string; type?: string; page?: string };
const pageSize = 30;

export default async function MitgliederPage({searchParams}: {searchParams: Promise<Params>}) {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const [access, permission] = await Promise.all([
    importAccess(),
    resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW], tenant.id),
  ]);
  const importing=access && (await searchParams).import==="1";
  const [teams,sfvIntegration]=importing?await Promise.all([availableTeams(prisma,tenant.id),prisma.tenantSfvConfig.findUnique({where:{tenantId:tenant.id},select:{enabled:true}})]):[[],null] as const;
  return (
    <PageShell fullWidth>
      <ListPagePattern
        headerActions={importing ? <Link href="/dashboard/mitglieder" className="text-sm font-semibold">Zur Mitgliederliste</Link> : access ? <Link href="/dashboard/mitglieder?import=1" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"><UploadCloud size={16} aria-hidden/>Mitglieder importieren</Link> : undefined}
        eyebrow="Verein"
        title="Mitglieder"
        description={importing ? undefined : "Mitgliedschaften im Verein finden und das zugehörige Personenprofil öffnen."}
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mitglieder" }]}
      >
        {importing ? <MemberUpload availableSources={availableMemberImportSources({clubcornerEnabled:sfvIntegration?.enabled})} preview={process.env.VERCEL_ENV==="preview"} key={tenant.id} tenantId={tenant.id} club={tenant.name} teams={teams.map(t=>({id:t.id,name:t.displayName+" · "+t.season.name}))}/> : permission.kind === "granted"
          ? await directory(tenant.id, tenant.name, await searchParams, Boolean(access))
          : <p className="text-sm">Für die Mitgliederliste benötigst du Leserechte für Personen.</p>}
      </ListPagePattern>
    </PageShell>
  );
}

async function directory(tenantId: string, displayName: string, params: Params, canImport: boolean) {
  const query = typeof params.q === "string" ? params.q.trim().slice(0,100) : "";
  const status = params.status === "ACTIVE" || params.status === "INACTIVE" || params.status === "ENDED" ? params.status : undefined;
  const type = params.type;
  const membershipType = type === "ACTIVE_MEMBER" || type === "PASSIVE_MEMBER" ||
    type === "HONORARY_MEMBER" || type === "OTHER" ? type : undefined;
  const where: Prisma.PersonMembershipWhereInput = {
    tenantId, person: { tenantId }, status, membershipType,
    AND: query ? query.split(/\s+/).map(part => {
      const term = { contains: part, mode: "insensitive" as const };
      return { OR: [{ memberNumber: term }, { person: { firstName: term } }, { person: { lastName: term } }] };
    }) : [],
  };
  const [count,logoUrl] = await Promise.all([
    prisma.personMembership.count({where}), getTenantClubCrestUrlCached(tenantId),
  ]);
  const pages = Math.max(1,Math.ceil(count/pageSize));
  const page = Math.min(pages,Math.max(1,Math.trunc(Number(params.page)) || 1));
  const entries = await prisma.personMembership.findMany({
    where, take: pageSize, skip: (page-1)*pageSize,
    orderBy: [{person:{lastName:"asc"}},{person:{firstName:"asc"}},{startsAt:"desc"},{id:"asc"}],
    select: { id:true, membershipType:true, status:true, memberNumber:true,
      person: { select: {id:true, firstName:true, lastName:true, imageUrl:true} } },
  });
  return <MembershipDirectory club={buildClubIdentity({id:tenantId,displayName,logoUrl})}
    entries={entries} canImport={canImport} count={count} status={status} type={membershipType} query={query} pages={pages} page={page} />;
}

