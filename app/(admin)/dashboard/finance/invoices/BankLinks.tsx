"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Landmark, RefreshCw } from "lucide-react";
import { money, dateLabel } from "@/lib/finance/invoicing/model";
import { bankOverview, changeBank } from "./bank-actions";
import s from "./invoices.module.css";

export type BankOverview = Awaited<ReturnType<typeof bankOverview>>;

export function BankLinks({ tenantId, initial }: { tenantId: string; initial?: BankOverview | null }) {
  const router = useRouter();
  const [data, set] = useState<BankOverview | null>(initial ?? null);
  const [failed, setFailed] = useState(initial === null);
  const [attempt, retry] = useState(0);
  const [confirming, confirmBank] = useState(false);
  const [bank, choose] = useState("");
  const [busy, wait] = useState(false);
  const [notice, tell] = useState("");
  useEffect(() => {
    if (initial !== undefined && attempt === 0) return;
    let current = true;
    setFailed(false);
    bankOverview(tenantId)
      .then((d) => {
        if (current) set(d);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [tenantId, initial, attempt]);
  async function run(action: "connect" | "sync" | "stop", id: string) {
    if (
      action === "stop" &&
      !window.confirm(
        "Bankabruf stoppen und gespeicherte Auszugsübersichten entfernen? Bereits verbuchte Zahlungen bleiben erhalten.",
      )
    )
      return;
    confirmBank(false);
    wait(true);
    tell("");
    try {
      const r = await changeBank(tenantId, action, id);
      if (r.url) {
        window.location.assign(r.url);
        return;
      }
      tell(r.message ?? "");
      set(await bankOverview(tenantId));
      router.refresh();
    } catch {
      tell("Verbindungsstatus prüfen.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className={s.bankLinks}>
      <div role="status">
        {busy
          ? "Bitte warten …"
          : notice || (!data && !failed ? "Banken werden geladen …" : "")}
      </div>
      {failed && (
        <div className={s.guide} role="alert">
          Bankverbindungen konnten nicht geladen werden.{" "}
          <button type="button" onClick={() => retry((value) => value + 1)}>Erneut laden</button>
        </div>
      )}
      {data &&
        (!data.banks.length && !data.links.length ? (
          <p>
            Der automatische Abruf ist noch nicht freigeschaltet. Mit einer Datei aus Ihrem E-Banking können Sie Zahlungen schon jetzt prüfen.
          </p>
        ) : (
          <>
            {data.links.map((l) => (
              <div key={l.id} className={s.bankLink}>
                <div className={s.bar}>
                  <h2>{l.bank}</h2>
                  <small>
                    {l.state === "ACTIVE"
                      ? "Verbunden"
                      : l.state === "PENDING"
                        ? "Freigabe ausstehend"
                        : l.state === "STOPPED"
                          ? "Abruf gestoppt"
                          : "Abruf prüfen"}{" "}
                    ·{" "}
                    {l.last
                      ? new Date(l.last).toLocaleString("de-CH", {
                          timeZone: "Europe/Zurich", dateStyle: "medium", timeStyle: "short", hourCycle: "h23",
                        })
                      : "Noch kein Abruf"}
                  </small>
                </div>
                {l.accounts.map((a, i) => (
                  <div key={i} className={s.receipt}>
                    <div>
                      •••• {a.suffix}
                      <small>
                        Gebuchter Schlusssaldo · {dateLabel(a.date)}
                      </small>
                    </div>
                    <strong>{money(a.balance)}</strong>
                  </div>
                ))}
                {!l.accounts.length && (
                  <p>Kein bestätigter CHF-Schlusssaldo verfügbar.</p>
                )}
                {l.issues.length > 0 && (
                  <details>
                    <summary>
                      Letzte Abweichungen beim Import ({l.issues.length})
                    </summary>
                    {l.issues.map((r, i) => (
                      <div className={s.receipt} key={i}>
                        <div>
                          •••• {r.suffix} · {r.number ?? r.reference}
                          <small>{r.reason}</small>
                        </div>
                        <div>
                          {r.amount ? money(r.amount) : "–"}
                          <small>{r.date}</small>
                        </div>
                      </div>
                    ))}
                  </details>
                )}
                <div className={s.actions}>
                  {l.own && data.banks.some(p=>p.id===l.provider) && l.state !== "STOPPED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run("sync", l.id)}
                    >
                      <RefreshCw size={15} />
                      {l.state === "PENDING"
                        ? "Freigabe prüfen und Abruf starten"
                        : "Jetzt abgleichen"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run("stop", l.id)}
                  >
                    {l.state === "STOPPED" ? "Trennung erneut versuchen" : "Trennen"}
                  </button>
                </div>
              </div>
            ))}
            {data.banks.length>0 && <div className={s.bar}>
              <select
                aria-label="Bank wählen"
                value={bank}
                disabled={busy}
                onChange={(e) => {confirmBank(false); choose(e.target.value);}}
              >
                <option value="">Bank wählen</option>
                {data.banks.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    disabled={data.links.some(
                      (l) => l.own && l.provider === p.id,
                    )}
                  >
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={s.primary}
                disabled={!bank || busy || confirming}
                onClick={() => confirmBank(true)}
              >
                <Landmark size={16} />
                Verbindung prüfen
              </button>
            </div>}
            {confirming ? <div className={s.guide}>
              <h2>{data.banks.find(p=>p.id===bank)?.name} verbinden</h2>
              <p>SIX bLink erhält Ihre SCE-Anmelde-E-Mail. Melden Sie sich nur bei Ihrer Bank an und geben Sie ausschliesslich das gewünschte Vereinskonto zum Lesen frei.</p>
              <p>SCE liest Auszüge und markiert eindeutig zugeordnete CHF-Vollzahlungen automatisch als bezahlt. SCE darf keine Überweisungen auslösen.</p>
              <p>Nach der Rückkehr hier «Freigabe prüfen und Abruf starten» wählen. Den Abruf können Sie hier trennen.</p>
              <div className={s.actions}>
                <button type="button" disabled={busy} onClick={()=>confirmBank(false)}>Abbrechen</button>
                <button type="button" className={s.primary} disabled={busy} onClick={()=>run("connect",bank)}>Weiter zur Bank</button>
              </div>
            </div> : <p>Ihre Bank fehlt? Verwenden Sie den Dateiimport. Geben Sie in SCE nie Bankpasswörter oder Sicherheitscodes ein.</p>}
          </>
        ))}
    </section>
  );
}
