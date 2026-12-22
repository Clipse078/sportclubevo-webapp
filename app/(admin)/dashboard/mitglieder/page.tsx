import {csvMemberScope} from "@/lib/consent/csv-recipient-routing";
import {classifyContactReview, type ContactReviewSource} from "@/lib/consent/contact-review-classifier";
import {dispatchReport} from "@/lib/consent/dispatch-report";
import {MembershipContactReview} from "@/components/consent/MembershipContactReview";
import {canReviewConsentCampaign} from "@/lib/consent/campaign-review-access";
import {hasDispatchDetails} from "@/lib/consent/dispatch-report-projection";
import {ConsentCampaignReview} from "@/components/consent/ConsentCampaignReview";
import {UploadCloud} from "lucide-react";
import Link from "next/link";
import {importAccess} from "@/lib/people/member-import-access";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";
let stagePerformanceSamples=0;

type Params = { eltern?:string; datenschutz?:string; import?:string; q?: string; status?: string; type?: string; page?: string };


export default async function MitgliederPage({searchParams}: {searchParams: Promise<Params>}) {
  const started=performance.now();
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();
  const params=await searchParams;
  if(params.datenschutz==="vorlage"){
    const [{readMemberTemplate},{MemberTemplateEditor}]=await Promise.all([import("./template-actions"),import("@/components/consent/MemberTemplateEditor")]);
    const initial=await readMemberTemplate();if(!initial)notFound();
    return <PageShell fullWidth><ListPagePattern eyebrow="Verein · Mitglieder" title="Datenschutzerklärung"
      description="Vorlage für Einladungen und die digitale Medienfreigabe"
      breadcrumbs={[{label:"Mitglieder",href:"/dashboard/mitglieder"},{label:"Vorlage"}]}
      headerActions={<Link href="/dashboard/mitglieder?datenschutz=1">Zur Kontaktprüfung</Link>}>
      <MemberTemplateEditor key={initial.revision} initial={initial} logoUrl={await getTenantClubCrestUrlCached(tenant.id)}/>
    </ListPagePattern></PageShell>;
  }
  const [access, permission] = await Promise.all([
    importAccess(),
    resolveRequestAnyPermission([PERMISSIONS.PEOPLE_VIEW], tenant.id),
  ]);
  const canViewPeople=permission.kind==="granted";
  const campaignAccess=canViewPeople && await canReviewConsentCampaign(tenant.id);
  const consentAccess=campaignAccess || (canViewPeople && Boolean(access) &&
    (await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenant.id)).kind==="granted");
  if(params.datenschutz==="1"){
    if(!consentAccess) notFound();
    if(params.eltern==="1")return <GuardianReview tenantId={tenant.id} editTemplate={Boolean(access)}/>;
    const now=new Date();
    const accessMs=performance.now()-started;
    const [profiles,auditPermission,mediaPermission,templateVisible]=await Promise.all([
    prisma.person.findMany({
      where:{tenantId:tenant.id,isActive:true,OR:[
       {personMemberships:{some:{tenantId:tenant.id,status:"ACTIVE",startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]}}},
       {externalIdentities:{some:{tenantId:tenant.id,OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]}}}
      ]},
      select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,dateOfBirth:true,email:true,createdAt:true,personMemberships:{where:{tenantId:tenant.id,status:"ACTIVE",startsAt:{lte:now},OR:[{endsAt:null},{endsAt:{gt:now}}]},select:{startsAt:true},orderBy:{startsAt:"desc"},take:1},
       guardianRelationshipsAsChild:{where:{tenantId:tenant.id,guardianPerson:{tenantId:tenant.id,isActive:true,email:{not:null}}},select:{guardianPerson:{select:{email:true}}},take:5},externalIdentities:{where:{tenantId:tenant.id,OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]},select:{source:true,externalPersonId:true}},importContactSnapshots:{where:{tenantId:tenant.id,sourceRecordKind:"MEMBER_DIRECTORY",OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]},select:{personId:true,source:true,externalPersonId:true,sourceRecordKind:true},take:37}},
      orderBy:[{lastName:"asc"},{firstName:"asc"},{id:"asc"}],
    }),
    campaignAccess?resolveRequestAnyPermission([PERMISSIONS.CONSENT_AUDIT_VIEW],tenant.id):null,
    campaignAccess?resolveRequestAnyPermission([PERMISSIONS.CONSENT_MEDIA_VIEW],tenant.id):null,
    access?true:import("./template-actions").then(m=>m.readMemberTemplate()).then(Boolean),
    ]);
    const profilesMs=performance.now()-started-accessMs;
    const persons=profiles.map(p=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl}));
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Zurich"}).format(now);
    const threshold=String(Number(today.slice(0,4))-18)+today.slice(4);
    const audit=auditPermission?.kind==="granted";
    const media=mediaPermission?.kind==="granted";
    // Both reads depend on the authorized profile set, but not on each other.
    const pending=profiles.filter(p=>classifyContactReview(p,[],today,threshold).review&&p.externalIdentities.length).map(p=>p.id);
    const snapshotLimit=8000;
    const [history,snapshots]=await Promise.all([
      campaignAccess?dispatchReport(prisma,tenant.id,persons.map(p=>p.id),today):null,
      pending.length?prisma.personImportContactSnapshot.findMany({
        where:{tenantId:tenant.id,personId:{in:pending},person:{tenantId:tenant.id}},
        select:{personId:true,source:true,externalPersonId:true,fingerprint:true,contactJson:true},take:snapshotLimit+1
      }):[],
    ]);
    const relatedMs=performance.now()-started-accessMs-profilesMs;
    const recipients=campaignAccess?persons.map((p,i)=>{
     const data=history?.get(p.id),profile=profiles[i],birth=profile.dateOfBirth?.toISOString().slice(0,10);
     const age=!birth||birth>today?"UNKNOWN":birth>threshold?"MINOR":"ADULT";
     const birthday=birth?String(Number(birth.slice(0,4))+18)+birth.slice(4):"";
     const joined=(profile.personMemberships[0]?.startsAt??profile.createdAt).toISOString().slice(0,10);
     const adulthood=age==="ADULT"&&!!data?.events.some(e=>e.at.slice(0,10)<birthday)&&!data.events.some(e=>e.kind==="Antwort"&&e.at.slice(0,10)>=birthday);
     return {...p,mail:data?.mail,report:data&&hasDispatchDetails(data)?{...data,answer:data.answer&&!media?"ANSWERED":data.answer,events:audit?data.events.map(e=>e.kind==="Antwort"&&!media?{...e,value:"ANSWERED"}:e):[]}:undefined,age,joined,adulthood,member:profile.personMemberships.length>0,csvMember:csvMemberScope(profile,profile.importContactSnapshots)};
    }):[];
    // Only accepted import snapshots; overflow and review semantics are unchanged.
    const overflow=snapshots.length>snapshotLimit;
    const byPerson=new Map<string,ContactReviewSource[]>();
    if(!overflow)for(const row of snapshots){const list=byPerson.get(row.personId)??[];list.push(row);byPerson.set(row.personId,list);}
    const checks=profiles.map((p,i)=>({id:p.id,name:persons[i].name,...classifyContactReview(p,byPerson.get(p.id)??[],today,threshold,overflow&&p.externalIdentities.length>0)}));
    // Count-only diagnostic on STAGE; no tenant, person, contact or consent data.
    if(process.env.VERCEL_GIT_COMMIT_REF==="STAGE"&&stagePerformanceSamples<5){
      stagePerformanceSamples++;
      console.info("[SCE-CONSENT-INITIAL-PERF]",{accessMs:Math.round(accessMs),profilesMs:Math.round(profilesMs),relatedMs:Math.round(relatedMs),totalMs:Math.round(performance.now()-started),profileCount:profiles.length});
    }
    return <PageShell fullWidth><ListPagePattern eyebrow="Verein" title="Datenschutzerklärungen"
      description="Kontaktangaben, Vorlagen und Medienfreigaben für Vereinsmitglieder und importierte Personen."
      breadcrumbs={[{label:"Mitglieder",href:"/dashboard/mitglieder"},{label:"Datenschutz"}]}
      headerActions={<Link href="/dashboard/mitglieder">Zur Mitgliederliste</Link>}>
      <div className="my-4 flex flex-wrap items-center gap-3"><Link prefetch={false} className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold" href="/dashboard/mitglieder?datenschutz=1&eltern=1">Elternkontakte prüfen</Link>
      {templateVisible&&<TemplateLink/>}</div>
      {campaignAccess?<ConsentCampaignReview persons={recipients} showHistory/>:<p className="text-sm">Für Einladungen und Erinnerungen ist eine separate Versandberechtigung erforderlich.</p>}
      <MembershipContactReview key={tenant.id} tenantId={tenant.id} canBulkReview={campaignAccess} entries={checks}/>
    </ListPagePattern></PageShell>;
  }
  const importing=access && params.import==="1";
  return (
    <PageShell fullWidth>
      <ListPagePattern
        headerActions={<>{consentAccess && <Link href="/dashboard/mitglieder?datenschutz=1" className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold">Datenschutzerklärung</Link>}{access&&!importing&&<TemplateLink/>}{importing ? <Link href="/dashboard/mitglieder" className="text-sm font-semibold">Zur Mitgliederliste</Link> : access ? <Link href="/dashboard/mitglieder?import=1" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold"><UploadCloud size={16} aria-hidden/>Mitglieder importieren</Link> : undefined}</>}
        eyebrow="Verein"
        title="Mitglieder"
        description={importing ? undefined : "Mitgliedschaften im Verein finden und das zugehörige Personenprofil öffnen."}
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Mitglieder" }]}
      >
        {importing ? <ImportView tenantId={tenant.id} club={tenant.name}/> : permission.kind === "granted"
          ? await directory(tenant.id, tenant.name, params, Boolean(access))
          : <p className="text-sm">Für die Mitgliederliste benötigst du Leserechte für Personen.</p>}
      </ListPagePattern>
    </PageShell>
  );
}

