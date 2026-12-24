import { familyEdges } from "@/lib/people/family-edges";
import Link from "next/link";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { prisma } from "@/lib/db/prisma";
import { GUARDIAN_RELATIONSHIP_LABELS } from "@/lib/people/guardian-service";
import { normalizeImportContactSnapshot } from "@/lib/people/import-contacts";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";

type Contact = { related?: {id:string; name:string}; id?: string; name: string; email?: string | null; phone?: string | null;
  role: string; imageUrl?: string | null; primary?: boolean };
const identity = { id:true, firstName:true, lastName:true, displayName:true, imageUrl:true } as const;
const fullName = (p:{displayName:string|null;firstName:string;lastName:string}) =>
  p.displayName?.trim() || [p.firstName,p.lastName].filter(Boolean).join(" ").trim();

function under18(birth:Date|null, today:string) {
  if (!birth) return false;
  const date = birth.toISOString().slice(0,10);
  const birthday = String(birth.getUTCFullYear()+18) + date.slice(4);
  return date <= today && today < birthday;
}

function Row({contact:c}:{contact:Contact}) {
  const email = c.email?.trim();
  const phone = c.phone?.trim();
  const dial = phone?.replace(/[^+0-9]/g,"");
  const name = c.name || "Elternkontakt";
  return (
    <div className="flex min-w-0 items-start gap-3 px-4 py-3 text-sm [overflow-wrap:anywhere]">
      <PersonAvatar name={name} imageUrl={c.imageUrl ?? null} size={40}/>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {c.id ? <Link href={`/dashboard/persons/${encodeURIComponent(c.id)}`} prefetch={false}
            className="min-w-0 font-semibold text-[var(--sce-accent)] underline-offset-4 hover:underline">{name} ↗</Link>
            : <strong className="min-w-0">{name}</strong>}
          {c.primary && <span className="rounded-full bg-[var(--sce-accent-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--sce-accent)]">Hauptkontakt</span>}
        </div>
        <p className="text-xs text-[var(--muted)]">{c.role}</p>
        {c.related && <Link className="inline-block text-xs text-[var(--sce-accent)] hover:underline"
          href={`/dashboard/persons/${encodeURIComponent(c.related.id)}`} prefetch={false}>{c.related.name} ↗</Link>}
        {(email || phone) && <div className="flex flex-wrap gap-x-5 gap-y-1">
          {email && (/^[^\s@?#]+@[^\s@?#]+$/.test(email) ? <a className="min-w-0 hover:underline" href={`mailto:${email}`}>{email}</a> : <span>{email}</span>)}
          {phone && (dial && /^\+?\d{5,16}$/.test(dial) ? <a className="hover:underline" href={`tel:${dial}`}>{phone}</a> : <span>{phone}</span>)}
        </div>}
      </div>
    </div>
  );
}

export async function PersonFamilyContacts({personId,tenantId}:{personId:string;tenantId:string}) {
  const tenant = await getActiveTenant();
  if (!tenant || tenant.id !== tenantId) return null;
  const access = await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW,PERMISSIONS.PEOPLE_CONTACT_MANAGE],tenantId);
  if (access.kind !== "granted") return null;
  const person = await prisma.person.findFirst({where:{tenantId,id:personId},select:{
    dateOfBirth:true,guardianEmail:true,guardianPhone:true,guardianFirstName:true,guardianLastName:true,

  }});
  if (!person) return null;
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:tenant.timezone || "UTC"}).format(new Date());
  const edges = await familyEdges(tenantId,today,personId);
  const children = edges.filter(edge=>edge.parentId===personId);
  const minor = under18(person.dateOfBirth,today);
  if (!minor && !children.length) return null;
  const parents:Contact[] = [];
  if (minor) {
    const [links,imports] = await Promise.all([
      prisma.guardianRelationship.findMany({where:{tenantId,childPersonId:personId,guardianPerson:{tenantId,isActive:true}},
        orderBy:[{isPrimary:"desc"},{createdAt:"asc"}],
        select:{isPrimary:true,relationshipType:true,guardianPerson:{select:{...identity,email:true,phone:true}}}}),
      prisma.personImportContactSnapshot.findMany({where:{tenantId,personId},orderBy:[{createdAt:"desc"},{id:"desc"}],
        select:{source:true,sourceRecordKind:true,contactJson:true},take:12}),
    ]);
    for(const link of links){
      const p=link.guardianPerson;
      parents.push({...p,name:fullName(p),primary:link.isPrimary,role:link.relationshipType==="OTHER"?"Elternkontakt":GUARDIAN_RELATIONSHIP_LABELS[link.relationshipType]});
    }
    for(const edge of edges){
      if(edge.childId===personId && edge.imported) parents.push({id:edge.parentId,name:edge.parentName,email:edge.parentEmail,phone:edge.parentPhone,imageUrl:edge.parentImage,role:"Gesetzliche Vertretung · CSV"});
    }
    // Keep the CSV recipient profile reachable alongside a matching club profile.
    const placeholder = (id?:string) => /^csv-consent-(contact|parent)-/.test(id ?? "");
    for(const contact of [...parents]){
      if(!placeholder(contact.id) || !contact.email || !contact.id) continue;
      const profiles=parents.filter(p=>p.id && !placeholder(p.id) && p.email?.trim().toLowerCase()===contact.email?.trim().toLowerCase());
      if(profiles.length!==1 || profiles[0].related) continue;
      const profile=profiles[0];
      profile.related={id:contact.id,name:"Elternkontakt öffnen"};
      if(contact.primary) profile.primary=true;
      if(!profile.phone) profile.phone=contact.phone;
      if(contact.role==="Vater" || contact.role==="Mutter") profile.role=contact.role;
      parents.splice(parents.indexOf(contact),1);
    }
    const nameKey = (name:string) => name.normalize("NFC").toLowerCase().split(/[\s,]+/).filter(Boolean).sort().join(" ");
    const samePhone = (a:string,b:string) => a.replace(/[^0-9]/g,"") === b.replace(/[^0-9]/g,"");
    const add = (c:Contact) => {
      if(!c.name && !c.email && !c.phone) return;
      const matches=parents.filter(p=>c.email ? p.email?.trim().toLowerCase()===c.email.trim().toLowerCase() : c.phone && p.phone && samePhone(c.phone,p.phone));
      if(matches.length===1){
        const p=matches[0];
        if(!c.name || !p.name || p.name==="Elternkontakt" || p.name===p.phone || nameKey(p.name)===nameKey(c.name)){
          if(c.name && (!p.name || p.name==="Elternkontakt" || p.name===p.phone)) p.name=c.name;
          if(!p.phone) p.phone=c.phone;
          if(!c.phone || (p.phone && samePhone(c.phone,p.phone))) return;
        }
      }
      if(!parents.some(p=>p.name===c.name && (p.email||"")===(c.email||"") && (p.phone||"")===(c.phone||""))) parents.push(c);
    };
    const seen=new Set<string>();
    for(const row of imports){
      const key=row.source+"|"+row.sourceRecordKind;
      if(seen.has(key)) continue;
      seen.add(key);
      let snapshot;
      try { snapshot=normalizeImportContactSnapshot(row.contactJson); } catch { continue; }
      for(const g of snapshot.guardians) add({name:g.name,email:g.email,phone:g.phone,role:"Gesetzliche Vertretung · CSV"});
    }
    add({name:[person.guardianFirstName,person.guardianLastName].filter(Boolean).join(" "),email:person.guardianEmail,phone:person.guardianPhone,role:"Elternkontakt · Stammdaten"});
  }
  return <>
    {minor && <section aria-label="Eltern und Erziehungsberechtigte" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Eltern / Erziehungsberechtigte</h2>
        <Link className="text-sm font-medium text-[var(--sce-accent)] hover:underline" href={`/dashboard/persons/${encodeURIComponent(personId)}?tab=stammdaten`}>Stammdaten →</Link>
      </div>
      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
        {parents.length ? parents.map((p,i)=><Row key={p.id??i} contact={p}/>) : <p className="px-4 py-3 text-sm text-[var(--muted)]">Kein Elternkontakt hinterlegt.</p>}
      </div>
    </section>}
    {children.length>0 && <section aria-label="Verknüpfte Kinder" className="space-y-3">
      <h2 className="text-sm font-semibold">Verknüpfte Kinder</h2>
      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
        {children.map(c=><Row key={c.childId} contact={{id:c.childId,name:c.childName,imageUrl:c.childImage,role:c.imported?"Kind · CSV":"Kind"}}/>)}
      </div>
    </section>}
  </>;
}
