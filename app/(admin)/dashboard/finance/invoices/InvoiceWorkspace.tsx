"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Download,
  FileText,
  Plus,
  Search,
  Settings2,
  Users,
} from "lucide-react";
import {
  quote,
  catalog,
  extrasSchema,
  type Tariff,
  type Extra,
} from "@/lib/finance/invoicing/pricing";
import { Tariffs, Extras } from "./TariffEditor";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import {
  dateLabel,
  debtorSchema,
  eligible,
  includedTax,
  issuerSchema,
  labels,
  money,
  rappen,
  termsSchema,
  type Contact,
  type Debtor,
  type Issuer,
  type Operation,
  type Row,
  type Terms,
} from "@/lib/finance/invoicing/model";
import { runInvoiceCommand } from "./actions";
import styles from "./invoices.module.css";

type Props = {
  tenantId: string;
  name: string;
  tariffs?: Tariff[];
  initial: Issuer | null;
  people: Contact[];
  rows: Row[];
  day: string;
};
const blank = {
  name: "",
  street: "",
  houseNumber: "",
  postalCode: "",
  city: "",
  countryCode: "CH",
};
const fields = {
  name: "Name / Organisation",
  street: "Strasse",
  houseNumber: "Nr.",
  postalCode: "PLZ",
  city: "Ort",
  countryCode: "Land (ISO)",
};
function Address({
  value,
  change,
}: {
  value: typeof blank;
  change: (patch: Partial<typeof blank>) => void;
}) {
  return (
    <div className={styles.grid}>
      {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
        <label key={key}>
          {fields[key]}
          <input
            value={value[key]}
            onChange={(e) =>
              change({
                [key]:
                  key === "countryCode"
                    ? e.target.value.toUpperCase()
                    : e.target.value,
              })
            }
          />
        </label>
      ))}
    </div>
  );
}
function state(row: Row, day: string) {
  if (row.status === "VOID") return "Storniert";
  if (row.status === "PAID") return "Bezahlt";
  if (row.dispatch) return "Versand prüfen";
  if (row.dueOn < day) return "Überfällig";
  return row.sent ? "Versendet" : "Erstellt";
}
const sum = (rows: Row[]) =>
  rows.reduce((total, r) => total + r.amountMinor, 0);
