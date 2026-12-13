"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { RunSummary } from "@/lib/finance/invoicing/runs";
import { readInvoiceRuns, runInvoiceCommand } from "./actions";
import s from "./invoices.module.css";

export function RunStatus({
  tenantId,
  initial,
  open,
}: {
  tenantId: string;
  initial: RunSummary[];
  open: (batch: string) => void;
}) {
  const [runs, set] = useState(initial);
  const [error, fail] = useState("");
  const [working, busy] = useState(false);
  const [confirm, ask] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (!runs.some((r) => r.status === "queued")) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const next = await readInvoiceRuns(tenantId);
        if (!active) return;
        if (
          runs.some(
            (r) =>
              r.status === "queued" &&
              !next.some((n) => n.id === r.id && n.status === "queued"),
          )
        )
          router.refresh();
        set(next);
        fail("");
      } catch {
        if (active) fail("Status nicht verfügbar. Seite neu laden.");
      }
    }, 12000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [runs, tenantId, router]);
  async function control(run: RunSummary, action: "retry" | "stop") {
    if (action === "stop" && confirm !== run.id) {
      ask(run.id);
      return;
    }
    busy(true);
    fail("");
    try {
      const result = await runInvoiceCommand(tenantId, {
        kind: "control",
        id: run.id,
        version: run.version,
        action,
      });
      if (result.error) fail(result.error);
      set(await readInvoiceRuns(tenantId));
      router.refresh();
    } catch {
      fail("Status nicht bestätigt. Bitte neu laden.");
    } finally {
      busy(false);
      ask("");
    }
  }
  if (!runs.length) return null;
  return (
    <section className={s.card} aria-label="Rechnungsläufe">
      <div className={s.bar}>
        <h2>Rechnungsläufe</h2>
        <small>Versand separat</small>
      </div>
      {runs.map((run) => {
        const active = run.status === "queued",
          paused = run.status === "paused";
        return (
          <div className={s.run} key={run.id}>
            <div className={s.bar}>
              <strong>{run.batch}</strong>
              <span data-paused={paused}>
                {active
                  ? run.processed
                    ? "In Arbeit"
                    : "Vorgemerkt"
                  : paused
                    ? "Pausiert"
                    : run.status === "done"
                      ? "Abgeschlossen"
                      : "Gestoppt"}
              </span>
            </div>
            {(active || paused) && (
              <progress
                aria-label={run.batch}
                value={run.processed}
                max={run.total}
              />
            )}
            <div className={s.bar}>
              <div aria-live={active ? "polite" : "off"}>
                <strong>
                  {run.processed} / {run.total} geprüft
                </strong>
                <p>
                  {run.issued} neu · {run.processed - run.issued} bereits
                  vorhanden · {run.total - run.processed} unverarbeitet
                </p>
              </div>
              {run.processed > 0 && (
                <button
                  onClick={() => {
                    router.refresh();
                    open(run.batch);
                  }}
                >
                  Rechnungen anzeigen
                </button>
              )}
            </div>
            {active && (
              <small>
                Sie können die Seite schliessen. Der Lauf wird im Hintergrund
                verarbeitet.
              </small>
            )}
            {paused && (
              <>
                <p className={s.error}>{run.problem}</p>
                {confirm === run.id && (
                  <p>
                    Unverarbeitete Aufträge verwerfen? Bereits erstellte
                    Rechnungen bleiben erhalten.
                  </p>
                )}
                <div className={s.actions}>
                  {confirm !== run.id ? (
                    <button
                      className={s.primary}
                      disabled={working}
                      onClick={() => control(run, "retry")}
                    >
                      Fortsetzen
                    </button>
                  ) : (
                    <button onClick={() => ask("")}>Abbrechen</button>
                  )}
                  <button
                    disabled={working}
                    onClick={() => control(run, "stop")}
                  >
                    {confirm === run.id ? "Stopp bestätigen" : "Lauf stoppen"}
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
