"use client";

import { AuthShell, AuthTitle, BackToLogin, PasswordInput } from "./AuthShell";
import Link from "next/link";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";

const MIN_PASSWORD_LENGTH = 12;

type TokenValidation =
  | { valid: false; issue?: string; message?: string }
  | { valid: true; isInvitation: false }
  | {
      valid: true;
      isInvitation: true;
      isExistingUser: boolean;
      tenantName: string | null;
      recipientFirstName: string | null;
    };

export default function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const tokenRef = useRef(searchParams.get("token") ?? "");
  const token = tokenRef.current;

  const [validation, setValidation] = useState<TokenValidation | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [checkFailed, setCheckFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Pre-validate the token; receive full context for invitation tokens.
  useEffect(() => {
    if (!token) {
      setValidation({ valid: false });
      return;
    }

    // Keep the token only in this component's memory, then remove the
    // token-bearing query and any fragment from the visible URL/history.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );

    let active = true;
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Link check failed");
        const data: TokenValidation = await response.json();
        if (typeof data.valid !== "boolean") throw new Error("Unexpected response");
        if (active) setValidation(data);
      })
      .catch(() => {
        if (active) setCheckFailed(true);
      });
    return () => { active = false; };
  }, [token, attempt]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(
        `Das Passwort muss mindestens ${MIN_PASSWORD_LENGTH} Zeichen lang sein.`,
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      event.currentTarget.querySelector<HTMLInputElement>("#confirmPassword")?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword, confirmPassword }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setErrorMessage(
          (data as { error?: string }).error ??
            "Ein Fehler ist aufgetreten. Bitte versuche es erneut.",
        );
        return;
      }

      setSuccess(true);
    } catch {
      setErrorMessage("Ein Fehler ist aufgetreten. Bitte versuche es erneut.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const invite = validation?.valid && validation.isInvitation ? validation : null;
  const club = invite?.tenantName ?? "SportClubEvo";
  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  return (
    <AuthShell>
      {checkFailed ? (
        <>
          <AuthTitle>Link nicht überprüft</AuthTitle>
          <p role="alert" className="my-5">Die Prüfung ist fehlgeschlagen. Bitte versuche es erneut.</p>
          <button
            type="button"
            className="sce-login-submit w-full"
            onClick={() => {
              setCheckFailed(false);
              setAttempt((value) => value + 1);
            }}
          >
            Erneut versuchen
          </button>
        </>
      ) : validation === null ? (
        <p role="status">Link wird geprüft…</p>
      ) : !validation.valid ? (
        <>
          <AuthTitle>Link nicht mehr gültig</AuthTitle>
          <p role="alert" className="my-5 text-[var(--text-2)]">
            {validation.message ?? "Der Link fehlt, ist abgelaufen oder wurde bereits verwendet."}
          </p>
          <Link className="sce-login-submit w-full" href="/forgot-password">
            Passwort-Link anfordern
          </Link>
        </>
      ) : success ? (
        <div role="status" className="space-y-4">
          <AuthTitle>{invite ? "Einladung angenommen" : "Passwort gespeichert"}</AuthTitle>
          <p className="text-[var(--text-2)]">
            {invite ? "Dein Zugang zu " + club + " ist aktiv. " : ""}
            {invite?.isExistingUser
              ? "Melde dich mit deinen bisherigen Zugangsdaten an."
              : "Melde dich mit deinem neuen Passwort an."}
          </p>
          <Link className="sce-login-submit w-full" href="/login">Zum Login</Link>
        </div>
      ) : invite?.isExistingUser ? (
        <ExistingUserInvitationState
          tenantName={invite.tenantName}
          recipientFirstName={invite.recipientFirstName}
          token={token}
          onActivated={() => setSuccess(true)}
        />
      ) : (
        <>
          <AuthTitle>{invite ? "Konto aktivieren" : "Neues Passwort wählen"}</AuthTitle>
          {invite && (
            <p className="mt-3 text-[var(--text-2)]">
              Lege ein Passwort fest, um deinen Zugang zu <strong>{club}</strong> zu aktivieren.
            </p>
          )}
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label htmlFor="newPassword" className="sce-login-label">
                {invite ? "Passwort wählen" : "Neues Passwort"}
              </label>
              <PasswordInput
                id="newPassword"
                fieldName="Neues Passwort"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={MIN_PASSWORD_LENGTH}
                aria-describedby="length"
              />
              <p id="length" className="mt-2 text-[0.8125rem] text-[var(--text-2)]">
                {newPassword.length >= MIN_PASSWORD_LENGTH
                  ? "Mindestlänge erfüllt"
                  : "Mindestens " + MIN_PASSWORD_LENGTH + " Zeichen"}
              </p>
            </div>
            <div>
              <label htmlFor="confirmPassword" className="sce-login-label">Passwort bestätigen</label>
              <PasswordInput
                id="confirmPassword"
                fieldName="Passwortbestätigung"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                aria-invalid={mismatch}
                aria-describedby="match"
              />
              <p id="match" aria-live="polite" className="mt-2 min-h-5 text-[0.8125rem] text-[var(--text-2)]">
                {confirmPassword && (mismatch
                  ? <span className="text-[var(--sce-danger)]">Passwörter stimmen nicht überein</span>
                  : "Passwörter stimmen überein")}
              </p>
            </div>
            {errorMessage && <p role="alert" className="fca-status-box fca-status-box-error">{errorMessage}</p>}
            <button type="submit" disabled={isSubmitting} className="sce-login-submit w-full disabled:opacity-55">
              {isSubmitting ? "Bitte warten…" : invite ? "Konto aktivieren" : "Passwort speichern"}
            </button>
          </form>
        </>
      )}
      {!success && <BackToLogin />}
    </AuthShell>
  );
}

function ExistingUserInvitationState({
  tenantName,
  recipientFirstName,
  token,
  onActivated,
}: {
  tenantName: string | null;
  recipientFirstName: string | null;
  token: string;
  onActivated: () => void;
}) {
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clubLabel = tenantName ?? "SportClubEvo";
  const greeting = recipientFirstName ? `Hallo ${recipientFirstName},` : "Hallo,";

  async function handleAccept() {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/invitation/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError((data as { error?: string }).error ?? "Ein Fehler ist aufgetreten.");
        return;
      }
      onActivated();
    } catch {
      setError("Netzwerkfehler. Bitte versuche es erneut.");
    } finally {
      setAccepting(false);
    }
  }

  return (
    <div className="space-y-5">
      <AuthTitle>Einladung zu {clubLabel}</AuthTitle>
      <p className="text-[var(--text-2)]">
        {greeting} du hast bereits ein SportClubEvo-Konto. Nimm die Einladung an und
        melde dich danach mit deinen bisherigen Zugangsdaten an.
      </p>
      {error && <p role="alert" className="fca-status-box fca-status-box-error">{error}</p>}
      <button type="button" onClick={handleAccept} disabled={accepting} className="sce-login-submit w-full disabled:opacity-55">
        {accepting ? "Wird angenommen…" : "Einladung annehmen"}
      </button>
    </div>
  );
}
