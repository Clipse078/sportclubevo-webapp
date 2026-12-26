"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, Loader2, Save, AlertTriangle } from "lucide-react";
import type {
  PermissionEditorModuleGroup,
} from "@/lib/roles/queries";

const MODULE_LABELS: Record<string, string> = {
  USERS: "Benutzer",
  SEASONS: "Saisons",
  TEAMS: "Teams",
  COMPETITIONS: "Wettbewerbe",
  PEOPLE: "Personen",
  EVENTS: "Events",
  FIXTURES: "Spiele",
  WOCHENPLAN: "Wochenplan",
  NEWS: "News",
  WEBSITE: "Website",
  INFOBOARD: "Infoboard",
  FUNCTIONS: "Funktionen",
  TARGETS: "Ziele",
  MEETINGS: "Meetings",
  INITIATIVES: "Initiativen",
  TEMPLATES: "Vorlagen",
  REGISTRATIONS: "Registrierungen",
  TENANTS: "Tenants",
  ORG: "Organisation",
  FACILITIES: "Anlagen",
  TRAININGS: "Trainingsplanung",
  WORKSPACE: "Workspace",
};

type Props = {
  roleId: string;
  roleName: string;
  moduleGroups: PermissionEditorModuleGroup[];
  initialAssignedKeys: string[];
};

/**
 * Inline permission editor for a single role.
 *
 * Renders all system permissions grouped by module as individually labelled switches.
 * Tracks local changes; a single "Speichern" button bulk-replaces the
 * role's permissions via PUT /api/roles/[id]/permissions.
 *
 * Warns after save that open views must be refreshed; server gates recheck rights.
 */
export default function RolePermissionEditor({
  roleId,
  roleName,
  moduleGroups,
  initialAssignedKeys,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(
    new Set(initialAssignedKeys),
  );
  const [reviewedKeys, setReviewedKeys] = useState(initialAssignedKeys);
  const [reviewRequired, setReviewRequired] = useState(false);
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDirty =
    checkedKeys.size !== reviewedKeys.length ||
    reviewedKeys.some((k) => !checkedKeys.has(k));

  const locked = saveState === "saving" || isPending || reviewRequired;

  function toggle(key: string, checked: boolean) {
    if (locked) return;
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
    setSaveState("idle");
    setErrorMsg(null);
  }

  async function handleSave() {
    if (locked || !isDirty) return;
    setSaveState("saving");
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/roles/${roleId}/permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissionKeys: Array.from(checkedKeys), expectedPermissionKeys: reviewedKeys }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error ?? "Fehler beim Speichern.");
        setSaveState("error");
        if (res.status === 409) setReviewRequired(true);
        return;
      }
      setReviewedKeys(Array.from(checkedKeys));
      setSaveState("saved");
      startTransition(() => {
        router.refresh();
      });
    } catch {
      setErrorMsg("Netzwerkfehler. Bitte erneut versuchen.");
      setSaveState("error");
    }
  }

  return (
    <div className="space-y-5">
      {/* Header bar with save button */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--muted)]" />
          <p className="text-sm font-semibold text-[var(--foreground)]">
            Berechtigungen bearbeiten
          </p>
          {isDirty && (
            <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[0.68rem] font-semibold text-amber-700">
              Ungespeicherte Änderungen
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={!isDirty || locked}
          className="fca-button-primary min-h-11 whitespace-normal disabled:opacity-50"
        >
          {saveState === "saving" || isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : saveState === "saved" ? (
            <Check className="h-4 w-4" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saveState === "saving" ? "Speichern…" : saveState === "saved" ? "Gespeichert" : "Speichern"}
        </button>
      </div>

      {/* JWT staleness warning — shown after save */}
      {saveState === "saved" && (
        <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-amber-200 bg-amber-50 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="text-[12px] text-amber-800">
            Berechtigungen gespeichert. Nutzer mit der Rolle <strong>{roleName}</strong> erhalten die aktuellen Rechte bei der nächsten Serverprüfung. Offene Ansichten bitte neu laden.
          </p>
        </div>
      )}

      {/* Error */}
      {saveState === "error" && errorMsg && (
        <div role="alert" className="rounded-[var(--radius-xl)] border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] font-medium text-rose-700">
          {errorMsg}
          {reviewRequired && <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Neu laden und prüfen</button>}
        </div>
      )}

      {/* Permission checklist by module */}
      {moduleGroups.map(({ module, permissions }) => {
        const keys = permissions.map((p) => p.key);
        const checkedInModule = keys.filter((k) => checkedKeys.has(k)).length;
        const moduleLabel = MODULE_LABELS[module] ?? module;

        return (
          <div key={module} className="sce-detail-section">
            <div className="sce-detail-section-header">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-[var(--foreground)]">
                  {moduleLabel}
                </span>
                <span className="text-xs text-[var(--muted)]">
                  {checkedInModule} von {keys.length} aktiv
                </span>
              </div>
            </div>
            <div className="sce-detail-section-body">
              <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {permissions.map((perm) => (
                  <label
                    key={perm.id}
                    className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-xl [overflow-wrap:anywhere] has-[:checked]:border-[var(--sce-primary)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--sce-primary)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 transition hover:border-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
                  >
                    <NativeSwitch
                      checked={checkedKeys.has(perm.key)}
                      disabled={locked}
                      onChange={(e) => toggle(perm.key, e.target.checked)}
                    />
                    <div className="min-w-0">
                      <p className="text-[0.78rem] font-semibold leading-snug text-[var(--foreground)]">
                        {perm.name}
                      </p>
                      <p className="mt-1 font-mono text-xs leading-relaxed text-[var(--text-2)] [overflow-wrap:anywhere]">
                        {perm.key}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {moduleGroups.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <KeyRound className="h-10 w-10 text-[var(--muted)]" />
          <p className="text-sm text-[var(--muted)]">
            Keine Berechtigungen in der Datenbank gefunden.
          </p>
        </div>
      )}
    </div>
  );
}
