"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useId, useState } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { SCE_FORM_CONTROL_MICRO_UX_MARKERS } from "@/lib/design-system/sce-form-control-micro-ux";

type UserFormProps = {
  mode: "create" | "edit";
  userId?: string;
  initialValues?: {
    firstName: string;
    lastName: string;
    email: string;
    isActive: boolean;
  };
  onSuccess?: (userId?: string) => void;
  onCancel?: () => void;
};

export default function UserForm({
  mode,
  userId,
  initialValues,
  onSuccess,
  onCancel,
}: UserFormProps) {
  const router = useRouter();
  const activeSwitchId = useId();

  const [firstName, setFirstName] = useState(initialValues?.firstName ?? "");
  const [lastName, setLastName] = useState(initialValues?.lastName ?? "");
  const [email, setEmail] = useState(initialValues?.email ?? "");
  const [isActive, setIsActive] = useState(initialValues?.isActive ?? true);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const url = mode === "create" ? "/api/users/create" : "/api/users/" + userId;
      const method = mode === "create" ? "POST" : "PATCH";

      const payload =
        mode === "create"
          ? { firstName, lastName, email, password }
          : { firstName, lastName, email, isActive };

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Speichern fehlgeschlagen.");
      }

      if (onSuccess) {
        onSuccess(data.user?.id);
      } else {
        router.push("/dashboard/users");
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid min-w-0 gap-4 md:grid-cols-2 [&>*]:min-w-0">
        <label className="space-y-2">
          <span className="fca-label">Vorname</span>
          <input
            className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            required
          />
        </label>

        <label className="space-y-2">
          <span className="fca-label">Nachname</span>
          <input
            className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            required
          />
        </label>
      </div>

      <label className="block space-y-2">
        <span className="fca-label">E-Mail</span>
        <input
          type="email"
          className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>

      {mode === "create" ? (
        <label className="block space-y-2">
          <span className="fca-label">Temporäres Passwort</span>
          <input
            type="password"
            className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={8}
          />
        </label>
      ) : (
        <label
          htmlFor={activeSwitchId}
          className="fca-toggle-row"
          {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
        >
          <span className="text-sm text-[var(--text-2)]">Benutzer ist aktiv</span>
          <SwitchThumb
            id={activeSwitchId}
            checked={isActive}
            onChange={setIsActive}
            aria-label="Benutzer ist aktiv"
          />
        </label>
      )}

      {error ? (
        <div role="alert" className="fca-status-box fca-status-box-error">{error}</div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap [&>button]:h-auto [&>button]:min-h-11 [&>button]:whitespace-normal [&>button]:py-2">
        <button
          type="submit"
          disabled={submitting}
          className="fca-button-primary"
        >
          {submitting
            ? "Speichern..."
            : mode === "create"
              ? "Benutzer erstellen"
              : "Benutzer speichern"}
        </button>

        <button
          type="button"
          onClick={() => (onCancel ? onCancel() : router.push("/dashboard/users"))}
          className="fca-button-secondary"
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
}
