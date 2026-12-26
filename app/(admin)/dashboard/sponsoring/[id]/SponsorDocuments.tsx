import { configuredRecordByteScanner } from "@/lib/communication/record-https-scanner";
import { DocumentList } from "@/lib/sponsoring/DocumentList";
import { DocumentForm } from "@/lib/sponsoring/DocumentForm";
import { documentIndex } from "@/lib/sponsoring/document-index";

export async function SponsorDocuments({id,active}:{id:string;active:boolean}) {
  const index=await documentIndex(id,active);
  if(!index)return null;
  if(!index.ready)return <section id="dokumente">Dokumente · Einrichtung ausstehend</section>;
  const base="/dashboard/sponsoring/"+encodeURIComponent(id)+"/documents";
  // This only inspects server configuration. A provider is not evidence of
  // a running worker or a verdict. Never send document bytes from this page.
  const scannerConfigured=Boolean(configuredRecordByteScanner());
  const {entries}=index;
  const archived=entries.filter(x=>x.state==="archived");
  const current=entries.filter(x=>x.state!=="archived");
  return <section id="dokumente" className="my-4 scroll-mt-24 rounded-2xl border border-[var(--border)] p-5 text-sm">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Dokumente · {current.length}</h2>
      <span className="text-xs text-[color:var(--text-2)]">Privat · Nur Sponsoring-Verwaltung</span></div>
    {active && <details className="mb-3"><summary className="min-h-11 cursor-pointer py-3 font-semibold text-[var(--sce-accent)]">+ Dokument hinzufügen</summary>
      <p className="mb-3 text-sm text-[color:var(--text-2)]">
        {scannerConfigured?"Nur geprüfte PDFs können heruntergeladen werden.":
          "Kein Scanner eingerichtet. Du kannst PDFs ablegen, aber erst nach erfolgreicher Prüfung herunterladen."}
      </p>
      <DocumentForm base={base} operation="add" key={id}>
        <label className="min-w-0">Kategorie<select className="block min-h-11 w-full min-w-0 rounded-lg border p-2" name="category">{["Unterzeichneter Vertrag","Nachtrag","Offerte","Sonstiges"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label className="min-w-0">Titel<input className="block min-h-11 w-full min-w-0 rounded-lg border p-2" required maxLength={100} name="title"/></label>
        <label className="min-w-0">PDF · bis 3 MB<input className="block min-h-11 w-full min-w-0 py-2" type="file" accept="application/pdf" required name="pdf"/></label>
      </DocumentForm>
    </details>}
    {!current.length&&<p className="text-[color:var(--text-2)]">Keine aktiven Dokumente.</p>}
    <DocumentList key={id} base={base} active={active} rows={current} scannerConfigured={scannerConfigured}/>
    {!!archived.length && <details><summary className="min-h-11 cursor-pointer py-3">Archiv · {archived.length}</summary><DocumentList key={id} base={base} active={active} rows={archived} archived/></details>}
  </section>;
}
