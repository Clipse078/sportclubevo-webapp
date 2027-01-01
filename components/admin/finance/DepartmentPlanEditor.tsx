"use client";
import { flushSync } from "react-dom";
import { useEffect, useState, useId } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  allocationProblem,
  distribution,
  type AllocationState,
  type Distribution,
} from "@/lib/finance/budget/allocations";
import { TeamAllocationReview } from "./TeamAllocationReview";
import { AllocationGraph } from "./AllocationGraph";
import s from "./budgetReview.module.css";

type Entry = {
  name: string;
  amount: string;
  teams: { id: string; name: string; amount: string }[];
};
const blank = (): Entry => ({ name: "", amount: "", teams: [] });
const display = (rows: Distribution) =>
  rows.map((r) => ({
    name: r.name,
    amount: String(r.amountMinor / 100),
    teams: r.teams.map((t) => ({
      id: t.id,
      name: t.name,
      amount: String(t.amountMinor / 100),
    })),
  }));

function minor(value: string) {
  const raw = value.trim().replace(",", ".");
  const clean = /^\d{1,3}(?:['’]\d{3})+(?:\.\d{1,2})?$/.test(raw)
    ? raw.replace(/['’]/g, "")
    : raw;
  return /^\d{1,10}(?:\.\d{1,2})?$/.test(clean)
    ? Math.round(Number(clean) * 100)
    : null;
}
function parse(rows: Entry[]) {
  return rows.map((row) => ({
    name: row.name.trim(),
    amountMinor: minor(row.amount) ?? -1,
    teams: row.teams.map((t) => ({
      id: t.id,
      name: t.name,
      amountMinor: minor(t.amount) ?? -1,
    })),
  }));
}

import type { DepartmentPlanProps } from "./DepartmentPlan";

export function DepartmentPlanEditor({
  open: opened,
  expenses,
  currency,
  locale,
  version,
  load,
  persist,
  onDirty,
  readOnly,
  pending,
}: DepartmentPlanProps & {open:boolean}) {
  const list = useId();
  const [editing, setEditing] = useState("");
  const [data, setData] = useState<AllocationState>();
  const [rows, setRows] = useState<Entry[]>([blank()]);
  const [busy, setBusy] = useState(Boolean(load));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [reviewStale, setReviewStale] = useState(false);
  const locked = readOnly || data?.editable === false;
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const number = (n: number) => (n % 100 ? decimal : format).format(n / 100);
  const money = (n: number) => number(n) + " " + currency;
  const parsed = parse(rows);
  const remaining =
    expenses - parsed.reduce((a, r) => a + Math.max(0, r.amountMinor), 0);
  const issue = allocationProblem(parsed, expenses);
  const valid = !issue && distribution.safeParse(parsed).success;
  const incomplete = parsed.some(
    (r) => r.amountMinor < 0 || r.teams.some((t) => t.amountMinor < 0),
  );
  const taken = new Set(parsed.flatMap((r) => r.teams.map((t) => t.id)));
  function replace(next: Entry[], changed = true) {
    setRows(next);
    setDirty(changed);
    onDirty?.(changed);
    setError("");
  }
  function change(i: number, patch: Partial<Entry>) {
    replace(rows.map((r, index) => (index === i ? { ...r, ...patch } : r)));
  }
  async function refresh() {
    if (!load || busy) return;
    setBusy(true);
    try {
      const result = await load(version);
      setData(result);
      setReviewStale(false);
      replace(display(result.rows), false);
    } catch {
      setReviewStale(true);
      setError("Aufteilung konnte nicht geladen werden.");
    } finally {
      setBusy(false);
    }
  }
  // The editor is mounted only on the first deliberate disclosure. An
  // interrupted request cannot replace rows in a different budget version.
  useEffect(() => {
    if (!opened || !load || data) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setBusy(true);
      try {
        const result = await load(version);
        if (cancelled) return;
        setData(result);
        setReviewStale(false);
        setRows(display(result.rows));
        setDirty(false);
        onDirty?.(false);
        setError("");
      } catch {
        if (!cancelled) {
          setReviewStale(true);
          setError("Aufteilung konnte nicht geladen werden.");
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    });
    return () => { cancelled = true; };
  }, [opened, load, version, data, onDirty]);
  async function save() {
    if (!data || !persist || busy || locked || pending || !valid) return;
    setBusy(true);
    try {
      const result = await persist(version, data.revision, expenses, parsed);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setData({ ...data, ...result });
      // Team lifecycle can have changed while editing; re-check explicitly.
      setReviewStale(true);
      replace(display(result.rows), false);
    } catch {
      setError("Speichern fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      setBusy(false);
    }
  }
  async function open(file: File) {
    setBusy(true);
    try {
      if (file.size > 1048576) throw Error();
      const input = JSON.parse(await file.text());
      if (
        input.version !== version ||
        input.currency !== currency ||
        !Array.isArray(input.rows)
      )
        throw Error();
      const imported = distribution.parse(
        parse(input.rows.map((r: Entry) => ({ ...r, teams: r.teams ?? [] }))),
      );
      if (rows.length && !window.confirm("Aktuelle Aufteilung ersetzen?"))
        return;
      replace(display(imported));
    } catch {
      setError("Bitte eine gültige Aufteilung dieser Budgetversion wählen.");
    } finally {
      setBusy(false);
    }
  }
  function amount(
    label: string,
    value: string,
    update: (value: string) => void,
  ) {
    return (
      <input
        aria-label={label + " in " + currency}
        inputMode="decimal"
        placeholder={"0 " + currency}
        maxLength={16}
        onFocus={(event) => {
          // Switch to raw digits before the browser selects text for replacement.
          flushSync(() => setEditing(label));
          event.currentTarget.select();
        }}
        onBlur={() => setEditing("")}
        value={
          editing === label || minor(value) === null
            ? value
            : number(minor(value)!)
        }
        aria-invalid={!!value && minor(value) === null}
        onChange={(e) => update(e.target.value)}
      />
    );
  }
  return (
    <>
      {error && (
        <p role="alert" className={s.negative}>
          {error}{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!dirty || window.confirm("Änderungen verwerfen?"))
                void refresh();
            }}
          >
            Neu laden
          </button>
        </p>
      )}
      {load && !data ? (
        busy && <p role="status">Aufteilung wird geladen …</p>
      ) : (
        <>
          <p>
            Teamanteile sind im Abteilungsbudget enthalten. Das Vereinsbudget
            bleibt unverändert.
          </p>
          <div className={s.balance}>
            <span>
              Verteilt <strong>{money(expenses - remaining)}</strong>
            </span>
            <div className={s.track}>
              <span
                style={{
                  width:
                    (expenses > 0
                      ? Math.min(100, (100 * (expenses - remaining)) / expenses)
                      : 0) + "%",
                }}
              />
            </div>
            <span
              role="status"
              className={
                remaining < 0
                  ? s.negative
                  : remaining === 0 && valid
                    ? s.positive
                    : undefined
              }
            >
              {remaining < 0
                ? "Über Budget · " + money(-remaining)
                : remaining === 0 && valid
                  ? "Vollständig verteilt"
                  : "Noch zu verteilen · " + money(remaining)}
            </span>
          </div>
          <AllocationGraph
            rows={parsed}
            expenses={expenses}
            money={money}
            locale={locale}
          />
          {data && <TeamAllocationReview data={data} money={money} dirty={dirty} busy={busy} stale={reviewStale} onRefresh={() => void refresh()} />}
          <datalist id={list}>
            {data?.departments.map((name, i) => (
              <option key={i} value={name} />
            ))}
          </datalist>
          <fieldset className={s.editor} disabled={busy || locked}>
            {rows.map((row, i) => {
              const entry = parsed[i];
              const left =
                entry.amountMinor -
                entry.teams.reduce((a, t) => a + Math.max(0, t.amountMinor), 0);
              const update = (
                j: number,
                patch: Partial<Entry["teams"][number]>,
              ) =>
                change(i, {
                  teams: row.teams.map((t, index) =>
                    index === j ? { ...t, ...patch } : t,
                  ),
                });
              return (
                <div key={i} className={s.group}>
                  <div className={s.labels}>
                    <b>Abteilung {i + 1}</b>
                    <span>Budget · {currency}</span>
                  </div>
                  <div className={s.row}>
                    <input
                      aria-label={"Abteilung " + (i + 1)}
                      list={list}
                      placeholder="Abteilung"
                      maxLength={90}
                      value={row.name}
                      onChange={(e) => change(i, { name: e.target.value })}
                    />
                    {amount("Betrag " + (i + 1), row.amount, (v) =>
                      change(i, { amount: v }),
                    )}
                    <span>
                      {expenses > 0 && entry.amountMinor >= 0
                        ? format.format((entry.amountMinor * 100) / expenses) +
                          " %"
                        : "—"}
                    </span>
                    {!locked && (
                      <button
                        type="button"
                        aria-label={"Abteilung " + (i + 1) + " entfernen"}
                        onClick={() => {
                          if (
                            !row.teams.length ||
                            window.confirm(
                              "Abteilung mit allen Teamanteilen entfernen?",
                            )
                          )
                            replace(rows.filter((_, index) => index !== i));
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {row.teams.length > 0 && (
                    <div className={s.labels}>
                      <b>Teams</b>
                      <span>Anteil · {currency}</span>
                    </div>
                  )}
                  {row.teams.map((team, j) => {
                    const label = "Team " + (i + 1) + "." + (j + 1);
                    return (
                      <div className={s.teamLine} key={j}>
                        <select
                          aria-label={label}
                          value={team.id}
                          onChange={(e) =>
                            update(j, {
                              id: e.target.value,
                              name: e.target.selectedOptions[0].text,
                            })
                          }
                        >
                          <option value="">Team auswählen</option>
                          {team.id &&
                            !data?.teams.some((t) => t.id === team.id) && (
                              <option value={team.id}>
                                {team.name} · {data?.inactiveTeams?.some((t) => t.id === team.id) ? "inaktiv" : "Zuordnung prüfen"}
                              </option>
                            )}
                          {data?.teams.map((t) => (
                            <option
                              key={t.id}
                              value={t.id}
                              disabled={taken.has(t.id) && team.id !== t.id}
                            >
                              {t.name}
                            </option>
                          ))}
                        </select>
                        {amount(label + " Anteil", team.amount, (v) =>
                          update(j, { amount: v }),
                        )}
                        <span>
                          {entry.amountMinor > 0 &&
                          entry.teams[j].amountMinor >= 0
                            ? format.format(
                                (entry.teams[j].amountMinor * 100) /
                                  entry.amountMinor,
                              ) + " %"
                            : "—"}
                        </span>
                        {!locked && (
                          <button
                            type="button"
                            aria-label={label + " entfernen"}
                            onClick={() =>
                              change(i, {
                                teams: row.teams.filter(
                                  (_, index) => index !== j,
                                ),
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <div className={s.groupFoot}>
                    {!locked &&
                      !!data?.teams.length &&
                      data.teams.some((t) => !taken.has(t.id)) && (
                        <button
                          type="button"
                          disabled={row.teams.length >= 200}
                          onClick={() =>
                            change(i, {
                              teams: [
                                ...row.teams,
                                { name: "", amount: "", id: "" },
                              ],
                            })
                          }
                        >
                          <Plus size={16} /> Team
                        </button>
                      )}
                    {entry.amountMinor >= 0 && (
                      <span className={left < 0 ? s.negative : undefined}>
                        {left < 0 ? "Überzogen" : "Rest Abteilung"} ·{" "}
                        <b>{money(Math.abs(left))}</b>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {!locked && (
              <div className={s.actions}>
                <button
                  type="button"
                  disabled={rows.length >= 100}
                  onClick={() => replace([...rows, blank()])}
                >
                  <Plus size={16} /> Abteilung
                </button>
                {valid && (
                  <a
                    href={
                      "data:application/json;charset=utf-8," +
                      encodeURIComponent(
                        JSON.stringify({ version, currency, rows }),
                      )
                    }
                    download="Abteilungen.json"
                  >
                    Datei sichern
                  </a>
                )}
                <label>
                  Datei öffnen
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void open(file);
                    }}
                  />
                </label>
              </div>
            )}
          </fieldset>
          <div className={s.saveBar}>
            <span aria-live="polite">
              {locked
                ? rows.length
                  ? "Schreibgeschützt"
                  : "Keine Aufteilung"
                : pending
                  ? "Budgetpositionen zuerst speichern."
                  : busy
                    ? "Bitte warten …"
                    : dirty
                      ? issue ||
                        (incomplete
                          ? "Beträge mit maximal zwei Nachkommastellen eingeben."
                          : "Ungespeicherte Änderungen")
                      : rows.length
                        ? "Gespeichert"
                        : "Noch keine Abteilung zugeteilt"}
            </span>
            {dirty && data && (
              <button
                type="button"
                disabled={busy}
                onClick={() => replace(display(data.rows), false)}
              >
                Verwerfen
              </button>
            )}
            {!locked && persist && (
              <button
                className={s.commit}
                type="button"
                disabled={busy || pending || !dirty || !valid}
                onClick={save}
              >
                Aufteilung speichern
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
