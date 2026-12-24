"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Row={moduleKey:string;displayName:string;emailAddress:string;revision:string;enabled:boolean;host:string;value:string};
const labels={sponsoring:"Sponsoring",finance:"Finanzen",membership:"Mitgliederverwaltung"};
const control="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";
export default function ModuleSenders({tenant,rows}:{tenant:string;rows:Row[]}) {
  const [key,setKey]=useState("sponsoring");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [records,setRecords]=useState<{type:string;name:string;value:string;priority?:number}[]>([]);
  const router=useRouter();
  const row=rows.find(r=>r.moduleKey===key);
  async function submit(form:HTMLFormElement,operation:string) {
    if (busy) return;
    const data=new FormData(form);
    setRecords([]);setBusy(true);setNotice("");
    try {
      const response=await fetch("/api/communication/email/senders",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({moduleKey:key,expectedTenant:tenant,revision:row?.revision??null,operation,
          displayName:data.get("name"),emailAddress:data.get("email")})});
      const result=await response.json();
      if (!response.ok) throw new Error();
      if(result.state==="RECORDS") {setRecords(result.records);setNotice("DNS-Einträge beim Anbieter hinzufügen. Danach die Domain erneut prüfen und den Absender freigeben.");}
      else if(result.state==="READY") setNotice("Domain verifiziert. Du kannst den gespeicherten Absender freigeben.");
      else if(result.state==="DNS") setNotice("TXT-Eintrag noch nicht gefunden. Bitte DNS prüfen und später erneut versuchen.");
      else if(result.state==="PROVIDER") setNotice("Domain bestätigt. Die Freigabe beim Versanddienst fehlt. Bitte die SCE-Administration kontaktieren.");
      else if(result.state==="SAVED") {router.refresh();setNotice("Einstellungen gespeichert.");}
      else throw new Error();
    } catch {setNotice("Speichern fehlgeschlagen. Bitte Eingaben prüfen und Seite neu laden.");}
    finally {setBusy(false);}
  }
  return <section className="mb-5 min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
    <h2 className="text-lg font-semibold">Absender je Modul</h2>
    <p className="text-sm">Der Vereinsstandard bleibt unverändert. Änderungen am Absender erfordern eine erneute Freigabe.</p>
    <label className="block max-w-sm text-sm">Modul
      <select className={control} value={key} disabled={busy} onChange={e=>{setRecords([]);setKey(e.target.value);setNotice("");}}>
        {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <form key={key+row?.revision} onSubmit={e=>{e.preventDefault();void submit(e.currentTarget,"save")}}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <div className="grid gap-3 text-sm md:grid-cols-2">
          <label>Anzeigename<input required maxLength={120} name="name" className={control} defaultValue={row?.displayName}/></label>
          <label>Absenderadresse<input required type="email" maxLength={320} name="email" className={control} defaultValue={row?.emailAddress}/></label>
        </div>
        <button className={control+" sm:w-auto"} type="submit">Als Entwurf speichern</button>
        {row && <div className="space-y-2 rounded-lg bg-[var(--surface-2)] p-3 text-sm [overflow-wrap:anywhere]">
          <strong>{row.enabled?"Freigegeben":"Entwurf"} · {row.displayName} &lt;{row.emailAddress}&gt;</strong>
          <p>Beim DNS-Anbieter diesen TXT-Eintrag hinzufügen und beibehalten. Bestehende MX-Einträge unverändert lassen.</p>
          <p>Name <code>{row.host}</code></p><p>Wert <code>{row.value}</code></p>
          {!row.enabled && <>
            <p>Nach dem Eigentumsnachweis die Versanddomain bei Resend einrichten. Dies aktiviert keinen Posteingang.</p>
            <button type="button" className={control+" sm:w-auto"} onClick={e=>void submit(e.currentTarget.form!,"domain")}>Versanddomain einrichten oder prüfen</button>
            {records.map(r=><div key={r.name+r.type} className="rounded border border-[var(--border)] p-2">
              <strong>{r.type} · {r.name}</strong>
              <code className="block">{r.value}</code>
              {r.priority!=null && <span>Priorität {r.priority}</span>}
            </div>)}
          </>}
          <button type="button" className={control+" sm:w-auto"} onClick={e=>void submit(e.currentTarget.form!,row.enabled?"disable":"activate")}>
            {row.enabled?"Deaktivieren":"Gespeicherten Absender prüfen und freigeben"}
          </button>
        </div>}
        <p className="text-xs">{key==="sponsoring"?"Antworten werden der jeweiligen Sponsorenkommunikation zugeordnet. Der Versand setzt die technische Freischaltung voraus.":"Vorbereitung für den späteren Modulversand. Der bisherige Versand bleibt unverändert."}</p>
      </fieldset>
    </form>
    <p role="status" className="text-sm">{notice}</p>
  </section>;
}
