"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Archive, Check, Loader2, RotateCcw, Save } from "lucide-react";

type Props = {
  roleId: string;
  initialName: string;
  initialUpdatedAt: string;
  initialPermissionKeys: string[];
  initialDescription: string | null;
  isArchived: boolean;
  isSystem: boolean;
};

/**
 * Name/description/archive-state editor for a tenant custom role.
 * Protected (`isSystem`) roles render every field disabled — the server
 * (`updateTenantRoleDetails`) rejects these writes too, this is purely a UX
 * shortcut to avoid a round trip that would only ever fail.
 */
export default function TenantRoleDetailsForm({
  roleId,
  initialName,
  initialUpdatedAt,
  initialPermissionKeys,
  initialDescription,
  isArchived,
  isSystem,
}: Props) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [baseline, setBaseline] = useState(() => ({ expectedUpdatedAt: initialUpdatedAt, expectedPermissionKeys: initialPermissionKeys }));
  const [needsReload, setNeedsReload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const isDirty = name !== initialName || description !== (initialDescription ?? "");

  const busy = submitting || archiving;
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (busy || needsReload) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenant/roles/${roleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...baseline, name, description: description.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data?.code === "STALE_REVIEW") setNeedsReload(true);
        setError(data?.error ?? "Rolle konnte nicht gespeichert werden.");
        return;
      }
      setBaseline({ expectedUpdatedAt: data.role.updatedAt, expectedPermissionKeys: data.role.permissionKeys });
      setSaved(true);
      router.refresh();
    } catch {
      setError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchiveToggle() {
    if (busy || needsReload) return;
    if (!confirmArchive) {
      setConfirmArchive(true);
      return;
    }
    setArchiving(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenant/roles/${roleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...baseline, isArchived: !isArchived }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data?.code === "STALE_REVIEW") setNeedsReload(true);
        setError(data?.error ?? "Aktion fehlgeschlagen.");
        return;
      }
      setBaseline({ expectedUpdatedAt: data.role.updatedAt, expectedPermissionKeys: data.role.permissionKeys });
      setConfirmArchive(false);
      router.refresh();
    } catch {
      setError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setArchiving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {isSystem && (
        <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-amber-200 bg-amber-50 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="text-[12px] text-amber-800">
            Diese Rolle ist systemgeschützt. Name, Beschreibung und Aktiv-Status können nicht
            geändert werden.
          </p>
        </div>
      )}

      <div>
        <label htmlFor="tenant-role-name" className="sce-data-label">
          Rollenname
        </label>
        <input
          id="tenant-role-name"
          type="text"
          value={name}
          disabled={isSystem || busy || needsReload}
          onChange={(e) => setName(e.target.value)}
          className="fca-input mt-1 w-full"
          maxLength={120}
        />
      </div>
      <div>
        <label htmlFor="tenant-role-description" className="sce-data-label">
          Beschreibung
        </label>
        <textarea
          id="tenant-role-description"
          value={description}
          disabled={isSystem || busy || needsReload}
          onChange={(e) => setDescription(e.target.value)}
          className="fca-input mt-1 w-full"
          rows={2}
        />
      </div>

      {error && (
        <div role="alert" className="rounded-[var(--radius-xl)] border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] font-medium text-rose-700">
          {error}
          {needsReload && <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Neu laden und prüfen</button>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="submit"
          disabled={isSystem || !isDirty || busy || needsReload}
          className="fca-button-primary disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : saved && !isDirty ? (
            <Check className="h-4 w-4" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {submitting ? "Speichern…" : "Speichern"}
        </button>

        {!isSystem && (
          <div className="flex items-center gap-2">
            {confirmArchive && (
              <span className="text-[0.75rem] font-medium text-[var(--text-2)]">
                {isArchived ? "Bestehende Zuweisungen können dadurch wieder Zugriff erhalten. Reaktivieren?" : "Bestehende Zuweisungen verlieren den Zugriff über diese Rolle. Archivieren?"}
              </span>
            )}
            <button
              type="button"
              onClick={handleArchiveToggle}
              disabled={busy || needsReload}
              className="fca-button-secondary flex items-center gap-2 disabled:opacity-50"
            >
              {archiving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isArchived ? (
                <RotateCcw className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
              {isArchived ? (confirmArchive ? "Ja, reaktivieren" : "Reaktivieren") : confirmArchive ? "Ja, archivieren" : "Archivieren"}
            </button>
            {confirmArchive && (
              <button
                type="button"
                onClick={() => setConfirmArchive(false)}
                className="text-[0.75rem] font-medium text-[var(--text-2)] hover:text-[var(--foreground)]"
              >
                Abbrechen
              </button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
