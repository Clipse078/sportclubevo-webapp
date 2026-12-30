"use client";
import { SceTextInput } from "@/components/sce/forms/SceTextInput";
import { accountInitials } from "@/lib/people/identity";
import { LoginEmail } from "./LoginEmail";
import { returnToLogin } from "./returnToLogin";
import { ProfilePhoto } from "./ProfilePhoto";
import { OrgUnitSceIcon, NotificationsSceIcon } from "@/components/icons/domain-sce-icon-components";

/**
 * AccountPageClient — Mein Konto self-service UI (MEIN-KONTO-01 / ACCOUNT-01-C2)
 *
 * Editable fields:
 *   - First name, last name (always — Person if linked, User otherwise)
 *   - Phone (only when a Person is linked)
 *   - Profile picture (only when a Person is linked)
 *
 * Read-only:
 *   - Current club / tenant name
 *   - Linked Person status
 *
 * Security:
 *   - Login email changes require proof of both inboxes
 *   - In-app password change (current → new → confirm) via POST /api/account/change-password
 *
 * Not exposed:
 *   - Roles, permissions, OrgUnits, teams, tenant access
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Save,
  User,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import NotificationPreferencesSection from "@/components/admin/notifications/NotificationPreferencesSection";
import CommunicationPreferencesSection from "@/components/admin/communication/preferences/CommunicationPreferencesSection";
import type { NotificationPreferenceDto } from "@/lib/notifications/preference-service";
import type { CommunicationPreferenceSettingDto } from "@/lib/communication/preferences/communication-preference-service";

// ── Types ─────────────────────────────────────────────────────────────────────

type AccountUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
};

type LinkedPerson = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  imageUrl: string | null;
};

type AccountArea = "Profil" | "Sicherheit" | "Mitteilungen";
type AccountPageClientProps = {
  initialArea?: AccountArea;
  user: AccountUser;
  linkedPerson: LinkedPerson | null;
  tenantName: string | null;
  notificationPreferences: NotificationPreferenceDto[];
  communicationPreferences: CommunicationPreferenceSettingDto[];
};

// ── Feedback banner ───────────────────────────────────────────────────────────

function FeedbackBanner({
  type,
  message,
}: {
  type: "success" | "error";
  message: string;
}) {
  if (type === "success") {
    return (
      <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
        {message}
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {message}
    </div>
  );
}

function ReadOnlyField({
  icon: Icon,
  label,
  value,
  hint,
  badge,
}: {
  icon: React.FC<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  hint?: string;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface-2)]">
        <Icon className="h-3 w-3 text-[var(--muted)]" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
          {label}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium [overflow-wrap:anywhere] text-[var(--foreground)]">{value}</span>
          {badge}
        </div>
        {hint && (
          <p className="mt-0.5 text-[0.7rem] text-[var(--muted)]">{hint}</p>
        )}
      </div>
      <Lock className="mt-1 h-3 w-3 shrink-0 text-[var(--muted)] opacity-40" aria-label="Schreibgeschützt" />
    </div>
  );
}

// ── Password change form ───────────────────────────────────────────────────────

function PasswordChangeForm({ startOpen }: { startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (confirmPassword !== newPassword) {
      document.getElementById("confirm-password")?.focus();
      return;
    }

    startTransition(async () => {
      try {
        const res = await fetch("/api/account/change-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFeedback({ type: "error", message: data.error ?? "Fehler beim Speichern." });
        } else {
          setFeedback({ type: "success", message: "Passwort geändert. Bitte melde dich erneut an." });
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setOpen(false);
          returnToLogin();
        }
      } catch {
        setFeedback({ type: "error", message: "Passwort konnte nicht geändert werden." });
      }
    });
  };

  const handleCancel = () => {
    setOpen(false);
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setFeedback(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)]">
            <KeyRound className="h-3.5 w-3.5 text-[var(--muted)]" />
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--foreground)]">Anmeldepasswort</p>
            <p className="text-xs text-[var(--muted)]">Nach der Änderung meldest du dich erneut an.</p>
          </div>
        </div>
        {!open && (
          <Button type="button" variant="secondary" size="default" onClick={() => setOpen(true)}>
            <KeyRound className="h-3 w-3" />
            Passwort ändern
          </Button>
        )}
      </div>

      {!open && feedback && <FeedbackBanner type={feedback.type} message={feedback.message} />}
      {open && (
        <form onSubmit={handleSubmit} className="space-y-3 pt-2 border-t border-[var(--border)]">
          {/* Current password */}
          <div>
            <label
              htmlFor="current-password"
              className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
            >
              Aktuelles Passwort
            </label>
            <div className="relative">
              <SceTextInput
                id="current-password"
                type={showCurrent ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="min-h-11 !pr-12"
                placeholder="Aktuelles Passwort"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--foreground)]"
                aria-label={showCurrent ? "Passwort verbergen" : "Passwort anzeigen"}
              >
                {showCurrent ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* New password */}
          <div>
            <label
              htmlFor="new-password"
              className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
            >
              Neues Passwort{" "}
              <span className="font-normal text-[var(--muted)]">(min. 12 Zeichen)</span>
            </label>
            <div className="relative">
              <SceTextInput
                id="new-password"
                type={showNew ? "text" : "password"}
                required
                autoComplete="new-password"
                minLength={12}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-11 !pr-12"
                placeholder="Neues Passwort"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--foreground)]"
                aria-label={showNew ? "Passwort verbergen" : "Passwort anzeigen"}
              >
                {showNew ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Confirm new password */}
          <div>
            <label
              htmlFor="confirm-password"
              className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
            >
              Neues Passwort bestätigen
            </label>
            <div className="relative">
              <SceTextInput
                id="confirm-password"
                type={showConfirm ? "text" : "password"}
                required
                autoComplete="new-password"
                minLength={12}
                aria-invalid={Boolean(confirmPassword && confirmPassword !== newPassword)}
                aria-describedby={confirmPassword && confirmPassword !== newPassword ? "account-password-mismatch" : undefined}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="min-h-11 !pr-12"
                placeholder="Neues Passwort wiederholen"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:text-[var(--foreground)]"
                aria-label={showConfirm ? "Passwort verbergen" : "Passwort anzeigen"}
              >
                {showConfirm ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {confirmPassword && confirmPassword !== newPassword && (
            <p id="account-password-mismatch" role="status" className="text-sm text-[var(--destructive)]">Die Passwörter stimmen nicht überein.</p>
          )}
          {feedback && <FeedbackBanner type={feedback.type} message={feedback.message} />}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="default" onClick={handleCancel} disabled={isPending}>
              Abbrechen
            </Button>
            <Button type="submit" variant="primary" size="default" disabled={isPending}>
              <Save className="h-3 w-3" />
              {isPending ? "Speichern…" : "Passwort speichern"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function AccountPageClient({
  user,
  linkedPerson,
  tenantName,
  notificationPreferences,
  communicationPreferences,
  initialArea = "Profil",
}: AccountPageClientProps) {
  const router = useRouter();

  // Derive display name: prefer Person, fall back to User
  const effectiveFirstName = linkedPerson?.firstName ?? user.firstName;
  const effectiveLastName = linkedPerson?.lastName ?? user.lastName;
  const displayName = `${effectiveFirstName} ${effectiveLastName}`.trim() || "Mein Konto";
  const initials = accountInitials(effectiveFirstName, effectiveLastName);

  // Form state — initialise from canonical source
  const [firstName, setFirstName] = useState(effectiveFirstName);
  const [lastName, setLastName] = useState(effectiveLastName);
  const [phone, setPhone] = useState(linkedPerson?.phone ?? "");
  const [formFeedback, setFormFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const isDirty =
    firstName !== effectiveFirstName ||
    lastName !== effectiveLastName ||
    (linkedPerson !== null && phone !== (linkedPerson.phone ?? ""));

  // ── Profile form submit ──────────────────────────────────────────────────

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setFormFeedback(null);

    startTransition(async () => {
      try {
        const body: Record<string, string> = { firstName, lastName };
        if (linkedPerson) body.phone = phone;

        const res = await fetch("/api/account/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();

        if (!res.ok) {
          setFormFeedback({ type: "error", message: data.error ?? "Speichern fehlgeschlagen." });
          return;
        }

        setFirstName(data.firstName);
        setLastName(data.lastName);
        setPhone(data.phone ?? "");
        setFormFeedback({ type: "success", message: "Profil erfolgreich gespeichert." });
        router.refresh();
      } catch {
        setFormFeedback({
          type: "error",
          message: "Speichern fehlgeschlagen. Bitte erneut versuchen.",
        });
      }
    });
  };

  const [emailOpen, setEmailOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [area, setArea] = useState<AccountArea>(initialArea);
  const areas = [
    { label: "Profil", Icon: User },
    { label: "Sicherheit", Icon: KeyRound },
    { label: "Mitteilungen", Icon: NotificationsSceIcon },
  ] as const;

  return (
    <div data-sce-account className="[&_h2]:normal-case! [&_h2]:not-italic! [&_button]:min-h-11 mx-auto grid min-w-0 w-full grid-cols-1 max-w-4xl [overflow-wrap:anywhere] items-start gap-5 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label="Kontoeinstellungen" className="grid min-w-0 grid-cols-1 min-[380px]:grid-cols-3 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm lg:grid-cols-1 lg:p-2">
        {areas.map(({ label, Icon }) => (
          <button key={label} type="button" aria-controls={`konto-${label}`} aria-pressed={area === label} onClick={() => { if (area !== label) { setEmailOpen(false); setPasswordOpen(false); setArea(label); } }}
            className={`flex min-w-0 min-h-11 flex-row min-[380px]:flex-col items-center justify-start min-[380px]:justify-center gap-2 rounded-xl [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] px-3 min-[380px]:px-1 py-2 text-sm min-[380px]:text-[13px] font-medium sm:flex-row sm:gap-2 sm:text-sm lg:justify-start lg:px-3 ${area === label ? "bg-[var(--sce-sand)] text-[var(--sce-ink-on-sand)] font-semibold" : "text-[var(--muted)] hover:bg-[var(--surface-2)]"}`}>
            <Icon size={17} aria-hidden />{label}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        <div id="konto-Profil" hidden={area !== "Profil"} className="space-y-5">
          <Card>
            {linkedPerson ? (
              <ProfilePhoto key={linkedPerson.id} initialUrl={linkedPerson.imageUrl}
                personId={linkedPerson.id} initials={initials} name={displayName} club={tenantName} />
            ) : (
              <div className="space-y-1 [overflow-wrap:anywhere]">
                <h2 className="text-lg font-semibold">{displayName}</h2>
                <p className="text-sm text-[var(--muted)]">Für Profilfoto und Telefonnummer benötigst du ein verknüpftes Vereinsprofil.</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <div className="flex min-w-0 items-center gap-3">
                <Mail size={18} aria-hidden className="shrink-0 text-[var(--sce-primary)]" />
                <div className="min-w-0">
                  <p className="text-xs text-[var(--muted)]">Login-E-Mail</p>
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{user.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => { setEmailOpen(true); setArea("Sicherheit"); }}>E-Mail ändern</Button>
                <Button type="button" variant="secondary" onClick={() => { setPasswordOpen(true); setArea("Sicherheit"); }}>Passwort ändern</Button>
              </div>
            </div>
          </Card>
          <Card title="Persönliche Daten">
            <form onSubmit={handleSubmit} className="space-y-4" onChange={() => setFormFeedback(null)}>
              <fieldset disabled={isPending} className="min-w-0 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="account-firstName"
                      className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
                    >
                      Vorname
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <SceTextInput
                        id="account-firstName" autoComplete="given-name"
                        type="text"
                        required
                        maxLength={100}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="min-h-11 !pl-9"
                        placeholder="Vorname"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="account-lastName"
                      className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
                    >
                      Nachname
                    </label>
                    <SceTextInput
                      id="account-lastName" autoComplete="family-name"
                      type="text"
                      required
                      maxLength={100}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="min-h-11"
                      placeholder="Nachname"
                    />
                  </div>
                </div>

                {linkedPerson && (
                  <div>
                    <label
                      htmlFor="account-phone"
                      className="mb-1.5 block text-sm font-medium text-[var(--foreground)]"
                    >
                      Telefonnummer{" "}
                      <span className="font-normal text-[var(--muted)]">(optional)</span>
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                      <SceTextInput
                        id="account-phone" autoComplete="tel"
                        type="tel"
                        maxLength={50}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="min-h-11 !pl-9"
                        placeholder="+41 79 000 00 00"
                      />
                    </div>
                  </div>
                )}

              </fieldset>
              {formFeedback && (
                <FeedbackBanner type={formFeedback.type} message={formFeedback.message} />
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                {isDirty && !isPending && formFeedback?.type !== "success" && (
                  <div className="w-full sm:mr-auto sm:w-auto"><span role="status" className="inline-flex w-fit rounded-full bg-[var(--sce-sand)] px-3 py-1 text-xs font-medium text-[var(--sce-ink-on-sand)]">Ungespeicherte Änderungen</span></div>
                )}
                {isDirty && (
                  <Button type="button" variant="ghost" size="default" disabled={isPending} onClick={() => {
                    setFirstName(effectiveFirstName);
                    setLastName(effectiveLastName);
                    setPhone(linkedPerson?.phone ?? "");
                    setFormFeedback(null);
                  }}>Verwerfen</Button>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  size="default"
                  disabled={!isDirty || isPending}
                >
                  <Save className="h-3.5 w-3.5" />
                  {isPending ? "Speichern…" : "Speichern"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
        <div id="konto-Sicherheit" hidden={area !== "Sicherheit"} className="space-y-5">
          <Card title="Anmeldung"><LoginEmail email={user.email} open={emailOpen} onOpenChange={setEmailOpen} /></Card>
          {area === "Sicherheit" && (
            <Card title="Sicherheit"><PasswordChangeForm startOpen={passwordOpen} /></Card>
          )}
        </div>
        <div id="konto-Mitteilungen" hidden={area !== "Mitteilungen"} className="space-y-5">
          {tenantName && <ReadOnlyField icon={OrgUnitSceIcon} label="Aktueller Verein" value={tenantName} />}
          {communicationPreferences.length > 0 && (
            <CommunicationPreferencesSection initialPreferences={communicationPreferences} />
          )}
          {notificationPreferences.length > 0 && (
            <NotificationPreferencesSection initialPreferences={notificationPreferences} />
          )}
          {!communicationPreferences.length && !notificationPreferences.length && (
            <Card title="Mitteilungen">
              <p className="text-sm text-[var(--muted)]">Für dieses Konto sind derzeit keine Einstellungen für Mitteilungen verfügbar.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
