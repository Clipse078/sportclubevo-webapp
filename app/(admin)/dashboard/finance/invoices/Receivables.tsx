"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";
import { ageingBand, ageingBands } from "./ageing";
import { useState } from "react";
import { BankLinks, type BankOverview } from "./BankLinks";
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
  initialBank,
}: {
  rows: Row[];
  day: string;
  filter: string;
  select?: (v: string) => void;
  tenantId: string;
  bankOnly?: boolean;
  initialBank?: BankOverview | null;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [panel, show] = useState(
    bankOnly || params?.has("externalReference") ? "Bankabgleich" : "",
  );
  const [review, set] = useState<{ file: File; data: Result } | null>(null);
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
  async function upload(file: File, token = "preview") {
    wait(true);
    set(null);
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
      if (!response.ok) throw Error(data?.error || "Abgleich fehlgeschlagen. Bitte Datei prüfen.");
      if (token !== "preview") {
        if (!Number.isSafeInteger(data?.applied) || data.applied < 1)
          throw Error("Abgleich nicht bestätigt. Rechnungen neu laden.");
        tell(data.applied + " Zahlungen verbucht. Verlauf unter Rechnungen → Zahlungshistorie.");
        select?.("");
        router.refresh();
      } else {
        if (!Array.isArray(data?.lines) || typeof data.token !== "string" || !data.token || data.token === "preview" ||
            data.lines.some((line: Result["lines"][number]) => !line ||
              (!line.reason && !Number.isSafeInteger(line.amountMinor)) ||
              (line.date != null && typeof line.date !== "string"))) {
          throw Error("Vorschau nicht verfügbar. Bitte Datei erneut prüfen.");
        }
        set({ file, data });
      }
    } catch (e) {
      tell(
        e instanceof Error && !(e instanceof SyntaxError) && !(e instanceof TypeError)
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
            <span data-sce-status-tone={sceStatusTone(label)}>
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
        <div className={review?undefined:s.bankDesk}>
        <div className={s.card}>
          <h2 id="auszug" style={{scrollMarginTop:120}}>Zahlungen per Datei abgleichen</h2>
          <label className={s.drop}>
            <Upload size={18} /> {review?"Andere XML wählen":"Kontoauszug hinzufügen · XML"}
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
          {review&&<div className={s.actions}><strong>{review.file.name}</strong><button type="button" disabled={busy} onClick={()=>{set(null);tell("")}}>Vorschau entfernen</button></div>}
          <div role="status">{busy ? "Bitte warten …" : message}</div>
          {review && (
            <StatementReview
              review={review}
              discard={() => { set(null); tell(""); }}
              confirm={() => upload(review.file, review.data.token)}
            />
          )}
          <details className={s.guide}><summary>Wie funktioniert der Abgleich?</summary><ol className={s.steps}>
            <li><strong>Auszug herunterladen</strong><p>Vereinskonto und Zeitraum im E-Banking auswählen. XML mit Buchungsdetails herunterladen.</p></li>
            <li><strong>Vorschau prüfen</strong><p>SCE vergleicht Konto, Referenz und Betrag mit offenen Rechnungen.</p></li>
            <li><strong>Treffer bestätigen</strong><p>Erst nach Ihrer Bestätigung markiert SCE passende Rechnungen als bezahlt.</p></li>
          </ol></details>
          <details className={s.guide}>
            <summary>Wo finde ich die Datei bei Raiffeisen?</summary>
            <p>Im E-Banking «Zahlungen» → «Datentransfer» → «Download Kontodaten» öffnen. Vereinskonto und Zeitraum wählen, «XML (ISO)» mit Buchungsdetails auswählen und herunterladen.</p>
            <a href="https://www.raiffeisen.ch/rch/de/hilfe-und-kontakt/e-banking/camt-dateien-herunterladen.html" target="_blank" rel="noopener noreferrer">Anleitung von Raiffeisen öffnen ↗</a>
          </details>
        </div>
        <div className={s.card}>
          <h2>Automatischer Bankabgleich</h2>
          <BankLinks initial={initialBank} key={tenantId} tenantId={tenantId} />
        </div>
        </div>
      )}
    </section>
  );
}

function StatementReview({ review, discard, confirm }: {
  review: { file: File; data: Result };
  discard: () => void;
  confirm: () => void;
}) {
  const [issuesOnly, filterIssues] = useState(false);
  const [limit, setLimit] = useState(40);
  const lines = review.data.lines;
  const period = useFinanceRange(lines.map((line) => line.date), "de-CH", "Buchungsdatum", () => {
    filterIssues(false);
    setLimit(40);
  });
  const shown = lines.map((line, index) => ({ line, position: index + 1 }))
    .filter(({ line }) => !line.date || period.contains(line.date));
  const ready = shown.filter(({ line }) => !line.reason).map(({ line }) => line);
  const issues = shown.filter(({ line }) => line.reason);
  const visible = issuesOnly ? issues : shown;
  const amount = sum(ready);

  return (
    <section aria-label="Vorschau Kontoauszug" className={s.statementReview}>
      {period.control}
      {period.active && <p>Undatierte Positionen bleiben sichtbar. Für den Import alle Monate auswählen.</p>}
      <div className={s.bar}>
        <div aria-live="polite">
          <h2>{issuesOnly
            ? `${issues.length} ${issues.length === 1 ? "Abweichung" : "Abweichungen"}`
            : `${ready.length} Treffer · ${amount}`}</h2>
          <p>{review.file.name} · {issuesOnly
            ? `${ready.length} Treffer ausgeblendet`
            : `${issues.length} nicht zugeordnet`}</p>
        </div>
        {issues.length > 0 && (
          <button type="button" aria-pressed={issuesOnly} onClick={() => {
            filterIssues(!issuesOnly);
            setLimit(40);
          }}>
            {issuesOnly ? "Alle Buchungen anzeigen" : "Nur Abweichungen anzeigen"}
          </button>
        )}
      </div>
      {!visible.length ? <p role="status">Keine Buchungen im gewählten Zeitraum.</p> : (
        <div className={s.scroll}>
          {visible.slice(0, limit).map(({ line, position }) => (
            <div key={position} className={s.receipt}>
              <div>
                <strong>{line.number || "Position " + position}</strong>
                <small>{line.reference}</small>
              </div>
              <div>
                <strong>{line.amountMinor == null ? "–" : money(line.amountMinor)}</strong>
                <small>{line.date ? dateLabel(line.date) + " · " : ""}{line.reason || "Passend"}</small>
              </div>
            </div>
          ))}
          {limit < visible.length && (
            <button type="button" onClick={() => setLimit((count) => count + 40)}>
              Weitere Buchungen anzeigen ({limit} von {visible.length})
            </button>
          )}
        </div>
      )}
      <div className={s.actions}>
        <button type="button" onClick={discard}>Vorschau verwerfen</button>
        {ready.length > 0 && !period.active && !issuesOnly && (
          <button type="button" className={s.primary} onClick={confirm}>
            {ready.length} Treffer verbuchen · {amount}
          </button>
        )}
      </div>
    </section>
  );
}