async function ImportView({tenantId,club}:{tenantId:string;club:string}){
  const [{availableTeams},{availableMemberImportSources},{MemberUpload}]=await Promise.all([import("@/lib/people/member-import-service"),import("@/lib/people/member-import-sources"),import("@/components/admin/persons/MemberUpload")]);
  const [teams,sfvIntegration]=await Promise.all([availableTeams(prisma,tenantId),prisma.tenantSfvConfig.findUnique({where:{tenantId},select:{enabled:true}})]);
  return <MemberUpload availableSources={availableMemberImportSources({clubcornerEnabled:sfvIntegration?.enabled})} preview={process.env.VERCEL_ENV==="preview"} key={tenantId} tenantId={tenantId} club={club} teams={teams.map(t=>({id:t.id,name:t.displayName+" · "+t.season.name}))}/>;
}

async function directory(tenantId: string, displayName: string, params: Params, canImport: boolean) {
  const [{ defaultMemberPage, memberPage },{default:MembershipDirectory},{buildClubIdentity}]=await Promise.all([import("@/lib/dashboard/member-page-read"),import("@/components/admin/persons/MembershipDirectory"),import("@/lib/sporting-activity-design/club-identity")]);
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


function TemplateLink(){
 return <Link prefetch={false} className="inline-flex rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold" href="/dashboard/mitglieder?datenschutz=vorlage">E-Mail &amp; Erklärung · Vorschau und Bearbeitung</Link>;
}

async function GuardianReview({tenantId,editTemplate}:{tenantId:string;editTemplate:boolean}){
 const [profiles,sources]=await prisma.$transaction([
  prisma.person.findMany({where:{tenantId},orderBy:[{lastName:"asc"},{firstName:"asc"}],select:{
   id:true,isActive:true,email:true,firstName:true,lastName:true,displayName:true,dateOfBirth:true,
   guardianRelationshipsAsChild:{where:{tenantId},select:{id:true},take:1},
   externalIdentities:{where:{tenantId,OR:[{source:{startsWith:"CLUBCORNER:"}},{source:{startsWith:"SFV:"}}]},select:{source:true,externalPersonId:true}}
  }}),
  prisma.personImportContactSnapshot.findMany({where:{tenantId},select:{personId:true,fingerprint:true,contactJson:true,source:true,externalPersonId:true}})
 ],{isolationLevel:"RepeatableRead"});
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Zurich"}).format(new Date());
 const threshold=String(Number(today.slice(0,4))-18)+today.slice(4);
 const children=new Map<string,Set<string>>();
 for(const p of profiles){
  const birth=p.dateOfBirth?.toISOString().slice(0,10);
  if(p.isActive&&birth&&birth>threshold&&birth<=today&&!p.guardianRelationshipsAsChild.length&&p.externalIdentities.length)
   children.set(p.id,new Set(p.externalIdentities.map(i=>JSON.stringify([i.source,i.externalPersonId]))));
 }
 const {proposeGuardianContacts}=await import("@/lib/consent/propose-guardians");
 const proposals=proposeGuardianContacts(profiles,sources,children);
 return <PageShell fullWidth><ListPagePattern eyebrow="Verein · Mitglieder" title="Elternkontakte prüfen"
  description="Vorschläge aus importierten Kontakten. Erst nach Prüfung im Personenprofil verknüpfen."
  breadcrumbs={[{label:"Mitglieder",href:"/dashboard/mitglieder"},{label:"Elternkontakte"}]}
  headerActions={<Link href="/dashboard/mitglieder">Zur Mitgliederliste</Link>}>
  <Link className="mr-4 underline" href="/dashboard/mitglieder?datenschutz=1">Zur Datenschutzerklärung</Link>{editTemplate&&<TemplateLink/>}
  <p>{proposals.length} Vorschläge für {children.size} Kinder ohne Verknüpfung. Geteilte oder unklare Angaben bleiben zur Einzelprüfung offen.</p>
  <ul className="mt-4 divide-y">{proposals.map(g=><li key={g.childId} className="grid gap-2 py-3 sm:grid-cols-3">
   <Link className="font-semibold underline" prefetch={false} href={"/dashboard/persons/"+encodeURIComponent(g.childId)}>{g.child}</Link>
   <span>{g.firstName} {g.lastName}</span><span className="break-words">{g.email}</span>
  </li>)}</ul>
 </ListPagePattern></PageShell>;
}
