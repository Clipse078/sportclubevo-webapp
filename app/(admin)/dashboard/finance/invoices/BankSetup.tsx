"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { issuerSchema, type Issuer } from "@/lib/finance/invoicing/model";
import {
  colors,
  displayIban,
  type Appearance,
} from "@/lib/finance/invoicing/theme";
import { isQrIban } from "@/lib/billing/swiss-qr/swiss-iban";
import { runInvoiceCommand } from "./actions";
import s from "./invoices.module.css";

const labels = {
  name: "Kontoinhaber",
  iban: "IBAN oder QR-IBAN",
  bank: "Bank (optional)",
  street: "Strasse",
  houseNumber: "Hausnummer",
  postalCode: "PLZ",
  city: "Ort",
  countryCode: "Land (ISO)",
  vatId: "MWST-Nr. (optional)",
};
export function BankSetup({
  tenantId,
  name,
  initial,
  appearance,
  onSaved,
}: {
  tenantId: string;
  name: string;
  initial: Issuer | null;
  appearance: Appearance;
  onSaved?: (value: Issuer) => void;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, set] = useState<Issuer>(
    initial ?? {
      name,
      iban: "",
      street: "",
      houseNumber: "",
      postalCode: "",
      city: "",
      countryCode: "CH",
      vatId: "",
    },
  );
  const [editing, edit] = useState(Boolean(onSaved));
  const [review, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const validColor = (value?: string) =>
    value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
  const palette = colors(
    {
      ...draft,
      primary: validColor(draft.primary),
      secondary: validColor(draft.secondary),
    },
    appearance,
  );
  const iban = issuerSchema.shape.iban.safeParse(draft.iban);
  const savedIban = saved ? issuerSchema.shape.iban.safeParse(saved.iban) : null;
  function field(key: keyof typeof labels) {
    return (
      <label>
        {labels[key]}
        <input
          value={draft[key] ?? ""}
          placeholder={
            key === "iban"
              ? "CH… oder LI…"
              : key === "vatId"
                ? "CHE-123.456.789 MWST"
                : undefined
          }
          onChange={(e) => {
            fail("");
            set({
              ...draft,
              [key]:
                key === "countryCode"
                  ? e.target.value.toUpperCase()
                  : e.target.value,
            });
          }}
        />
      </label>
    );
  }
  async function next() {
    fail("");
    if (
      [draft.primary, draft.secondary].some(
        (c) => c !== undefined && !validColor(c),
      )
    )
      return fail(
        "Bitte Farben als sechsstelligen HEX-Wert eingeben, z. B. #0055BB.",
      );
    const input = { ...draft };
    if (!input.bank?.trim()) delete input.bank;
    const parsed = issuerSchema.safeParse(input);
    if (!parsed.success)
      return fail(
        "Bitte prüfen Sie das Feld «" +
          labels[parsed.error.issues[0].path[0] as keyof typeof labels] +
          "».",
      );
    set(parsed.data);
    if (!review) return confirm(true);
    wait(true);
    try {
      const result = await runInvoiceCommand(tenantId, {
        kind: "profile",
        issuer: parsed.data,
        previous: saved,
      });
      if (result.error) return fail(result.error);
      setSaved(parsed.data);
      edit(false);
      confirm(false);
      notify("Bankdaten und Design gespeichert.");
      onSaved?.(parsed.data);
      router.refresh();
    } catch {
      fail("Speichern nicht bestätigt. Bitte Seite neu laden.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className={onSaved ? undefined : s.root}>
      <fieldset disabled={busy}>
        <div className={s.card}>
          <div className={s.bar}>
            <div>
              <h2>
                {review
                  ? "Zahlungskonto bestätigen"
                  : editing
                    ? "Zahlungskonto"
                    : "Bankdaten & Design"}
              </h2>
              <p>
                {editing
                  ? "Für neue Vereinsrechnungen. Bestehende Rechnungen bleiben unverändert."
                  : saved
                    ? [saved.name, saved.bank, savedIban?.success ? "•••• " + savedIban.data.slice(-4) : "IBAN prüfen"]
                        .filter(Boolean)
                        .join(" · ")
                    : "Konto und Farben für QR-Rechnungen festlegen."}
              </p>
            </div>
            {!editing && (
              <button
                className={s.primary}
                onClick={() => {
                  notify("");
                  edit(true);
                }}
              >
                {saved ? "Bearbeiten" : "Bankdaten einrichten"}
              </button>
            )}
          </div>
          {editing && !review && (
            <div className={s.grid}>
              {field("name")}
              {field("iban")}
              {field("bank")}
              {field("street")}
              {field("houseNumber")}
              {field("postalCode")}
              {field("city")}
              {field("countryCode")}
              {field("vatId")}
            </div>
          )}
          {review && (
            <div>
              <strong>{displayIban(draft.iban)}</strong>
              <p>
                {[
                  draft.bank,
                  draft.name,
                  draft.street + " " + draft.houseNumber,
                  draft.postalCode + " " + draft.city,
                  draft.countryCode,
                  draft.vatId,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          )}
          {editing && iban.success && (
            <p>
              {isQrIban(iban.data)
                ? "QR-IBAN · QR-Referenz (QRR)"
                : "IBAN · Internationale Referenz (SCOR)"}{" "}
              · Bitte Kontoinhaber und IBAN mit den Bankunterlagen abgleichen.
            </p>
          )}
          {editing && !review && (
            <>
              <div className={s.bar}>
                <h2>Rechnungsdesign</h2>
                <button
                  onClick={() => {
                    const reset = { ...draft };
                    delete reset.primary;
                    delete reset.secondary;
                    set(reset);
                  }}
                >
                  Vereinsfarben übernehmen
                </button>
              </div>
              <div className={s.swatches}>
                {(["primary", "secondary"] as const).map((key) => {
                  const title =
                    key === "primary" ? "Hauptfarbe" : "Akzentfarbe";
                  const change = (value: string) => {
                    set({ ...draft, [key]: value });
                    fail("");
                  };
                  return (
                    <div key={key}>
                      <label>
                        {title}
                        <input
                          aria-label={title}
                          type="color"
                          value={palette[key]}
                          onChange={(e) => change(e.target.value)}
                        />
                      </label>
                      <input
                        aria-label={title + " HEX"}
                        maxLength={7}
                        value={draft[key] ?? palette[key]}
                        onChange={(e) =>
                          change(
                            e.target.value.replace(/^([a-f0-9]{6})$/i, "#$1"),
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {!editing && saved && <details className={s.issuerDetails}>
            <summary>Kontodaten prüfen</summary>
            {savedIban?.success ? <>
              <strong>{displayIban(savedIban.data)}</strong>
              <p>{saved.bank && saved.bank+" · "}{isQrIban(savedIban.data) ? "QR-IBAN" : "IBAN"}</p>
            </> : <p role="alert">Gespeicherte IBAN ungültig. Bitte Bankdaten korrigieren, bevor neue QR-Rechnungen erstellt werden.</p>}
            <p>Für QR-Rechnungen. Der Abruf von Kontoauszügen wird separat unter Banking eingerichtet.</p>
          </details>}
          <InvoiceHeader
            draft={draft}
            appearance={appearance}
            name={name}
            palette={palette}
          />
          {appearance.unavailable ? (
            <p role="alert">
              Vereinslogo nicht verfügbar. Bitte vor der Rechnungsstellung im
              Vereinsprofil prüfen.
            </p>
          ) : (
            !appearance.logo && (
              <p>
                Für Rechnungen mit Logo im Vereinsprofil ein Vereinslogo
                hinterlegen.
              </p>
            )
          )}
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          {editing && (
            <div className={s.actions}>
              <button className={s.primary} onClick={next}>
                {busy
                  ? "Speichert …"
                  : review
                    ? "Bankdaten speichern"
                    : "Angaben prüfen"}
              </button>
              {review ? (
                <button
                  onClick={() => {
                    confirm(false);
                    fail("");
                  }}
                >
                  Ändern
                </button>
              ) : (
                !onSaved && (
                  <button
                    onClick={() => {
                      if (saved) set(saved);
                      else
                        set({
                          name,
                          iban: "",
                          street: "",
                          houseNumber: "",
                          postalCode: "",
                          city: "",
                          countryCode: "CH",
                          vatId: "",
                        });
                      edit(false);
                      fail("");
                    }}
                  >
                    Abbrechen
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </fieldset>
    </section>
  );
}

export function InvoiceHeader({
  draft,
  appearance,
  name,
  palette = colors(draft, appearance),
}: {
  draft: Issuer;
  appearance: Appearance;
  name: string;
  palette?: ReturnType<typeof colors>;
}) {
  return (
    <div
      className={s.preview}
      style={{
        backgroundColor: palette.tint,
        borderBottomColor: palette.divider,
      }}
    >
      {appearance.logo && (
        <span
          role="img"
          aria-label={"Logo " + name}
          style={{ backgroundImage: "url(" + appearance.logo + ")" }}
        />
      )}
      <div>
        <strong>{draft.name || name}</strong>
        <div>
          {draft.street} {draft.houseNumber} {draft.postalCode} {draft.city}{" "}
          {draft.countryCode}
        </div>
        {draft.vatId}
      </div>
      <b style={{ color: palette.heading }}>RECHNUNG</b>
    </div>
  );
}
