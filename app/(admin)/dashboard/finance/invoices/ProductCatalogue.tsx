"use client";
import { useState } from "react";
import { BookOpen, Plus, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  productList,
  productCategories,
  type Product,
  type Extra,
  addProduct,
} from "@/lib/finance/invoicing/pricing";
import { money, rappen } from "@/lib/finance/invoicing/model";
import { runInvoiceCommand } from "./actions";
import s from "./invoices.module.css";

type Draft = {
  index: number;
  name: string;
  category: Product["category"];
  price: string;
};

export function ProductCatalogue({
  tenantId,
  products,
  change,
  items,
  insert,
  automatic,
  tariffs,
  membership,
}: {
  tenantId: string;
  products: Product[];
  change: (rows: Product[]) => void;
  items: Extra[];
  insert: (next: Extra[], title: string) => void;
  automatic: boolean;
  tariffs: number;
  membership: () => void;
}) {
  const router = useRouter();
  const [open, show] = useState(false);
  const [query, search] = useState("");
  const [category, filter] = useState("");
  const [draft, edit] = useState<Draft | null>(null);
  const [removing, remove] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [notice, say] = useState("");
  function reset() {
    edit(null);
    remove(false);
    fail("");
    say("");
  }
  function start(index: number) {
    reset();
    const p = products[index];
    edit({
      index,
      name: p?.name ?? "",
      price: p ? (p.amountMinor / 100).toFixed(2) : "",
      category:
        p?.category ??
        productCategories.find((c) => c === category) ??
        "Vereinsleistungen",
    });
  }
  async function save() {
    if (!draft || busy) return;
    const next = products.slice();
    if (removing) next.splice(draft.index, 1);
    else {
      const amountMinor = rappen(draft.price);
      if (!amountMinor)
        return fail(
          "Bitte einen positiven Preis in CHF mit höchstens zwei Nachkommastellen eingeben.",
        );
      const value = {
        name: draft.name.trim(),
        category: draft.category,
        amountMinor,
      };
      if (draft.index < 0) next.push(value);
      else next[draft.index] = value;
    }
    const result = productList.safeParse(next);
    if (!result.success)
      return fail(
        "Bitte einen eindeutigen Produktnamen verwenden. Mitgliederbeitrag ist für die Tarife reserviert.",
      );
    wait(true);
    fail("");
    try {
      const res = await runInvoiceCommand(tenantId, {
        kind: "products",
        products: result.data,
        previous: products,
      });
      if (res.error) return fail(res.error);
      change(result.data);
      reset();
      filter("");
      search("");
      say(removing ? "Produkt entfernt." : "Produkt gespeichert.");
      router.refresh();
    } catch {
      fail("Speichern nicht bestätigt. Bitte Seite neu laden.");
    } finally {
      wait(false);
    }
  }
  const match = (name: string) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  const rows = products
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => (!category || category === p.category) && match(p.name));
  const showFee = !category && match("Mitgliederbeitrag");
  return (
    <div className={s.catalogue}>
      <div className={s.bar}>
        <button
          aria-expanded={open}
          onClick={() => {
            show(!open);
            say("");
          }}
          disabled={busy}
        >
          <BookOpen size={16} />
          Produktkatalog · {products.length + 1}
        </button>
        {open && !draft && (
          <button
            aria-label="Neues Produkt"
            disabled={products.length >= 200}
            onClick={() => start(-1)}
          >
            <Plus size={16} />
            <span className={s.addLabel}>Neues Produkt</span>
          </button>
        )}
      </div>
      {open &&
        (draft ? (
          <fieldset disabled={busy}>
            <div className={s.editor}>
              <h2>
                {removing
                  ? "«" + draft.name + "» entfernen?"
                  : draft.index === -1
                    ? "Neues Produkt"
                    : "Produkt bearbeiten"}
              </h2>
              {!removing && (
                <div className={s.grid}>
                  <label>
                    Produktname
                    <input
                      value={draft.name}
                      maxLength={44}
                      placeholder="z. B. Trainingsshirt"
                      onChange={(e) => edit({ ...draft, name: e.target.value })}
                    />
                  </label>
                  <label>
                    Kategorie
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        edit({
                          ...draft,
                          category: e.target.value as Product["category"],
                        })
                      }
                    >
                      {productCategories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Bruttopreis (CHF)
                    <input
                      inputMode="decimal"
                      placeholder="0.00"
                      value={draft.price}
                      onChange={(e) =>
                        edit({ ...draft, price: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}
              <small>
                Änderungen gelten für künftig hinzugefügte Positionen.
                Bestehende Positionen bleiben unverändert.
              </small>
              {error && (
                <p role="alert" className={s.error}>
                  {error}
                </p>
              )}
              <div className={s.actions}>
                <button className={s.primary} onClick={save}>
                  {busy
                    ? "Speichert …"
                    : removing
                      ? "Entfernen bestätigen"
                      : "Produkt speichern"}
                </button>
                <button onClick={reset}>Abbrechen</button>
                {draft.index >= 0 && !removing && (
                  <button
                    onClick={() => {
                      start(draft.index);
                      remove(true);
                    }}
                  >
                    <Trash2 size={16} />
                    Entfernen
                  </button>
                )}
              </div>
            </div>
          </fieldset>
        ) : (
          <>
            <div className={s.grid}>
              <label>
                Produkt suchen
                <input
                  type="search"
                  placeholder="Produktname"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <label>
                Kategorie
                <select
                  value={category}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">Alle Kategorien</option>
                  {productCategories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className={s.scroll}>
              {showFee && (
                <div className={s.product}>
                  <div>
                    <strong>Mitgliederbeitrag</strong>
                    <small>
                      {tariffs} {tariffs === 1 ? "Tarif" : "Tarife"} · je
                      Mitglied
                    </small>
                  </div>
                  <button
                    onClick={() => {
                      membership();
                      show(false);
                      say("");
                    }}
                  >
                    {automatic
                      ? "Tarife anzeigen"
                      : "Mitgliedertarife verwenden"}
                  </button>
                </div>
              )}
              {rows.map(({ p, index }) => {
                const next = addProduct(items, p, automatic);
                return (
                  <div key={p.name} className={s.product}>
                    <div>
                      <strong>{p.name}</strong>
                      {p.category !== p.name && <small>{p.category}</small>}
                    </div>
                    <div className={s.actions}>
                      <strong>{money(p.amountMinor)}</strong>
                      <button
                        aria-label={p.name + " bearbeiten"}
                        onClick={() => start(index)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        aria-label={p.name + " hinzufügen"}
                        disabled={!next}
                        onClick={() => {
                          if (next) {
                            insert(next, p.name);
                            say(p.name + " hinzugefügt.");
                          }
                        }}
                      >
                        <Plus size={16} />
                        <span className={s.addLabel}>Hinzufügen</span>
                      </button>
                    </div>
                  </div>
                );
              })}
              {!showFee && !rows.length && <p>Keine Produkte gefunden.</p>}
            </div>
            <small>
              {items.length >= (automatic ? 3 : 5) &&
              items.every((p) => p.name || p.amountMinor)
                ? "Positionslimit erreicht. Bitte zuerst eine Position entfernen."
                : automatic
                  ? "Festpreise werden als Zusatzpositionen übernommen."
                  : "Übernommene Preise und Mengen können pro Rechnungslauf angepasst werden."}
            </small>
            {notice && <p role="status">{notice}</p>}
          </>
        ))}
    </div>
  );
}
