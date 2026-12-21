"use client";

import Link from "next/link";
import { useState } from "react";

type Props = {
  email: string;
  canRequest: boolean;
  self: boolean;
  pending: boolean;
  active: boolean;
  contactId?: string | null;
};

export function AccountHelp({ email, canRequest, self, pending, active, contactId }: Props) {
  const [state, setState] = useState<"idle" | "confirm" | "sending" | "requested" | "error">("idle");
  async function requestReset() {
    if (!canRequest || pending || !active || state !== "confirm") return;
    setState("sending");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setState(response.ok && !response.redirected ? "requested" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mb-4 grid min-w-0 gap-3 text-sm md:grid-cols-2">
      <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h3 className="font-semibold">Anmeldung</h3>
        <p className="mt-1 [overflow-wrap:anywhere]">{email}</p>
        <p className="my-2 text-xs text-[var(--text-2)]">
          {pending ? "Einladung ausstehend. Die Person muss sie zuerst annehmen." :
            !active ? "Zugang deaktiviert. Ein neues Passwort aktiviert ihn nicht." :
            "Die Login-Adresse ändert die Person unter «Mein Konto» mit Bestätigung beider Adressen."}
        </p>
        {self && active && !pending && <Link className="fca-button-secondary" href="/dashboard/account">Mein Konto</Link>}
        {canRequest && active && !pending && (
          <div aria-live="polite">
            {state === "idle" && <button type="button" className="fca-button-secondary"
              onClick={() => setState("confirm")}>Passwort zurücksetzen</button>}
            {state === "confirm" && (
              <>
                <p>Link an <strong className="[overflow-wrap:anywhere]">{email}</strong> anfordern? Die Person legt ihr Passwort selbst fest.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="fca-button-primary" onClick={requestReset}>Link anfordern</button>
                  <button type="button" className="fca-button-secondary" onClick={() => setState("idle")}>Abbrechen</button>
                </div>
              </>
            )}
            {state === "sending" && <p>Anfrage läuft …</p>}
            {state === "requested" && <p>Link angefordert. Bitte auch den Spam-Ordner prüfen. Die Zustellung ist nicht bestätigt.</p>}
            {state === "error" && <p role="alert">Anfrage nicht bestätigt. Bitte später erneut versuchen.</p>}
          </div>
        )}
      </section>
      <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h3 className="font-semibold">Kontakt im Verein</h3>
        {contactId ? <>
          <p className="my-2 text-xs text-[var(--text-2)]">E-Mail im Personenprofil ergänzen, ändern oder zum Entfernen leeren und speichern. Die Anmeldung bleibt unverändert.</p>
          <Link className="fca-button-secondary" href={`/dashboard/persons/${encodeURIComponent(contactId)}/edit`}>Kontakt-E-Mail bearbeiten</Link>
        </> : <p className="mt-2 text-[var(--text-2)]">Kein bearbeitbares Personenprofil verknüpft.</p>}
      </section>
    </div>
  );
}
