"use client";

import { useState, type FormEvent } from "react";
import { AuthShell, AuthTitle, BackToLogin } from "./AuthShell";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMessage(
          (data as { error?: string }).error ??
            "Ein Fehler ist aufgetreten. Bitte versuche es erneut.",
        );
        return;
      }

      setSubmitted(true);
    } catch {
      setErrorMessage("Ein Fehler ist aufgetreten. Bitte versuche es erneut.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthShell>
      {submitted ? (
        <div role="status" className="space-y-4 text-[var(--text-2)]">
          <AuthTitle>Postfach prüfen</AuthTitle>
          <p>Falls ein Konto mit dieser Adresse existiert, erhältst du einen Link zum Zurücksetzen deines Passworts.</p>
          <p>Der Link ist 60 Minuten gültig. Schau auch im Spam-Ordner nach.</p>
          <button type="button" className="sce-login-submit w-full" onClick={() => setSubmitted(false)}>
            Andere Adresse verwenden
          </button>
        </div>
      ) : (
        <>
          <AuthTitle>Passwort vergessen?</AuthTitle>
          <p className="mt-3 text-[var(--text-2)]">
            Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort wählen kannst.
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            <div>
              <label htmlFor="email" className="sce-login-label">E-Mail-Adresse</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="sce-login-input"
                placeholder="name@verein.ch"
                required
              />
            </div>
            {errorMessage && <p role="alert" className="fca-status-box fca-status-box-error">{errorMessage}</p>}
            <button type="submit" disabled={isSubmitting} className="sce-login-submit w-full disabled:opacity-55">
              {isSubmitting ? "Wird gesendet…" : "Link senden"}
            </button>
          </form>
        </>
      )}
      <BackToLogin />
    </AuthShell>
  );
}
