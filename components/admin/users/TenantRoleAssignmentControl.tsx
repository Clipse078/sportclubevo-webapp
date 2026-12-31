"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Save, Shield } from "lucide-react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";

type RoleOption = {
  id: string;
  name: string;
  isSystem: boolean;
};

type Props = {
  userId: string;
  availableRoles: RoleOption[];
  initialRoleIds: string[];
  canManage: boolean;
};

export default function TenantRoleAssignmentControl({
  userId,
  availableRoles,
  initialRoleIds,
  canManage,
}: Props) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialRoleIds),
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Reset the draft if the server's authoritative assignments or the person changes.
  // A refresh with the same IDs must not wipe a pending edit.
  const baselineKey = JSON.stringify([userId, [...initialRoleIds].sort()]);
  const [previousBaseline, setPreviousBaseline] = useState(baselineKey);
  if (previousBaseline !== baselineKey) {
    setPreviousBaseline(baselineKey);
    setSelectedIds(new Set(initialRoleIds));
    setError(null);
  }

  const isDirty =
    selectedIds.size !== initialRoleIds.length ||
    initialRoleIds.some((id) => !selectedIds.has(id));

  function resolveSaveErrorMessage(raw: string | undefined, status: number): string {
    if (raw && raw !== "Forbidden") return raw;
    if (status === 403) {
      return "Keine Berechtigung, Mandantenrollen für diese Person zu verwalten.";
    }
    return "Die Rollenänderung konnte nicht gespeichert werden.";
  }

  function toggle(roleId: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(roleId);
      } else {
        next.delete(roleId);
      }
      return next;
    });
    setError(null);
  }

  function save() {
    startTransition(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/admin/users/${userId}/roles`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roleIds: Array.from(selectedIds) }),
        });
        const data = await res.json();
        if (!res.ok) {
          const message =
            typeof data?.error === "string"
              ? resolveSaveErrorMessage(data.error, res.status)
              : resolveSaveErrorMessage(undefined, res.status);
          setError(message);
          return;
        }
        router.refresh();
      } catch {
        setError("Netzwerkfehler. Bitte versuche es erneut.");
      }
    });
  }

  if (availableRoles.length === 0) {
    return (
      <p className="text-sm text-[var(--muted)]">
        Keine Rollen für diesen Club definiert.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {availableRoles.map((role) => {
          const checked = selectedIds.has(role.id);
          const switchId = `role-switch-${role.id}`;
          return (
            <li
              key={role.id}
              className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-xl focus-within:outline-2 focus-within:outline-[var(--sce-primary)] border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                {role.isSystem ? (
                  <ProductDomainSceIcon
                    name="roles-access"
                    size={12}
                    className="h-3.5 w-3.5 flex-shrink-0 text-[var(--muted)]"
                  />
                ) : (
                  <Shield className="h-3.5 w-3.5 flex-shrink-0 text-[var(--muted)]" />
                )}
                <label htmlFor={canManage ? switchId : undefined} className="min-w-0 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">
                  {role.name}
                </label>
              </div>
              {canManage ? (
                <SwitchThumb
                  id={switchId}
                  checked={checked}
                  disabled={isPending}
                  onChange={(next) => toggle(role.id, next)}
                  aria-label={`${role.name} ${checked ? "deaktivieren" : "aktivieren"}`}
                />
              ) : (
                <span
                  role="img"
                  aria-label={checked ? "Aktiv" : "Inaktiv"}
                  className={`shrink-0 text-xs font-semibold ${checked ? "text-[var(--sce-primary)]" : "text-[var(--muted)]"}`}
                >
                  {checked ? "Aktiv" : "Inaktiv"}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {isDirty ? (
        <p className="text-[0.78rem] font-medium text-amber-800">
          Nicht gespeicherte Auswahl — gespeicherte Rollen bleiben bis zum Speichern unverändert.
        </p>
      ) : null}

      {error ? (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
          <p className="text-[0.78rem] font-medium text-rose-700">{error}</p>
        </div>
      ) : null}

      {canManage ? (
        <button
          type="button"
          onClick={save}
          disabled={!isDirty || isPending}
          className="fca-button-primary inline-flex h-auto min-h-11 max-w-full items-center gap-1.5 whitespace-normal py-2 disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          {isPending ? "Speichern…" : "Änderungen speichern"}
        </button>
      ) : null}
    </div>
  );
}
