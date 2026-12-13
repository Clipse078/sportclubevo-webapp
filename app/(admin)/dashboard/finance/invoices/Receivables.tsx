"use client";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";
import { ageingBand, ageingBands } from "./ageing";
import { useState } from "react";
import { BankLinks } from "./BankLinks";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Landmark,
  History,
  Clock3,
  Bell,
  CheckCircle2,
  Wallet,
  Upload,
} from "lucide-react";
import {
  dateLabel,
  money,
  eligible,
  type Row,
} from "@/lib/finance/invoicing/model";
import type { reconcile } from "@/lib/finance/invoicing/reconcile";
import s from "./invoices.module.css";

type Result = Awaited<ReturnType<typeof reconcile>>;
const sum = (rows: { amountMinor: number }[]) =>
  money(rows.reduce((n, r) => n + r.amountMinor, 0));
const swiss = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" });
export function Receivables({
  rows,
  day,
  filter,
  select,
  tenantId,
  bankOnly = false,
}: {
  rows: Row[];
  day: string;
  filter: string;
  select?: (v: string) => void;
  tenantId: string;
  bankOnly?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [panel, show] = useState(
    bankOnly || params?.has("externalReference") ? "Bankabgleich" : "",
  );
  const [review, set] = useState<{ file: File; data: Result } | null>(null);
  const [issuesOnly, filterIssues] = useState(false);
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [query, search] = useState("");
  const open = rows.filter((r) => r.status === "OPEN");
  const late = open.filter((r) => r.dueOn < day);
  const ageing = ageingBands.map(label => {
    const invoices = late.filter(row=>ageingBand(row,day)===label);
    return {label, count:invoices.length, amount:invoices.reduce((n,row)=>n+row.amountMinor,0)};
  });
  const overdueTotal = ageing.reduce((n,x)=>n+x.amount,0);
  const paid = rows.filter((r) => r.status === "PAID");
  const cards = [
    ["Offen", open, Wallet],
    ["Überfällig", late, Clock3],
    ["Zu erinnern", late.filter((r) => eligible(r, "remind", day)), Bell],
    ["Bezahlt", paid, CheckCircle2],
  ] as const;
  const history = paid
    .map((r) => {
      const e = r.events.find((e) =>
        ["Bankzahlung", "Bezahlt"].includes(e.kind),
      );
      const bank = e?.kind === "Bankzahlung";
      return {
        r,
        bank,
        date: e ? (bank ? e.detail : swiss.format(new Date(e.date))) : "",
      };
    })
    .filter(({ r }) =>
      [r.name, r.number, r.reference]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const period=useFinanceRange(review?.data.lines.map(l=>l.date)??[],"de-CH","Buchungsdatum");
  const shown=(review?.data.lines??[]).filter(l=>!l.date||period.contains(l.date));
  const ready=shown.filter(l=>!l.reason);
  async function upload(file: File, token = "preview") {
    wait(true);
    set(null);
    filterIssues(false);
    tell("");
    try {
      if (!file.name.toLowerCase().endsWith(".xml") || !file.size)
        throw Error("Bitte eine XML-Datei mit Buchungen auswählen. PDF, CSV und ZIP werden nicht unterstützt.");
      if (file.size > 4194304)
        throw Error("Bitte eine XML-Datei bis 4 MB wählen.");
      const response = await fetch("/dashboard/finance/invoices/reconcile", {
        method: "POST",
        body: file,
        headers: {
          "content-type": "application/xml",
          "x-sce-tenant": tenantId,
          "x-sce-preview": token,
        },
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (data.applied) {
        tell(data.applied + " Zahlungen verbucht. Verlauf unter Rechnungen → Zahlungshistorie.");
        select?.("");
        router.refresh();
      } else set({ file, data });
    } catch (e) {
      tell(
        e instanceof Error && !(e instanceof SyntaxError)
          ? e.message
          : "Abgleich nicht bestätigt. Rechnungen neu laden.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section aria-label="Zahlungsübersicht">
      {!bankOnly && <>
      <div className={s.balances}>
        {cards.map(([label, group, Icon]) => (
          <button
            key={label}
            className={s.balance}
            aria-pressed={filter === label}
            onClick={() => select?.(filter === label ? "" : label)}
          >
            <span>
              <Icon size={17} />
              {label}
              <b>{group.length}</b>
            </span>
            <strong>{sum(group)}</strong>
          </button>
        ))}
      </div>
      {late.length>0 && <div className={s.age}>
        <h2>Überfällige Beträge</h2>
        <div>{ageing.map(({label,count,amount})=>
          <button type="button" key={label} disabled={!count}
            aria-pressed={filter===label} onClick={()=>select?.(filter===label ? "" : label)}>
            <span>{label} · {count}</span>
            <strong>{money(amount)}</strong>
            <i aria-hidden><i style={{width:100*amount/Math.max(1,overdueTotal)+"%"}}/></i>
          </button>)}</div>
      </div>}
      <div className={s.bar}>
        <p>
          {late.length
            ? "Älteste Fälligkeit · " +
              dateLabel(late.reduce((d, r) => (r.dueOn < d ? r.dueOn : d), day))
            : "Keine überfälligen Rechnungen"}
        </p>
        <div className={s.actions}>
          {(["Zahlungshistorie", "Bankabgleich"] as const).map((name, i) => (
            <button
              key={name}
              disabled={busy}
              aria-expanded={panel === name}
              aria-pressed={panel === name}
              onClick={() => show(panel === name ? "" : name)}
            >
              {i ? <Landmark size={16} /> : <History size={16} />}
              {name}
            </button>
          ))}
        </div>
      </div>
      {panel === "Zahlungshistorie" && (
        <div className={s.card}>
          <div className={s.bar}>
            <h2>Zahlungshistorie</h2>
            <input
              type="search"
              placeholder="Name oder Nummer"
              aria-label="Zahlungen suchen"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <p>
            {history.length} Zahlungen · {sum(history.map((h) => h.r))}
          </p>
          <div className={s.scroll}>
            {history.map(({ r, date, bank }) => (
              <div className={s.receipt} key={r.id}>
                <div>
                  <strong>{r.name}</strong>
                  <small>
                    {r.number} · {bank ? "Bankabgleich" : "Manuell"}
                  </small>
                </div>
                <div>
                  <strong>{money(r.amountMinor)}</strong>
                  <small>{date ? dateLabel(date) : "–"}</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      </>}
      {panel === "Bankabgleich" && (
        <div className={s.card}>
          <h2>Automatischer Bankabgleich</h2>
          <BankLinks key={tenantId} tenantId={tenantId} />
          <h2 id="auszug" style={{scrollMarginTop:120}}>Zahlungen per Datei abgleichen</h2>
          <ol className={s.steps}>
            <li><strong>Auszug herunterladen</strong><p>Vereinskonto und Zeitraum im E-Banking auswählen. XML mit Buchungsdetails herunterladen.</p></li>
            <li><strong>Vorschau prüfen</strong><p>SCE vergleicht Konto, Referenz und Betrag mit offenen Rechnungen.</p></li>
            <li><strong>Treffer bestätigen</strong><p>Erst nach Ihrer Bestätigung markiert SCE passende Rechnungen als bezahlt.</p></li>
          </ol>
          <details className={s.guide}>
            <summary>Wo finde ich die Datei bei Raiffeisen?</summary>
            <p>Im E-Banking «Zahlungen» → «Datentransfer» → «Download Kontodaten» öffnen. Vereinskonto und Zeitraum wählen, «XML (ISO)» mit Buchungsdetails auswählen und herunterladen.</p>
            <a href="https://www.raiffeisen.ch/rch/de/hilfe-und-kontakt/e-banking/camt-dateien-herunterladen.html" target="_blank" rel="noopener noreferrer">Anleitung von Raiffeisen öffnen ↗</a>
          </details>
          <label className={s.drop}>
            <Upload size={18} /> XML wählen oder hier ablegen
            <input
              type="file"
              aria-label="Kontoauszug wählen"
              onDrop={(event)=>{
                event.preventDefault();
                if (busy) return;
                const files=event.dataTransfer.files;
                if (files.length!==1) { set(null); tell("Bitte genau eine XML-Datei auswählen."); return; }
                void upload(files[0]);
              }}
              accept=".xml"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </label>
          <small>camt.053 oder camt.054 · XML bis 4 MB · Nur vollständige CHF-Zahlungen. Der Dateiimport aktiviert keinen automatischen Abruf.</small>
          <div role="status">{busy ? "Bitte warten …" : message}</div>
          {review && (
            <>
              {period.control}
              {period.active&&<p>Undatierte Positionen bleiben sichtbar. Für den Import alle Monate auswählen.</p>}
              <h2>
                {ready.length} Treffer · {sum(ready)}
              </h2>
              <p>
                {review.file.name} · {shown.length - ready.length}{" "}
                nicht zugeordnet
              </p>
              {shown.length>ready.length && (
                <button type="button" aria-pressed={issuesOnly} onClick={()=>filterIssues(!issuesOnly)}>
                  {issuesOnly ? "Alle Buchungen anzeigen" : "Nur Abweichungen anzeigen"}
                </button>
              )}
              <div className={s.scroll}>
                {shown.map((l, i) => issuesOnly && !l.reason ? null : (
                  <div key={i} className={s.receipt}>
                    <div>
                      <strong>{l.number || "Position " + (i + 1)}</strong>
                      <small>{l.reference}</small>
                    </div>
                    <div>
                      <strong>
                        {l.amountMinor ? money(l.amountMinor) : "–"}
                      </strong>
                      <small>
                        {l.date} · {l.reason || "Passend"}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={()=>{set(null);tell("");}}>Vorschau verwerfen</button>
              {ready.length > 0 && !period.active && !issuesOnly && (
                <button
                  className={s.primary}
                  onClick={() => upload(review.file, review.data.token)}
                >
                  {ready.length} Treffer verbuchen · {sum(ready)}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
