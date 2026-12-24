"use client";

import { useState } from "react";
import {
  dateLabel, eligible, labels, money, type Operation, type Row,
} from "@/lib/finance/invoicing/model";
import { Paged } from "./GroupPicker";
import styles from "./invoices.module.css";

const descriptions: Record<Operation, string> = {
  send: "Einzelversand mit PDF",
  remind: "Original-PDF ohne Gebühren",
  paid: "Vollständiger Zahlungseingang",
  void: "Nicht rückgängig zu machen",
};

export function canOperate(rows: Row[], action: Operation, day: string) {
  if (!rows.length || (rows.length > 1 && (action === "paid" || action === "void"))) return false;
  return rows.every(row => eligible(row, action, day));
}

type Props = {
  rows: Row[];
  limit: number;
  picked: string[];
  chosen: Row[];
  day: string;
  pick: (ids: string[]) => void;
  execute: (action: Operation) => void;
};

type Review = { action: Operation; snapshot: Row[]; selection: string[] };

export function InvoiceListSelection({ rows, limit, picked, chosen, day, pick, execute }: Props) {
  const [shownOnly, setShownOnly] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [query, setQuery] = useState("");
  const [undo, setUndo] = useState<{ before: Row[]; after: string[] } | null>(null);
  const paginated = rows.length > limit;
  const scope = shownOnly && paginated ? rows.slice(0, limit) : rows;
  const total = chosen.reduce((sum, row) => sum + row.amountMinor, 0);
  const current = review?.selection === picked ? review : null;
  const valid = current && current.snapshot.length === chosen.length &&
    chosen.length === picked.length && chosen.every((row, index) => row === current.snapshot[index]) &&
    canOperate(chosen, current.action, day);
  const available = undo?.after === picked ? new Set(rows) : null;
  const term = query.trim().toLowerCase();
  const results = current && term
    ? chosen.filter(row => [row.number, row.batch, row.name, row.email].join(" ").toLowerCase().includes(term))
    : chosen;

  function replace(next: Row[]) {
    const ids = next.map(row => row.id);
    setUndo({ before: chosen, after: ids });
    setReview(null);
    pick(ids);
  }

  return (
    <>
      {!current && (
        <div className={styles.groupBar} role="group" aria-label="Rechnungsauswahl">
          <div className={styles.bar}>
            <strong>{chosen.length ? "Auswahl ersetzen" : "Rechnungen auswählen"}</strong>
            {paginated && (
              <select aria-label="Auswahlbereich" value={shownOnly ? "shown" : "all"}
                onChange={event => setShownOnly(event.target.value === "shown")}>
                <option value="all">Alle Treffer ({rows.length})</option>
                <option value="shown">Nur angezeigte ({limit})</option>
              </select>
            )}
          </div>
          <div className={styles.actions}>
            {(["send", "remind"] as const).map(action => {
              const candidates = scope.filter(row => eligible(row, action, day));
              return (
                <button key={action} type="button" disabled={!candidates.length}
                  onClick={() => replace(candidates)}>
                  {action === "send" ? "Für Versand" : "Zum Erinnern"} wählen ({candidates.length})
                </button>
              );
            })}
            {picked.length > 0 && (
              <button type="button" onClick={() => replace([])}>Auswahl aufheben</button>
            )}
            {undo?.after === picked && undo.before.every(row => available?.has(row) && row.status === "OPEN" && !row.dispatch) && (
              <button type="button" onClick={() => {
                pick(undo.before.map(row => row.id));
                setUndo(null);
              }}>Rückgängig</button>
            )}
          </div>
          <small>Suche, Status und Zeitraum setzen die Auswahl zurück.</small>
        </div>
      )}
      {picked.length > 0 && (
        <div className={styles.note}>
          <h2 className={styles.selectionTotal} aria-live="polite" aria-atomic="true">
            <span>{chosen.length} ausgewählt</span><span>{money(total)}</span>
          </h2>
          {current ? (
            <>
              <p>{labels[current.action]} bestätigen · {descriptions[current.action]}</p>
              {!valid ? (
                <p role="alert">Die Rechnungen haben sich geändert. Bitte die Auswahl erneut prüfen.</p>
              ) : (
                <>
                  {chosen.length > 25 && (
                    <label>
                      Auswahl durchsuchen
                      <input type="search" placeholder="Name, Nummer, E-Mail oder Lauf"
                        value={query} onChange={event => setQuery(event.target.value)} />
                    </label>
                  )}
                  {results.length > 0 ? (
                    <Paged key={term} people={results} label="Rechnungen zur Prüfung" focusable
                      render={row => (
                        <article className={styles.operationRow} key={row.id}>
                          <div>
                            <b>{row.name}</b>
                            <small>{row.email || "Nur PDF"}</small>
                            <small>{row.number} · {row.batch} · Fällig {dateLabel(row.dueOn)}</small>
                          </div>
                          <strong>{money(row.amountMinor)}</strong>
                        </article>
                      )}
                    />
                  ) : <p role="status">Keine Treffer in der Auswahl.</p>}
                  {term && (
                    <div className={styles.bar}>
                      <span role="status">{results.length} von {chosen.length} · Auswahl unverändert</span>
                      <button type="button" onClick={() => setQuery("")}>Alle wieder anzeigen</button>
                    </div>
                  )}
                </>
              )}
              <div className={styles.actions}>
                <button type="button" onClick={() => setReview(null)}>Abbrechen</button>
                <button className={styles.primary} type="button" disabled={!valid || !!term}
                  onClick={() => { if (valid && !term) execute(current.action); }}>
                  Jetzt bestätigen ({chosen.length})
                </button>
              </div>
            </>
          ) : (
            <>
              {chosen.length !== picked.length && (
                <p role="alert">Die Auswahl enthält nicht mehr verfügbare Rechnungen. Bitte neu auswählen.</p>
              )}
              <div className={styles.actions}>
                {(Object.keys(labels) as Operation[]).map(action => (
                  <button key={action} type="button"
                    disabled={chosen.length !== picked.length || !canOperate(chosen, action, day)}
                    onClick={() => {
                      setQuery("");
                      setReview({ action, snapshot: chosen, selection: picked });
                    }}>
                    {labels[action]}
                  </button>
                ))}
              </div>
              {chosen.length > 1 && !canOperate(chosen, "send", day) && !canOperate(chosen, "remind", day) && (
                <p role="status">Für diese Auswahl ist keine gemeinsame Aktion möglich. Bitte Versand und Erinnerungen getrennt auswählen.</p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
