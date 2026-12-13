"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  kinds,
  type Tariff,
  type Extra,
} from "@/lib/finance/invoicing/pricing";
import { rappen, money, type Contact } from "@/lib/finance/invoicing/model";
import styles from "./invoices.module.css";

function Price({
  label,
  value,
  update,
  optional = false,
}: {
  label: string;
  value: number;
  update: (v: number) => void;
  optional?: boolean;
}) {
  const [input, setInput] = useState(value > 0 ? (value / 100).toFixed(2) : "");
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={input}
        placeholder="0.00"
        aria-invalid={value < 0}
        onChange={(e) => {
          const raw = e.target.value;
          setInput(raw);
          update(
            optional && /^(0([.,]0{1,2})?)?$/.test(raw) ? 0 : rappen(raw) || -1,
          );
        }}
      />
    </label>
  );
}
export function Tariffs({
  rules,
  setRules,
  people,
  save,
  dirty,
}: {
  rules: Tariff[];
  setRules: (rows: Tariff[]) => void;
  people: Contact[];
  save: () => void;
  dirty: boolean;
}) {
  const teams = new Map(
    people.flatMap((p) => (p.teams ?? []).map((t) => [t.id, t.name] as const)),
  );
  return (
    <div className={styles.card}>
      <h2>Mitgliedertarife</h2>
      <p>
        Genau ein Tarif je Mitglied. Massgebend sind das Alter am Rechnungstag
        und die aktiven Kader. Familienrabatt pro Person bestätigen.
      </p>
      {rules.map((r, i) => {
        const patch = (v: Partial<Tariff>) =>
          setRules(rules.map((old, j) => (j === i ? { ...old, ...v } : old)));
        return (
          <details
            key={i + "-" + rules.length}
            open={
              rules.length === 1 ||
              (dirty && i === rules.length - 1) ||
              undefined
            }
          >
            <summary className={styles.person}>
              {r.name || "Neuer Tarif"} ·{" "}
              {r.category ? kinds[r.category] : "Alle Kategorien"} ·{" "}
              {money(r.amountMinor)}
            </summary>
            <div className={styles.grid}>
              <label>
                Tarifname
                <input
                  value={r.name}
                  maxLength={44}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label>
                Mitgliedschaft
                <select
                  value={r.category}
                  onChange={(e) =>
                    patch({ category: e.target.value as Tariff["category"] })
                  }
                >
                  <option value="">Alle Kategorien</option>
                  {Object.entries(kinds).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Team
                <select
                  value={r.team}
                  onChange={(e) => patch({ team: e.target.value })}
                >
                  <option value="">Alle Teams</option>
                  {r.team && !teams.has(r.team) && (
                    <option value={r.team}>Team nicht verfügbar</option>
                  )}
                  {Array.from(teams, ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {(["min", "max"] as const).map((key) => (
                <label key={key}>
                  {key === "min" ? "Alter ab" : "Alter bis"}
                  <input
                    type="number"
                    min="0"
                    max="130"
                    placeholder="Offen"
                    value={r[key] ?? ""}
                    onChange={(e) =>
                      patch({
                        [key]:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
              <Price
                label="Beitrag (CHF)"
                value={r.amountMinor}
                update={(amountMinor) => patch({ amountMinor })}
              />
              <Price
                label="Familienrabatt (CHF)"
                value={r.discount}
                optional
                update={(discount) => patch({ discount })}
              />
            </div>
            <button onClick={() => setRules(rules.filter((_, j) => i !== j))}>
              <Trash2 size={15} />
              Tarif entfernen
            </button>
          </details>
        );
      })}
      <div className={styles.actions}>
        <button
          disabled={rules.length >= 40}
          onClick={() =>
            setRules([
              ...rules,
              {
                name: "",
                category: "",
                min: null,
                max: null,
                team: "",
                amountMinor: 0,
                discount: 0,
              },
            ])
          }
        >
          <Plus size={16} />
          Tarif hinzufügen
        </button>
        <button disabled={!dirty} onClick={save}>
          Tarife speichern
        </button>
      </div>
      {dirty && (
        <small>
          Ungespeicherte Tarife · Speichern aktualisiert die Vereinsliste für
          künftige Läufe.
        </small>
      )}
    </div>
  );
}
export function Extras({
  items,
  change,
  automatic,
}: {
  items: Extra[];
  change: (items: Extra[]) => void;
  automatic: boolean;
}) {
  const limit = automatic ? 3 : 5;
  const complete =
    items.length > 0 &&
    items.every(
      (i) =>
        i.name.trim() &&
        i.quantity >= 1 &&
        i.quantity <= 999 &&
        Number.isInteger(i.quantity) &&
        i.amountMinor > 0,
    );
  const total = items.reduce((sum, i) => sum + i.amountMinor * i.quantity, 0);
  return (
    <>
      <p>
        {automatic
          ? "Der Mitgliedertarif wird individuell berechnet. Zusatzpositionen gelten für alle ausgewählten Mitglieder."
          : "Die Positionen gelten für jede Rechnung. Preise in CHF inklusive allfälliger MWST."}
      </p>
      {items.map((item, i) => {
        const patch = (v: Partial<Extra>) =>
          change(items.map((row, j) => (i === j ? { ...row, ...v } : row)));
        return (
          <div className={styles.position} key={items.length + "-" + i}>
            <label>
              Position {i + 1}
              <input
                maxLength={44}
                placeholder={i ? "z. B. Trainingsshirt" : "z. B. Jahresbeitrag"}
                value={item.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Menge
              <input
                type="number"
                min={1}
                max={999}
                step={1}
                value={item.quantity || ""}
                onChange={(e) => patch({ quantity: Number(e.target.value) })}
              />
            </label>
            <Price
              label="Einzelpreis (CHF)"
              value={item.amountMinor}
              update={(amountMinor) => patch({ amountMinor })}
            />
            <strong>
              {item.amountMinor > 0 &&
              item.quantity > 0 &&
              Number.isInteger(item.quantity)
                ? money(item.amountMinor * item.quantity)
                : "–"}
            </strong>
            <button
              aria-label={"Position " + (i + 1) + " löschen"}
              onClick={() => change(items.filter((_, j) => i !== j))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        );
      })}
      <div className={styles.bar}>
        <button
          disabled={items.length >= limit}
          onClick={() =>
            change([...items, { name: "", amountMinor: 0, quantity: 1 }])
          }
        >
          <Plus size={16} />
          {automatic ? "Zusatzposition" : "Position"} hinzufügen ·{" "}
          {items.length}/{limit}
        </button>
        <strong aria-live="polite">
          {automatic ? "Zusätze" : "Total"} pro Rechnung ·{" "}
          {complete ? money(total) : items.length ? "–" : money(0)}
        </strong>
      </div>
    </>
  );
}