const manual: Contact = { ...blank, key: "manual", email: "" };
export function InvoiceWorkspace({
  tenantId,
  name,
  initial,
  tariffs = [],
  people,
  rows,
  day,
}: Props) {
  const router = useRouter();
  const [screen, go] = useState<"list" | "profile" | "new" | "review">(
    initial ? "list" : "profile",
  );
  const [issuer, setIssuer] = useState<Issuer>(
    initial ?? { ...blank, name, iban: "", vatId: "" },
  );
  const [terms, setTerms] = useState<Terms>({
    batch: "",
    title: "",
    service: "",
    amountMinor: 0,
    rate: "none",
    dueOn: new Date(Date.parse(day) + 30 * 86400000).toISOString().slice(0, 10),
  });
  const [amount, setAmount] = useState("");
  const [selected, setSelected] = useState<Contact[]>([]);
  const [category, setCategory] = useState("member");
  const [query, search] = useState("");
  const [filter, setFilter] = useState("");
  const [picked, pick] = useState<string[]>([]);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [busy, progress] = useState("");
  const [message, notice] = useState("");
  const [error, fail] = useState("");
  const [limit, setLimit] = useState(25);
  const [edit, setEdit] = useState("");
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const candidates =
    category === "manual"
      ? [manual]
      : people.filter(
          (p) => p.key.startsWith(category + ":") && matches(p.name, p.email),
        );
  const visible = rows.filter(
    (r) =>
      (!filter || state(r, day) === filter) &&
      matches(r.batch, r.title, r.number, r.name, r.reference, r.email),
  );
  const chosen = visible.filter((r) => picked.includes(r.id));
  const [saved, setSaved] = useState(tariffs);
  const [rules, setRules] = useState(tariffs);
  const [automatic, setAutomatic] = useState(false);
  const [extras, setExtras] = useState<Extra[]>([]);
  const dirty = JSON.stringify(saved) !== JSON.stringify(rules);
  const normalized = extrasSchema.safeParse(extras);
  const pricing = {
    automatic,
    extras: normalized.success ? normalized.data : extras,
  };
  const quotes = selected.map((p) =>
    quote(p, terms, pricing, saved, automatic && !!p.family),
  );
  const total = quotes.reduce((sum, q) => sum + q.amountMinor, 0);
  const runTerms = automatic
    ? { ...terms, amountMinor: quotes[0]?.amountMinor ?? 0 }
    : terms;
  async function saveRates() {
    const parsed = catalog.safeParse(rules);
    fail("");
    notice("");
    if (!parsed.success) {
      window.scrollTo(0, 0);
      return fail(
        "Eindeutige Tarifnamen, Altersgrenzen und Beiträge prüfen. Rabatt muss kleiner als der Beitrag sein.",
      );
    }
    progress("Tarife speichern …");
    try {
      const res = await runInvoiceCommand(tenantId, {
        kind: "tariffs",
        rules: parsed.data,
        previous: saved,
      });
      if (res.error) fail(res.error);
      else {
        setRules(parsed.data);
        setSaved(parsed.data);
        notice("Vereinstarife gespeichert.");
      }
    } catch {
      fail("Speichern nicht bestätigt. Seite neu laden.");
    } finally {
      progress("");
      window.scrollTo(0, 0);
    }
  }
  const invalid = selected.filter((p) => !debtorSchema.safeParse(p).success);
  const open = rows.filter((r) => r.status === "OPEN");
  const overdue = open.filter((r) => r.dueOn < day);
  const reset = () => {
    notice("");
    fail("");
    search("");
    pick([]);
    setLimit(25);
    setOperation(null);
  };
  const toggle = (p: Contact) => {
    setSelected(
      selected.some((s) => s.key === p.key)
        ? selected.filter((s) => s.key !== p.key)
        : [...selected, p],
    );
  };
  function review() {
    window.scrollTo(0, 0);
    fail("");
    if (!initial) {
      go("profile");
      return;
    }
    if (!selected.length || invalid.length)
      return fail("Empfänger auswählen und markierte Adressen prüfen.");
    if (automatic && dirty) return fail("Bitte Tarife zuerst speichern.");
    if (!normalized.success)
      return fail(
        "Zusatzpositionen prüfen: Name, Menge und Einzelpreis sind erforderlich.",
      );
    const problem = quotes.findIndex((q) => q.error);
    if (problem !== -1)
      return fail(selected[problem].name + " · " + quotes[problem].error);
    if (!termsSchema.safeParse(runTerms).success || terms.dueOn < day)
      return fail(
        "Lauf, Leistung, Zeitraum, positiven CHF-Betrag und Fälligkeit prüfen.",
      );
    if (terms.rate !== "none" && !issuer.vatId)
      return fail("Zuerst die MWST-Nummer in den Vereinsdaten hinterlegen.");
    go("review");
    window.scrollTo(0, 0);
  }
  async function execute() {
    if (busy) return;
    window.scrollTo(0, 0);
    notice("");
    fail("");
    progress("Wird verarbeitet …");
    let count = 0;
    try {
      if (screen === "profile") {
        const parsed = issuerSchema.safeParse(issuer);
        if (!parsed.success)
          return fail(
            "Vereinsdaten prüfen: " +
              parsed.error.issues
                .map(
                  (i) =>
                    fields[i.path[0] as keyof typeof fields] ??
                    (i.path[0] === "iban" ? "IBAN" : "MWST-Nr."),
                )
                .join(", "),
          );
        const res = await runInvoiceCommand(tenantId, {
          kind: "profile",
          issuer: parsed.data,
        });
        if (res.error) return fail(res.error);
        setIssuer(parsed.data);
        notice("Vereinsdaten gespeichert.");
      } else if (screen === "review") {
        for (let i = 0; i < selected.length; i += 10) {
          progress(i + " / " + selected.length + " erstellt oder geprüft");
          const res = await runInvoiceCommand(tenantId, {
            kind: "issue",
            issuer,
            terms: runTerms,
            pricing: {
              ...pricing,
              review: selected.slice(i, i + 10).map((p, j) => ({
                key: p.key,
                family: automatic && !!p.family,
                lines: quotes[i + j].lines,
              })),
            },
            debtors: selected.slice(i, i + 10),
          });
          if (res.error)
            return fail(
              count +
                " neu erstellt. " +
                res.error +
                " Lauf nach Korrektur fortsetzen.",
            );
          count += res.count ?? 0;
        }
        notice(
          count +
            " neu erstellt · " +
            (selected.length - count) +
            " bereits vorhanden. Kein E-Mail-Versand.",
        );
        setSelected([]);
        setLimit(25);
        search(terms.batch.trim().replace(/\s+/g, " "));
        setFilter("");
      } else if (operation) {
        for (const row of chosen) {
          progress(count + " / " + chosen.length + " verarbeitet");
          const res = await runInvoiceCommand(tenantId, {
            kind: "operate",
            action: operation,
            id: row.id,
          });
          if (res.error)
            return fail(
              count + " abgeschlossen. " + row.number + " · " + res.error,
            );
          count++;
        }
        notice(count + " abgeschlossen · " + labels[operation]);
      }
      go("list");
      window.scrollTo(0, 0);
    } catch {
      fail("Verbindung unterbrochen. Bitte Verlauf prüfen.");
    } finally {
      progress("");
      setOperation(null);
      pick([]);
      router.refresh();
    }
  }
  const updating = selected.find((s) => s.key === edit);
  const updateContact = (patch: Partial<Debtor>) =>
    setSelected(selected.map((p) => (p.key === edit ? { ...p, ...patch } : p)));
  return (
    <section className={styles.root} aria-busy={!!busy}>
      <header className={styles.bar}>
        <div>
          <small>{name} · CHF</small>
          <h1>
            {screen === "profile"
              ? "Rechnungssteller"
              : screen === "list"
                ? "Rechnungen"
                : screen === "new"
                  ? "Neue Rechnung"
                  : "Lauf prüfen"}
          </h1>
        </div>
        {screen === "list" ? (
          <div className={styles.actions}>
            <button
              disabled={!!busy}
              onClick={() => {
                reset();
                go("profile");
              }}
            >
              <Settings2 size={16} />
              Vereinsdaten
            </button>
            <button
              className={styles.primary}
              disabled={!!busy}
              onClick={() => {
                reset();
                go("new");
              }}
            >
              <Plus size={16} />
              Rechnung erstellen
            </button>
          </div>
        ) : (
          <button
            disabled={!!busy}
            onClick={() => {
              reset();
              if (screen === "profile" && initial) setIssuer(initial);
              go(screen === "review" ? "new" : "list");
            }}
          >
            <ChevronLeft size={16} />
            Zurück
          </button>
        )}
      </header>
      {message && (
        <p role="status" className={styles.note}>
          {message}
        </p>
      )}
      {busy && (
        <p role="status" className={styles.note}>
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <fieldset disabled={!!busy}>
        {screen === "profile" && (
          <div className={styles.card}>
            <h2>Vereinsadresse und Zahlungskonto</h2>
            <p>
              Kontoinhaber gemäss Bankangaben. Änderungen gelten nur für neue
              Rechnungen.
            </p>
            <Address
              value={issuer}
              change={(patch) => setIssuer({ ...issuer, ...patch })}
            />
            <div className={styles.grid}>
              <label>
                IBAN oder QR-IBAN (CH / LI)
                <input
                  value={issuer.iban}
                  onChange={(e) =>
                    setIssuer({ ...issuer, iban: e.target.value })
                  }
                />
              </label>
              <label>
                MWST-Nr. (optional)
                <input
                  placeholder="CHE-123.456.789 MWST"
                  value={issuer.vatId}
                  onChange={(e) =>
                    setIssuer({ ...issuer, vatId: e.target.value })
                  }
                />
              </label>
            </div>
            <button className={styles.primary} onClick={execute}>
              Vereinsdaten speichern
            </button>
          </div>
        )}
        {screen === "new" && (
          <>
            <div className={styles.card}>
              <h2>1 · Rechnungsdetails</h2>
              <div className={styles.actions}>
                <button
                  aria-pressed={!automatic}
                  onClick={() => setAutomatic(false)}
                >
                  Einheitlicher Betrag
                </button>
                <button
                  aria-pressed={automatic}
                  onClick={() => setAutomatic(true)}
                >
                  Mitgliedertarife
                </button>
              </div>
              <div className={styles.grid}>
                <label>
                  Rechnungslauf
                  <input
                    placeholder="Mitglieder 2027"
                    value={terms.batch}
                    onChange={(e) =>
                      setTerms({ ...terms, batch: e.target.value })
                    }
                  />
                </label>
                <label>
                  Leistung
                  <input
                    placeholder="Mitgliederbeitrag"
                    value={terms.title}
                    onChange={(e) =>
                      setTerms({ ...terms, title: e.target.value })
                    }
                  />
                </label>
                <label>
                  Leistungszeitraum
                  <input
                    placeholder="Saison 2026/27"
                    value={terms.service}
                    onChange={(e) =>
                      setTerms({ ...terms, service: e.target.value })
                    }
                  />
                </label>
                {!automatic && (
                  <label>
                    Bruttobetrag pro Rechnung (CHF)
                    <input
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setTerms({
                          ...terms,
                          amountMinor: rappen(e.target.value),
                        });
                      }}
                    />
                  </label>
                )}
                <label>
                  MWST
                  <select
                    value={terms.rate}
                    onChange={(e) =>
                      setTerms({
                        ...terms,
                        rate: e.target.value as Terms["rate"],
                      })
                    }
                  >
                    <option value="none">Ohne MWST-Ausweis</option>
                    {["81", "26", "38"].map((n) => (
                      <option key={n} value={n}>
                        Inkl. {Number(n) / 10} %
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Fällig am
                  <input
                    type="date"
                    min={day}
                    value={terms.dueOn}
                    onChange={(e) =>
                      setTerms({ ...terms, dueOn: e.target.value })
                    }
                  />
                </label>
              </div>
              {automatic && (
                <Tariffs
                  rules={rules}
                  setRules={setRules}
                  people={people}
                  dirty={dirty}
                  save={saveRates}
                />
              )}
              <Extras items={extras} change={setExtras} />
              <small>
                Pro Lauf und Empfänger wird nur eine Rechnung erstellt. Für eine
                neue Forderung einen neuen Lauf wählen.
              </small>
            </div>
            <div className={styles.card}>
              <h2>2 · Empfänger</h2>
              <div className={styles.actions}>
                {["Mitglieder", "Sponsoren", "Andere"].map((title, i) => {
                  const key = ["member", "sponsor", "manual"][i];
                  return (
                    <button
                      key={key}
                      aria-pressed={category === key}
                      onClick={() => {
                        setCategory(key);
                        search("");
                        setLimit(25);
                      }}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
              {category !== "manual" && (
                <div className={styles.bar}>
                  <input
                    type="search"
                    aria-label="Empfänger suchen"
                    placeholder="Name oder E-Mail"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <button
                    disabled={!candidates.length}
                    onClick={() =>
                      setSelected([
                        ...new Map(
                          [...candidates, ...selected].map((p) => [p.key, p]),
                        ).values(),
                      ])
                    }
                  >
                    <Users size={16} />
                    Alle {candidates.length} auswählen
                  </button>
                </div>
              )}
              <div className={styles.scroll}>
                {candidates.slice(0, limit).map((p) => (
                  <label key={p.key} className={styles.person}>
                    <SceCheckbox
                      checked={selected.some((s) => s.key === p.key)}
                      onChange={() => {
                        toggle(p);
                        if (p.key === "manual") setEdit(p.key);
                      }}
                    />
                    <PersonAvatar
                      name={p.name || "Kontakt"}
                      imageUrl={p.imageUrl}
                      size={32}
                    />
                    {p.name || "Manueller Kontakt"}
                  </label>
                ))}
                {!candidates.length && <p>Keine verfügbaren Kontakte.</p>}
                {candidates.length > limit && (
                  <button onClick={() => setLimit(limit + 50)}>
                    Weitere anzeigen
                  </button>
                )}
              </div>
              <div className={styles.bar}>
                <h2>
                  {selected.length} ausgewählt · {money(total)}
                </h2>
                <button
                  onClick={() => {
                    setSelected([]);
                    setEdit("");
                  }}
                >
                  Auswahl löschen
                </button>
              </div>
              {automatic && selected.length > 0 && (
                <small>
                  Person auswählen, um die Rechnungsadresse oder den
                  Familienrabatt zu prüfen.
                </small>
              )}
              {invalid.length > 0 && (
                <p className={styles.error}>
                  {invalid.length} unvollständig · Rechnungsadressen ergänzen
                </p>
              )}
              <div className={styles.scroll}>
                {selected.map((p, i) => (
                  <button
                    key={p.key}
                    className={styles.contact}
                    onClick={() => setEdit(p.key)}
                  >
                    <PersonAvatar
                      name={p.name || "Kontakt"}
                      imageUrl={p.imageUrl}
                      size={28}
                    />
                    {p.name || "Kontakt"} ·{" "}
                    {invalid.includes(p)
                      ? "Adresse prüfen"
                      : quotes[i].error || money(quotes[i].amountMinor)}{" "}
                    {automatic && p.family ? " · Familienrabatt" : ""}
                  </button>
                ))}
              </div>
              {updating && (
                <div className={styles.note}>
                  <h2>Rechnungsadresse für diesen Lauf</h2>
                  {automatic && updating.key.startsWith("member:") && (
                    <label className={styles.person}>
                      <SceCheckbox
                        checked={!!updating.family}
                        onChange={(e) =>
                          setSelected(
                            selected.map((p) =>
                              p.key === edit
                                ? { ...p, family: e.target.checked }
                                : p,
                            ),
                          )
                        }
                      />
                      Familienrabatt für {updating.name} bestätigt
                    </label>
                  )}
                  <Address value={updating} change={updateContact} />
                  <label>
                    E-Mail (leer für PDF)
                    <input
                      type="email"
                      value={updating.email}
                      onChange={(e) => updateContact({ email: e.target.value })}
                    />
                  </label>
                  <button onClick={() => setEdit("")}>Fertig</button>
                </div>
              )}
              <button className={styles.primary} onClick={review}>
                Lauf prüfen
              </button>
            </div>
          </>
        )}
        {screen === "review" && (
          <div className={styles.card}>
            <h2>
              {terms.batch} · {selected.length} Rechnungen · {money(total)}
            </h2>
            <p>
              {issuer.name} · {issuer.iban}
            </p>
            <p>
              {terms.title} · {terms.service} · fällig am{" "}
              {dateLabel(terms.dueOn)}
            </p>
            <p>
              {terms.rate === "none"
                ? "Ohne MWST-Ausweis"
                : "Enthaltene MWST gesamt: " +
                  money(
                    quotes.reduce(
                      (sum, q) =>
                        sum +
                        includedTax({ ...terms, amountMinor: q.amountMinor }),
                      0,
                    ),
                  )}
            </p>
            <div className={selected.length > 6 ? styles.scroll : undefined}>
              {selected.map((p, i) => (
                <div key={p.key} className={styles.review}>
                  <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32} />
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.street} {p.houseNumber}, {p.postalCode} {p.city}{" "}
                      {p.countryCode}
                    </small>
                    <small>{p.email || "Nur PDF"}</small>
                    {quotes[i].lines.map((item, n) => (
                      <small className={styles.charge} key={n}>
                        <span>
                          {item.name}{" "}
                          {item.quantity > 1 ? "× " + item.quantity : ""}
                        </span>
                        <span>{money(item.quantity * item.amountMinor)}</span>
                      </small>
                    ))}
                    <strong className={styles.charge}>
                      <span>Total</span>
                      <span>{money(quotes[i].amountMinor)}</span>
                    </strong>
                  </div>
                </div>
              ))}
            </div>
            <p>
              Die Rechnungen werden verbindlich erstellt. Der Versand erfolgt
              separat. Diese Seite bis zum Abschluss offen lassen.
            </p>
            <button className={styles.primary} onClick={execute}>
              <Check size={16} />
              Jetzt erstellen
            </button>
          </div>
        )}
        {screen === "list" && (
          <>
            <div className={styles.metrics}>
              {[
                ["Offen", open],
                ["Davon überfällig", overdue],
                ["Bezahlt", rows.filter((r) => r.status === "PAID")],
              ].map(([title, group]) => (
                <div key={String(title)}>
                  <small>
                    {String(title)} · {group.length}
                  </small>
                  <strong>{money(sum(group as Row[]))}</strong>
                </div>
              ))}
            </div>
            <div className={styles.card}>
              <div className={styles.bar}>
                <label className={styles.person}>
                  <Search size={17} />
                  <input
                    type="search"
                    placeholder="Name, Lauf oder Referenz"
                    aria-label="Rechnungen suchen"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      pick([]);
                      setOperation(null);
                    }}
                  />
                </label>
                <select
                  aria-label="Status"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    pick([]);
                    setOperation(null);
                  }}
                >
                  <option value="">Alle Status</option>
                  {[
                    "Erstellt",
                    "Versendet",
                    "Überfällig",
                    "Bezahlt",
                    "Storniert",
                    "Versand prüfen",
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              {visible.length > 0 && (
                <div className={styles.actions}>
                  <button
                    onClick={() => {
                      pick([]);
                      setOperation(null);
                    }}
                  >
                    Auswahl löschen
                  </button>
                  {(["send", "remind"] as const).map((action) => (
                    <button
                      key={action}
                      onClick={() => {
                        pick(
                          visible
                            .filter((r) => eligible(r, action, day))
                            .map((r) => r.id),
                        );
                        setOperation(null);
                      }}
                    >
                      {action === "send" ? "Versandbereite" : "Erinnerungen"}{" "}
                      auswählen
                    </button>
                  ))}
                </div>
              )}
              {chosen.length > 0 && (
                <div className={styles.note}>
                  <h2>
                    {chosen.length} ausgewählt · {money(sum(chosen))}
                  </h2>
                  {operation ? (
                    <>
                      <p>
                        {labels[operation]} bestätigen ·{" "}
                        {operation === "remind"
                          ? "Original-PDF ohne Gebühren"
                          : operation === "paid"
                            ? "Vollständiger Zahlungseingang"
                            : operation === "void"
                              ? "Nicht rückgängig zu machen"
                              : "Einzelversand mit PDF"}
                      </p>
                      <div className={styles.scroll}>
                        {chosen.map((r) => (
                          <p key={r.id}>
                            {r.number} · {r.name} · {r.email} ·{" "}
                            {money(r.amountMinor)}
                          </p>
                        ))}
                      </div>
                      <div className={styles.actions}>
                        <button onClick={() => setOperation(null)}>
                          Abbrechen
                        </button>
                        <button className={styles.primary} onClick={execute}>
                          Jetzt bestätigen
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className={styles.actions}>
                      {(Object.keys(labels) as Operation[]).map((op) => (
                        <button
                          key={op}
                          disabled={
                            !chosen.every((r) => eligible(r, op, day)) ||
                            ((op === "paid" || op === "void") &&
                              chosen.length > 1)
                          }
                          onClick={() => setOperation(op)}
                        >
                          {labels[op]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {visible.slice(0, limit).map((r) => (
                <article key={r.id} className={styles.row}>
                  <SceCheckbox
                    aria-label={r.number + " auswählen"}
                    checked={picked.includes(r.id)}
                    disabled={r.status !== "OPEN" || !!r.dispatch}
                    onChange={() => {
                      setOperation(null);
                      pick(
                        picked.includes(r.id)
                          ? picked.filter((v) => v !== r.id)
                          : [...picked, r.id],
                      );
                    }}
                  />
                  <PersonAvatar
                    name={r.name}
                    imageUrl={people.find((p) => p.key === r.target)?.imageUrl}
                    size={36}
                  />
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {r.number} · {r.title}
                    </small>
                  </div>
                  <div>
                    <strong>{money(r.amountMinor)}</strong>
                    <small>Fällig {dateLabel(r.dueOn)}</small>
                  </div>
                  <span data-state={state(r, day)}>{state(r, day)}</span>
                  <a
                    href={"/dashboard/finance/invoices/" + r.id}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={"PDF " + r.number}
                  >
                    <Download size={16} /> PDF
                  </a>
                  <details>
                    <summary>Verlauf und Referenz</summary>
                    <p>
                      {r.batch} · {r.reference} · {r.email || "Nur PDF"}
                    </p>
                    {r.events.map((ev, i) => (
                      <p key={i}>
                        {new Date(ev.date).toLocaleString("de-CH", {
                          timeZone: "Europe/Zurich",
                        })}{" "}
                        · {ev.kind} · {ev.detail}
                      </p>
                    ))}
                  </details>
                </article>
              ))}
              {visible.length > limit && (
                <button onClick={() => setLimit(limit + 50)}>
                  Weitere anzeigen
                </button>
              )}
              {!visible.length && (
                <div className={styles.empty}>
                  <FileText size={32} />
                  <h2>
                    {rows.length ? "Keine Treffer" : "Noch keine Rechnungen"}
                  </h2>
                  <p>
                    {rows.length
                      ? "Suche oder Status anpassen."
                      : "Einzelrechnung oder Mitgliederlauf erstellen und vor dem Versand prüfen."}
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </fieldset>
    </section>
  );
}
