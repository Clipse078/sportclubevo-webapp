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
      WHERE d.tenant=${access.tenant.id} AND d.sponsor=${id} ORDER BY d.created DESC`;
  function entry(row:typeof rows[number]) {
    return <div key={row.id} className="flex flex-col gap-3 sm:flex-row sm:items-center border-t border-[var(--border)] py-3">
      <div className="min-w-0 sm:flex-1"><strong className="[overflow-wrap:anywhere]">{row.title}</strong>
        <p className="text-xs text-[var(--muted)]">{row.category} · {Math.ceil(row.bytes/1024)} KB · {row.created.toLocaleDateString("de-CH")}</p></div>
      {active && row.verified ? <a className="fca-button-secondary min-h-11" href={base+"?file="+encodeURIComponent(row.id)}>PDF herunterladen</a> :
        <span className="rounded-lg bg-slate-50 px-3 py-2 text-xs">{row.archived?"Archiviert":row.scan==="PENDING"?"Sicherheitsprüfung ausstehend":"Gesperrt"}</span>}
      {active && <form method="post" action={base}>
        <input type="hidden" name="file" value={row.id}/>
        <button className="fca-button-secondary min-h-11" name="action" value={row.archived?"restore":"archive"}>{row.archived?"Wiederherstellen":"Archivieren"}</button>
      </form>}
    </div>;
  }
  const archived = rows.filter(x=>x.archived);
  return <section id="dokumente" className="my-4 scroll-mt-24 rounded-2xl border border-[var(--border)] p-5 text-sm">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Dokumente · {rows.length-archived.length}</h2>
      <span className="text-xs text-[var(--muted)]">Privat · Nur Sponsoring-Verwaltung</span></div>
    {active && <details className="mb-3"><summary className="cursor-pointer font-semibold text-[var(--sce-accent)]">+ Dokument hinzufügen</summary>
      <form className="mt-3 grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]" method="post" encType="multipart/form-data" action={base}>
        <label className="min-w-0">Kategorie<select className="block min-h-11 w-full min-w-0 rounded-lg border p-2" name="category">{["Unterzeichneter Vertrag","Nachtrag","Offerte","Sonstiges"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label className="min-w-0">Titel<input className="block min-h-11 w-full min-w-0 rounded-lg border p-2" required maxLength={100} name="title"/></label>
        <label className="min-w-0">PDF · bis 3 MB<input className="block min-h-11 w-full min-w-0 py-2" type="file" accept="application/pdf" required name="pdf"/></label>
        <button className="fca-button-primary" name="action" value="add">Speichern</button>
      </form><p className="mt-2 text-xs">Downloads erst nach erfolgreicher Sicherheitsprüfung. Ohne aktiven Scanner bleibt die Datei gesperrt.</p>
    </details>}
    {!rows.some(x=>!x.archived)&&<p className="text-[var(--muted)]">Keine aktiven Dokumente.</p>}
    {rows.filter(x=>!x.archived).map(entry)}
    {!!archived.length && <details><summary className="cursor-pointer">Archiv · {archived.length}</summary>{archived.map(entry)}</details>}
  </section>;
}
