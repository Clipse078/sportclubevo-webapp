"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SceTextInput } from "@/components/sce/forms/SceTextInput";
import { returnToLogin } from "./returnToLogin";

export function LoginEmail({ email, open, onOpenChange }: {
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [phase, setPhase] = useState<"confirm" | "done" | null>(null);
  const step = phase ?? (open ? "request" : "view");
  const [recovery, setRecovery] = useState(false);
  const [assisted, setAssisted] = useState(false);
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(action: "request" | "confirm" | "cancel", form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const fields = form ? Object.fromEntries(new FormData(form)) : {};
      const response = await fetch("/api/account/change-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, action: recovery && action === "confirm" ? "recover" : action, email: next.trim().toLowerCase() }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 410 || response.status === 409) { setAssisted(false); setRecovery(false); setPhase(null); onOpenChange(true); }
        setError(data.error || "Bitte versuche es erneut.");
      } else if (action === "confirm" && data.changed) {
        setPhase("done");
        returnToLogin();
      } else if (action === "request" && data.sent) {
        setNext(next.trim().toLowerCase());
        setPhase("confirm");
      } else if (action === "cancel" && data.cancelled) {
        setNext(""); setAssisted(false); setRecovery(false);
        setPhase(null); onOpenChange(false);
      } else {
        setError("Bitte versuche es erneut.");
      }
    } catch {
      setError("Verbindung fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") return <p role="status" className="text-sm [overflow-wrap:anywhere]">Login-E-Mail geändert. Melde dich mit {next} erneut an.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Mail size={18} aria-hidden className="shrink-0" />
          <div className="min-w-0">
            <p className="text-xs text-[var(--muted)]">Login-E-Mail</p>
            <p className="text-sm font-medium [overflow-wrap:anywhere]">{email}</p>
          </div>
        </div>
        {step === "view" && (
          <Button type="button" variant="secondary" onClick={() => { setError(""); onOpenChange(true); }}>E-Mail ändern</Button>
        )}
      </div>
      {(step === "view" || step === "request") && (
        <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => { setError(""); setNext(""); setRecovery(false); setAssisted(true); setPhase("confirm"); }}>
          Änderung vom Verein bestätigen
        </Button>
        <Button type="button" variant="secondary" onClick={() => { setError(""); setNext(""); setRecovery(true); setAssisted(true); setPhase("confirm"); }}>
          Zugang wiederherstellen
        </Button>
        </div>
      )}
      {step !== "view" && (
        <form key={step} className="space-y-4 border-t border-[var(--border)] pt-4"
          onSubmit={event => { event.preventDefault(); void submit(step, event.currentTarget); }}>
          {step === "request" ? (
            <>
              <p className="text-sm text-[var(--muted)]">Du brauchst Zugriff auf beide Postfächer. Die Änderung gilt für alle Vereine. Deine Kontaktadresse im Verein bleibt unverändert.</p>
              <label className="block text-sm font-medium">Neue Login-E-Mail
                <SceTextInput className="mt-1.5 min-h-11" required type="email" autoComplete="email"
                  maxLength={254} value={next} disabled={busy} onChange={e => setNext(e.target.value)} />
              </label>
              <label className="block text-sm font-medium">Aktuelles Passwort
                <SceTextInput className="mt-1.5 min-h-11" required type="password" autoComplete="current-password"
                  name="currentPassword" disabled={busy} />
              </label>
            </>
          ) : (
            <>
              {assisted && <>
                <p>Bestätige nur eine von dir gewünschte Änderung. Sie gilt für alle Vereine. Die Kontaktadresse bleibt unverändert.</p>
                <label className="block">Neue Login-E-Mail
                  <SceTextInput required type="email" value={next} disabled={busy} onChange={e => setNext(e.target.value)} />
                </label>
                <label className="block">Dein aktuelles Passwort
                  <SceTextInput required type="password" autoComplete="current-password" name="currentPassword" disabled={busy} />
                </label>
              </>}
              <p className="text-sm text-[var(--muted)]" role="status">{recovery ? "Gib den Code aus dem neuen Postfach innerhalb von 15 Minuten ein. Danach meldest du dich mit der neuen Adresse an." : "Gib beide Codes innerhalb von 15 Minuten ein. Danach meldest du dich mit der neuen Adresse an. Wenn eine E-Mail fehlt, prüfe den Spam-Ordner oder brich ab und fordere neue Codes an."}</p>
              {(["oldCode", "newCode"] as const).filter(name => !recovery || name === "newCode").map(name => (
                <label key={name} className="block text-sm font-medium [overflow-wrap:anywhere]">
                  Code für {name === "oldCode" ? email : next || "die neue Adresse"}
                  <SceTextInput name={name} autoComplete="off" className="mt-1.5 min-h-11 tracking-widest"
                    type="text" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} required disabled={busy} />
                </label>
              ))}
            </>
          )}
          {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => {
              if (step === "confirm") void submit("cancel");
              else { setPhase(null); onOpenChange(false); setNext(""); setError(""); }
            }}>Abbrechen</Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Bitte warten …" : step === "request" ? "Codes senden" : "Änderung bestätigen"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
