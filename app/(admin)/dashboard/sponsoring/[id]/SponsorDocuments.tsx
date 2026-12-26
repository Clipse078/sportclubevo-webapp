import { DocumentList } from "@/lib/sponsoring/DocumentList";
import { DocumentForm } from "@/lib/sponsoring/DocumentForm";
import { prisma } from "@/lib/db/prisma";
import { documentAccess } from "@/lib/sponsoring/document-access";

export async function SponsorDocuments({id,active}:{id:string;active:boolean}) {
  const access = await documentAccess();
  if (!access) return null;
  const base = "/dashboard/sponsoring/"+encodeURIComponent(id)+"/documents";
  const [schema] = await prisma.$queryRaw<{ready:boolean}[]>`SELECT to_regclass('public."SponsorPrivateDocument"') IS NOT NULL AS ready`;
  if (!schema?.ready) return <section id="dokumente">Dokumente · Einrichtung ausstehend</section>;
  const rows = await prisma.$queryRaw<{id:string;title:string;category:string;bytes:number;created:Date;scan:string;verified:boolean;archived:Date|null}[]>
    `SELECT d.id,d.title,d.category,octet_length(d.payload) AS bytes,d.created,d.scan,d.archived,
      (d.scan='CLEAN' AND d."scannedDigest"=d.digest AND d.archived IS NULL AND s.status='ACTIVE') AS verified
      FROM "SponsorPrivateDocument" d JOIN "SponsorOrganisation" s ON s.id=d.sponsor AND s."tenantId"=d.tenant
      WHERE d.tenant=${access.tenant.id} AND d.sponsor=${id} ORDER BY d.created DESC,d.id`;
  const entries=rows.map(row=>({
    id:row.id,title:row.title,category:row.category,sizeKb:Math.ceil(row.bytes/1024),
    date:row.created.toLocaleDateString("de-CH",{timeZone:"UTC"}),
    state:row.archived?"archived" as const:active&&row.verified?"ready" as const:
      active&&row.scan==="PENDING"?"pending" as const:"blocked" as const
  }));
  const archived=entries.filter(x=>x.state==="archived");
  const current=entries.filter(x=>x.state!=="archived");
  return <section id="dokumente" className="my-4 scroll-mt-24 rounded-2xl border border-[var(--border)] p-5 text-sm">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Dokumente · {current.length}</h2>
      <span className="text-xs text-[var(--muted)]">Privat · Nur Sponsoring-Verwaltung</span></div>
    {active && <details className="mb-3"><summary className="min-h-11 cursor-pointer py-3 font-semibold text-[var(--sce-accent)]">+ Dokument hinzufügen</summary>
      <DocumentForm base={base} operation="add" key={id}>
        <label className="min-w-0">Kategorie<select className="block min-h-11 w-full min-w-0 rounded-lg border p-2" name="category">{["Unterzeichneter Vertrag","Nachtrag","Offerte","Sonstiges"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label className="min-w-0">Titel<input className="block min-h-11 w-full min-w-0 rounded-lg border p-2" required maxLength={100} name="title"/></label>
        <label className="min-w-0">PDF · bis 3 MB<input className="block min-h-11 w-full min-w-0 py-2" type="file" accept="application/pdf" required name="pdf"/></label>
      </DocumentForm><p className="mt-2 text-xs">Downloads erst nach erfolgreicher Sicherheitsprüfung. Ohne aktiven Scanner bleibt die Datei gesperrt.</p>
    </details>}
    {!current.length&&<p className="text-[var(--muted)]">Keine aktiven Dokumente.</p>}
    <DocumentList key={id} base={base} active={active} rows={current}/>
    {!!archived.length && <details><summary className="min-h-11 cursor-pointer py-3">Archiv · {archived.length}</summary><DocumentList key={id} base={base} active={active} rows={archived} archived/></details>}
  </section>;
}
