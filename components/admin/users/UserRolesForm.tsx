"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { useRef, useState } from "react";

type RoleItem = {
  id: string;
  key: string;
  name: string;
  description: string | null;
};

type UserRolesFormProps = {
  userId: string;
  initialRoles: RoleItem[];
  initialSelectedRoleIds: string[];
  targetActive: boolean;
};

export default function UserRolesForm({
  userId,
  initialRoles,
  initialSelectedRoleIds,
  targetActive,
}: UserRolesFormProps) {
  const [roles] = useState<RoleItem[]>(initialRoles);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(initialSelectedRoleIds);
  const [reviewedRoleIds, setReviewedRoleIds] = useState(initialSelectedRoleIds);
  const [stale, setStale] = useState(false);
  const saving = useRef(false);
  const changed = selectedRoleIds.length !== reviewedRoleIds.length ||
    selectedRoleIds.some(id => !reviewedRoleIds.includes(id));
  const hiddenCount = reviewedRoleIds.filter(id => !roles.some(role => role.id === id)).length;
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggleRole(roleId: string) {
    setSelectedRoleIds((current) =>
      current.includes(roleId)
        ? current.filter((id) => id !== roleId)
        : [...current, roleId]
    );
  }

  async function handleSave() {
    if (saving.current || stale || !changed) return;
    saving.current = true;
    setSubmitting(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/users/" + userId + "/roles", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          roleIds: selectedRoleIds,
          expectedRoleIds: reviewedRoleIds,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        if (data?.code === "STALE_REVIEW" || (response.status === 409 && !data?.code)) setStale(true);
        throw new Error(data?.error ?? "Rollen konnten nicht gespeichert werden.");
      }

      if (!Array.isArray(data?.roleIds) || !data.roleIds.every((id: unknown) => typeof id === "string")) {
        setStale(true);
        throw new Error("Speicherstatus nicht eindeutig. Bitte neu laden und prüfen.");
      }
      setSelectedRoleIds(data.roleIds);
      setReviewedRoleIds(data.roleIds);
      setMessage("Rollen erfolgreich gespeichert.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ein Fehler ist aufgetreten."
      );
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-[var(--text-2)]">
        Weise diesem Benutzer die passenden Plattform-Rollen zu. Mandanten-Rollen
        werden separat verwaltet.
      </p>

      {error ? (
        <div role="alert" className="fca-status-box fca-status-box-error">{error}</div>
      ) : null}

      {message ? (
        <div role="status" className="fca-status-box fca-status-box-success">{message}</div>
      ) : null}

      {stale ? <button type="button" className="fca-button-secondary" onClick={() => window.location.reload()}>Neu laden und prüfen</button> : null}
      {hiddenCount ? <p className="text-sm text-[var(--text-2)]">{hiddenCount} nicht mehr auswählbare bestehende Zuweisung(en) bleiben erhalten.</p> : null}
      {roles.length === 0 ? (
        <div className="fca-status-box fca-status-box-muted">
          Keine Rollen gefunden.
        </div>
      ) : (
        <div className="grid gap-3">
          {roles.map((role) => (
            <label
              key={role.id}
              className="fca-section-card flex items-start gap-3 px-4 py-4"
            >
              <NativeSwitch
                checked={selectedRoleIds.includes(role.id)}
                onChange={() => toggleRole(role.id)}
                disabled={submitting || stale || (!targetActive && !selectedRoleIds.includes(role.id))}
              />

              <div>
                <div className="text-sm font-semibold text-[var(--foreground)]">
                  {role.key === "super_admin" ? "SCE Superadmin" : role.name}
                </div>
                {role.description ? (
                  <p className="mt-1 text-sm text-[var(--text-2)]">
                    {role.description}
                  </p>
                ) : null}
              </div>
            </label>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={submitting || stale || !changed || roles.length === 0}
        className="fca-button-primary"
      >
        {submitting ? "Speichern..." : "Rollen speichern"}
      </button>
    </div>
  );
}
