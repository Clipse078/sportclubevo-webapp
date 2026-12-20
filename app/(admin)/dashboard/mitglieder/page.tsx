import {canReviewConsentCampaign} from "../persons/consent-campaign-actions";
import {ConsentCampaignReview} from "@/components/consent/ConsentCampaignReview";
import { defaultMemberPage, memberPage } from "@/lib/dashboard/member-page-read";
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

type Params = { datenschutz?:string; import?:string; q?: string; status?: string; type?: string; page?: string };


export default async function MitgliederPage({searchParams}: {searchParams: Promise<Params>}) {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const [access, permission] = await Promise.all([
    importAccess(),
    resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW], tenant.id),
  ]);
  const consentAccess=permission.kind==="granted" && await canReviewConsentCampaign();
  if((await searchParams).datenschutz==="1"){
    if(!consentAccess) notFound();
    const profiles=await prisma.person.findMany({
      where:{tenantId:tenant.id,isActive:true,externalIdentities:{some:{tenantId:tenant.id,OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]}}},
      select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true},
      orderBy:[{lastName:"asc"},{firstName:"asc"},{id:"asc"}],
    });
    const persons=profiles.map(p=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl}));
    return <PageShell fullWidth><ListPagePattern eyebrow="Verein" title="Datenschutz"
      description="Erklärungen und Erinnerungen für importierte Personen prüfen."
      breadcrumbs={[{label:"Mitglieder",href:"/dashboard/mitglieder"},{label:"Datenschutz"}]}
      headerActions={<Link href="/dashboard/mitglieder">Zur Mitgliederliste</Link>}>
      <p className="mb-4 text-sm">{persons.length} aktive Personen aus Clubcorner und SFV. Die Aufnahme in diese Liste ist keine Freigabe für Veröffentlichungen.</p>
      <ConsentCampaignReview persons={persons}/>
    </ListPagePattern></PageShell>;
  }
  const importing=access && (await searchParams).import==="1";
  const [teams,sfvIntegration]=importing?await Promise.all([availableTeams(prisma,tenant.id),prisma.tenantSfvConfig.findUnique({where:{tenantId:tenant.id},select:{enabled:true}})]):[[],null] as const;
  return (
    <PageShell fullWidth>
      <ListPagePattern
        headerActions={<>{consentAccess && <Link href="/dashboard/mitglieder?datenschutz=1" className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold">Datenschutz</Link>}{importing ? <Link href="/dashboard/mitglieder" className="text-sm font-semibold">Zur Mitgliederliste</Link> : access ? <Link href="/dashboard/mitglieder?import=1" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"><UploadCloud size={16} aria-hidden/>Mitglieder importieren</Link> : undefined}</>}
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
  const [{count, pages, page, entries}, logoUrl] = await Promise.all([
    !query && !status && !membershipType && !params.page
      ? defaultMemberPage(tenantId)
      : memberPage(where, params.page),
    getTenantClubCrestUrlCached(tenantId),
  ]);
  return <MembershipDirectory club={buildClubIdentity({id:tenantId,displayName,logoUrl})}
    entries={entries} canImport={canImport} count={count} status={status} type={membershipType} query={query} pages={pages} page={page} />;
}

