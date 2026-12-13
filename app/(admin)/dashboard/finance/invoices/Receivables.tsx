"use client";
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
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [query, search] = useState("");
  const open = rows.filter((r) => r.status === "OPEN");
  const late = open.filter((r) => r.dueOn < day);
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
  const ready = review?.data.lines.filter((l) => !l.reason) ?? [];
  async function upload(file: File, token = "preview") {
    wait(true);
    set(null);
    tell("");
    try {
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
        tell(data.applied + " Zahlungen verbucht. Siehe Zahlungshistorie.");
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
          <h2>Bankabgleich</h2>
          <BankLinks key={tenantId} tenantId={tenantId} />
          <h2>Kontoauszug importieren</h2>
          <p>
            camt.053 oder camt.054 · XML bis 4 MB. Nur vollständige
            CHF-Zahlungen mit passendem Konto und eindeutiger Referenz werden
            zur Buchung vorgeschlagen.
          </p>
          <label className={s.drop}>
            <Upload size={18} /> Kontoauszug wählen
            <input
              type="file"
              accept=".xml"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload(file);
              }}
            />
          </label>
          <div role="status">{busy ? "Bitte warten …" : message}</div>
          {review && (
            <>
              <h2>
                {ready.length} Treffer · {sum(ready)}
              </h2>
              <p>
                {review.file.name} · {review.data.lines.length - ready.length}{" "}
                nicht zugeordnet
              </p>
              <div className={s.scroll}>
                {review.data.lines.map((l, i) => (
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
              {ready.length > 0 && (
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
