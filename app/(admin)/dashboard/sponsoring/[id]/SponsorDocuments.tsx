import { DocumentUploadField } from "@/components/admin/shared/DocumentUploadField";
import { acceptedFormats, documentCategories } from "@/lib/sponsoring/document-formats";
import { configuredRecordByteScanner } from "@/lib/communication/record-https-scanner";
import { DocumentList } from "@/lib/sponsoring/DocumentList";
import { DocumentForm } from "@/lib/sponsoring/DocumentForm";
import { documentIndex } from "@/lib/sponsoring/document-index";

export async function SponsorDocuments({id,active,dedicated=false}:{id:string;active:boolean;dedicated?:boolean}) {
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
    {dedicated && <p className="mb-4 text-[color:var(--text-2)]">{active
      ? "Speichere den unterschriebenen Vertrag aus deinem E-Mail-Postfach auf deinem Gerät. Lade ihn hier direkt beim Sponsor hoch. Es wird keine Nachricht verschickt."
      : "Dieser Sponsor ist inaktiv. Neue Dokumente können erst nach der Reaktivierung abgelegt werden."}</p>}
    {active && <details open={dedicated || undefined} className="mb-5 rounded-xl bg-[var(--surface-2)] px-4 pb-3"><summary className="min-h-11 cursor-pointer py-3 font-semibold text-[var(--sce-accent)]">+ Dokument hinzufügen</summary>
      <p className="mb-3 text-sm text-[color:var(--text-2)]">
        {scannerConfigured?"Nur geprüfte Dokumente können heruntergeladen werden.":
          "Du kannst Dokumente ablegen. Downloads bleiben bis zur Sicherheitsprüfung gesperrt. Bewahre das Original auf."}
      </p>
      <p className="text-xs text-[color:var(--text-2)]">PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), OpenDocument, TXT, JPG, PNG oder WebP</p>
      <DocumentForm base={base} operation="add" key={id}>
        <label className="min-w-0">Kategorie<select className="block min-h-11 w-full min-w-0 rounded-lg border p-2" name="category">{documentCategories.map(k=><option key={k}>{k}</option>)}</select></label>
        <label className="min-w-0">Titel<input className="block min-h-11 w-full min-w-0 rounded-lg border p-2" required maxLength={100} name="title"/></label>
        <div className="sm:col-span-2">
          <DocumentUploadField label="Dokument *" hint="Hier ablegen · max. 3 MB pro Datei" total="3 MB">
            <input type="file" aria-label="Dokument" tabIndex={-1} accept={acceptedFormats} required name="pdf"/>
          </DocumentUploadField>
        </div>
      </DocumentForm>
    </details>}
    {!current.length&&<p className="text-[color:var(--text-2)]">Keine aktiven Dokumente.</p>}
    <DocumentList key={id} base={base} active={active} rows={current} scannerConfigured={scannerConfigured}/>
    {!!archived.length && <details><summary className="min-h-11 cursor-pointer py-3">Archiv · {archived.length}</summary><DocumentList key={id} base={base} active={active} rows={archived} archived/></details>}
  </section>;
}
