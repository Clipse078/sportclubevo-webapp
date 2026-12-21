"use client";

import { AuthShell, AuthTitle, PasswordInput } from "./AuthShell";
import { getSession, signIn } from "next-auth/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { resolvePostLoginNavigationTargetFromWindow } from "@/lib/auth/post-login-navigation";
import { cn } from "@/lib/cn";

/** Re-enable login if hard navigation never completes (slow/failed dashboard load). */
const POST_LOGIN_STALL_MS = 20_000;

export default function LoginForm({ invitation }: { invitation?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [sessionLikelyEstablished, setSessionLikelyEstablished] = useState(false);
  const postLoginStallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (postLoginStallTimerRef.current) {
        clearTimeout(postLoginStallTimerRef.current);
      }
    };
  }, []);

  function clearPostLoginStallTimer() {
    if (postLoginStallTimerRef.current) {
      clearTimeout(postLoginStallTimerRef.current);
      postLoginStallTimerRef.current = null;
    }
  }

  function armPostLoginStallTimer() {
    clearPostLoginStallTimer();
    postLoginStallTimerRef.current = setTimeout(async () => {
      const session = await getSession();
      const hasSession = Boolean(session?.user);
      setSessionLikelyEstablished(hasSession);
      setIsSubmitting(false);
      setErrorMessage(
        hasSession
          ? "Die Anmeldung war erfolgreich, aber das Dashboard antwortet nicht rechtzeitig. Öffnen Sie das Dashboard direkt oder laden Sie die Seite neu."
          : "Die Weiterleitung zum Dashboard dauert ungewöhnlich lange. Bitte erneut versuchen oder die Seite neu laden.",
      );
    }, POST_LOGIN_STALL_MS);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage("");
    setSessionLikelyEstablished(false);
    armPostLoginStallTimer();

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
        callbackUrl: invitation ?? "/dashboard",
      });

      clearPostLoginStallTimer();

      if (result?.error) {
        setErrorMessage("Ungültige E-Mail oder Passwort. Bitte nochmals versuchen.");
        setIsSubmitting(false);
        return;
      }

      const destination = invitation ?? resolvePostLoginNavigationTargetFromWindow(result?.url ?? null);
      window.location.assign(destination);
    } catch {
      clearPostLoginStallTimer();
      setErrorMessage("Anmeldung fehlgeschlagen. Bitte erneut versuchen.");
      setIsSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <AuthTitle>Einloggen</AuthTitle>
      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        <div>
          <label htmlFor="email" className="sce-login-label">
            E-Mail
          </label>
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

        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 [&>label]:mb-0">
            <label htmlFor="password" className="sce-login-label">
              Passwort
            </label>
            <a
              href="/forgot-password"
              className="sce-link-primary inline-flex min-h-11 items-center rounded-md text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            >
              Passwort vergessen?
            </a>
          </div>
          <PasswordInput
            id="password"
            fieldName="Passwort"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Passwort eingeben"
            required
          />
        </div>

        {errorMessage && (
          <div role="alert" className="fca-status-box fca-status-box-error text-sm">
            {errorMessage}
          </div>
        )}

        {sessionLikelyEstablished ? (
          <a
            href="/dashboard"
            className={cn(
              "sce-login-submit flex w-full items-center justify-center",
              "no-underline",
            )}
          >
            Zum Dashboard
          </a>
        ) : (
          <button
            type="submit"
            disabled={isSubmitting}
            className={cn(
              "sce-login-submit w-full",
              "disabled:cursor-not-allowed disabled:opacity-55",
            )}
          >
            {isSubmitting ? "Anmeldung läuft…" : "Einloggen"}
          </button>
        )}
      </form>
    </AuthShell>
  );
}
