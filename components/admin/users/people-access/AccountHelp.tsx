"use client";

import { SceTextInput } from "@/components/sce/forms/SceTextInput";
import Link from "next/link";
import { useState } from "react";

type Props = {
  targetId?: string;
  email: string;
  canRequest: boolean;
  self: boolean;
  pending: boolean;
  active: boolean;
  contactId?: string | null;
};

export function AccountHelp({ targetId, email, canRequest, self, pending, active, contactId }: Props) {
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
            "Die Person bestätigt die Änderung unter «Mein Konto» → Sicherheit."}
        </p>
        {targetId && active && !pending && <AssistLogin targetId={targetId} />}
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

function AssistLogin({ targetId }: { targetId: string }) {
  const [recovery, setRecovery] = useState(false);
  const [step, setStep] = useState<"closed" | "edit" | "busy" | "sent">("closed");
  const [error, setError] = useState("");
  if (step === "closed") return <button type="button" className="fca-button-secondary mb-2"
    onClick={() => setStep("edit")}>Login-E-Mail ändern</button>;
  if (step === "sent") return <p role="status" className="mb-2">Angefragt. Die Person hat 15 Minuten zur Bestätigung unter «Mein Konto» → Sicherheit → {recovery ? "«Zugang wiederherstellen»" : "«Änderung vom Verein bestätigen»"}. Bis dahin gilt die bisherige Adresse.</p>;
  return <form className="mb-3 space-y-3" onSubmit={async event => {
    event.preventDefault();
    if (step !== "edit") return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    event.currentTarget.reset();
    setStep("busy"); setError("");
    try {
      const response = await fetch("/api/account/change-email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assist", recovery, targetId, ...fields }),
      });
      const result = await response.json();
      if (response.ok && result.sent) { setStep("sent"); return; }
      setError(result.error || "Anfrage fehlgeschlagen.");
    } catch { setError("Verbindung fehlgeschlagen."); }
    setStep("edit");
  }}>
    <p>Gilt für alle Vereine. Die Kontaktadresse bleibt gleich. Die Person bestätigt die Änderung selbst.</p>
    <fieldset disabled={step === "busy"} className="space-y-2">
      <button type="button" className="fca-button-secondary" aria-pressed={recovery} onClick={() => { setError(""); setRecovery(!recovery); }}>
        {recovery ? "Zurück zur Bestätigung beider Adressen" : "Kein Zugriff auf das alte Postfach?"}
      </button>
      <p role="status">{recovery
        ? "Wiederherstellung · Prüfe zuerst die Identität der Person. Nur die neue Adresse erhält einen Code. Die Person muss sich mit der bisherigen Adresse anmelden und ihr SCE-Passwort kennen."
        : "Je ein Code geht an die bisherige und die neue Adresse."}</p>
      <label className="block">Neue Login-E-Mail der Person
        <SceTextInput name="email" type="email" required autoComplete="off" maxLength={254} />
      </label>
      <label className="block">Dein eigenes Admin-Passwort
        <SceTextInput name="currentPassword" type="password" required autoComplete="current-password" />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="fca-button-primary" type="submit">{recovery ? "Code nur an neue Adresse senden" : "Codes senden"}</button>
        <button className="fca-button-secondary" type="button" onClick={() => { setError(""); setRecovery(false); setStep("closed"); }}>Abbrechen</button>
      </div>
    </fieldset>
  </form>;
}
