"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
} from "lucide-react";
import PermissionMatrixFields, {
  type PermissionMatrixModuleGroup,
} from "@/components/admin/roles/PermissionMatrixFields";
import RolePermissionPreviewPanel from "@/components/admin/roles/RolePermissionPreviewPanel";
import WizardStepIndicator from "@/components/admin/teams/registration/WizardStepIndicator";
import { SectionCard } from "@/components/ui/page/SectionCard";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import {
  buildNavPermissionPresentationFromModuleGroups,
  buildNavPermissionSummary,
} from "@/lib/roles/nav-permission-presentation";
import { findMissingDelegatedPermissions } from "@/lib/roles/delegation-utils";
import { buildSelectedPermissionSummary, isDangerousPermission } from "@/lib/roles/permission-metadata";
import PilotStaffPresetCard from "@/components/admin/roles/PilotStaffPresetCard";
import { PILOT_STAFF_ROLE_NAME, PILOT_STAFF_ROLE_DESCRIPTION, previewPilotStaffPreset } from "@/lib/roles/pilot-staff-preset";

type CreateTenantRoleFormProps = {
  moduleGroups: PermissionMatrixModuleGroup[];
  actorDelegatablePermissionKeys: readonly string[];
  layout?: "page" | "composer";
  onCancel?: () => void;
  onSuccess?: (roleId: string) => void;
};

const STEPS = [
  { index: 0, label: "Profil" },
  { index: 1, label: "Berechtigungen" },
  { index: 2, label: "Überprüfen" },
] as const;

/**
 * Premium three-step tenant role creation flow. Posts to `POST /api/tenant/roles`
 * — scope and tenant id are always forced server-side.
 */
export default function CreateTenantRoleForm({
  moduleGroups,
  actorDelegatablePermissionKeys,
  layout = "page",
  onCancel,
  onSuccess,
}: CreateTenantRoleFormProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [customExpanded, setCustomExpanded] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const showPermissionPreview = step !== 0 || customExpanded;
  useEffect(() => {
    if (step === 2) reviewRef.current?.focus();
  }, [step]);

  const presentation = useMemo(
    () => buildNavPermissionPresentationFromModuleGroups(moduleGroups),
    [moduleGroups],
  );

  const pilotPreset = useMemo(() =>
    previewPilotStaffPreset(
      moduleGroups.flatMap(group => group.permissions.map(permission => permission.key)),
      actorDelegatablePermissionKeys,
    ), [moduleGroups, actorDelegatablePermissionKeys]);
  
  function usePilotPreset() {
    if (submitting || pilotPreset.selectedKeys.length === 0) return;
    setName(PILOT_STAFF_ROLE_NAME);
    setDescription(PILOT_STAFF_ROLE_DESCRIPTION);
    setSelectedKeys(new Set(pilotPreset.selectedKeys));
    setCustomExpanded(true);
    setError(null);
    setStep(2);
  }

  const accessSummary = useMemo(
    () => buildNavPermissionSummary(presentation, selectedKeys),
    [presentation, selectedKeys],
  );

  const dangerousCount = Array.from(selectedKeys).filter(isDangerousPermission).length;
  const exactAccess = useMemo(() => buildSelectedPermissionSummary(moduleGroups, selectedKeys), [moduleGroups, selectedKeys]);

  const undelegatableSelectedKeys = useMemo(
    () =>
      findMissingDelegatedPermissions(
        actorDelegatablePermissionKeys,
        Array.from(selectedKeys),
      ),
    [actorDelegatablePermissionKeys, selectedKeys],
  );

  async function handleSubmit() {
    if (submitting || undelegatableSelectedKeys.length > 0) return;
    setError(null);

    if (!name.trim()) {
      setError("Der Rollenname ist erforderlich.");
      setStep(0);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/tenant/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description.trim() || null,
          permissionKeys: Array.from(selectedKeys),
          isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Rolle konnte nicht erstellt werden.");
        setSubmitting(false);
        return;
      }
      const roleId = typeof data?.role?.id === "string" ? data.role.id : "";
      if (onSuccess) {
        onSuccess(roleId);
        return;
      }
      router.push(`/dashboard/administration/roles/${roleId}`);
      router.refresh();
    } catch {
      setError("Netzwerkfehler. Bitte erneut versuchen.");
      setSubmitting(false);
    }
  }

  function goToPermissions() {
    if (!name.trim()) {
      setError("Der Rollenname ist erforderlich.");
      return;
    }
    setError(null);
    setStep(1);
  }

  return (
    <div className="space-y-8">
      <WizardStepIndicator
        steps={[...STEPS]}
        currentStep={step}
        completedUpTo={step - 1}
      />

      <div className="grid gap-8 lg:grid-cols-3 lg:items-start">
        <div className={showPermissionPreview ? "min-w-0 space-y-6 lg:col-span-2" : "mx-auto w-full max-w-3xl min-w-0 space-y-6 lg:col-span-3"}>
          {step === 0 && (
            <SectionCard title="Zugriffsprofil">
              <PilotStaffPresetCard preview={pilotPreset} onUsePreset={usePilotPreset} />
              <button
                type="button"
                aria-expanded={customExpanded}
                aria-controls="tenant-role-custom-fields"
                onClick={() => setCustomExpanded(value => !value)}
                className="fca-button-secondary mt-4 min-h-11 max-w-full whitespace-normal"
              >
                {customExpanded ? "Individuelle Rolle ausblenden" : "Individuelle Rolle erstellen"}
              </button>
              <div id="tenant-role-custom-fields" hidden={!customExpanded} className="mt-4">
              <div className="space-y-4">
                <div>
                  <label htmlFor="role-name" className="sce-data-label">
                    Rollenname
                  </label>
                  <input
                    id="role-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="fca-input mt-1 min-h-11 w-full text-base sm:text-sm"
                    placeholder="z. B. Platzkoordinator"
                    maxLength={120}
                  />
                </div>

                <div>
                  <label htmlFor="role-description" className="sce-data-label">
                    Beschreibung (optional)
                  </label>
                  <textarea
                    id="role-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="fca-input mt-1 min-h-11 w-full text-base sm:text-sm"
                    rows={3}
                    placeholder="Kurze Beschreibung, wofür diese Rolle gedacht ist."
                  />
                </div>

                <SwitchToggle
                  id="role-is-active"
                  label="Aktiv"
                  checked={isActive}
                  onChange={setIsActive}
                />
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={goToPermissions}
                  className="fca-button-primary min-h-11 max-w-full whitespace-normal"
                >
                  Weiter zu Berechtigungen
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              </div>
            </SectionCard>
          )}

          {step === 1 && (
            <SectionCard title="Berechtigungen">
              {undelegatableSelectedKeys.length > 0 ? (
                <div className="mb-4 flex items-start gap-3 rounded-[var(--radius-xl)] border border-amber-200 bg-amber-50 px-4 py-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                  <p className="text-sm font-medium text-amber-950">
                    Sie besitzen folgende ausgewählte Berechtigungen derzeit nicht und können
                    sie nicht delegieren: {undelegatableSelectedKeys.join(", ")}
                  </p>
                </div>
              ) : null}
              <PermissionMatrixFields
                moduleGroups={moduleGroups}
                selectedKeys={selectedKeys}
                onChange={setSelectedKeys}
              />

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="fca-button-secondary min-h-11 max-w-full whitespace-normal"
                >
                  Zurück
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep(2);
                  }}
                  className="fca-button-primary min-h-11 max-w-full whitespace-normal"
                >
                  Weiter zur Überprüfung
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </SectionCard>
          )}

          {step === 2 && (
            <SectionCard title="Überprüfen">
              <div ref={reviewRef} tabIndex={-1} aria-label="Rolle überprüfen" className="space-y-6 focus:outline-none">
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium text-[var(--muted)]">Rollenname</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                      {name.trim() || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[var(--muted)]">Status</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                      {isActive ? "Aktiv" : "Inaktiv"}
                    </dd>
                  </div>
                  {description.trim() ? (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-[var(--muted)]">Beschreibung</dt>
                      <dd className="mt-1 text-sm text-[var(--foreground)]">{description.trim()}</dd>
                    </div>
                  ) : null}
                </dl>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Zugriff
                  </h4>
                  {accessSummary.length > 0 ? (
                    <AccessSummaryList sections={accessSummary} dangerousCount={dangerousCount} />
                  ) : (
                    <p className="mt-2 text-sm text-[var(--muted)]">
                      Keine Berechtigungen ausgewählt. Die Rolle wird ohne Zugriffsrechte erstellt.
                    </p>
                  )}
                </div>

                {exactAccess.length > 0 ? (
                  <details className="rounded-lg border border-[var(--border)] p-3">
                    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">
                      Alle {selectedKeys.size} ausgewählten Rechte prüfen
                    </summary>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {exactAccess.map(group => (
                        <div key={group.module} className="min-w-0">
                          <h5 className="text-xs font-semibold text-[var(--muted)]">{group.moduleLabel}</h5>
                          <ul className="mt-1 space-y-1 text-sm [overflow-wrap:anywhere]">
                            {group.items.map(item => <li key={item.key}>{item.label}</li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}

                {undelegatableSelectedKeys.length > 0 ? (
                  <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-amber-200 bg-amber-50 px-4 py-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <p className="text-sm font-medium text-amber-950">
                      Fehlende Berechtigungen für die Delegation:{" "}
                      {undelegatableSelectedKeys.join(", ")}
                    </p>
                  </div>
                ) : null}

                {error ? (
                  <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-rose-200 bg-rose-50 px-4 py-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                    <p role="alert" className="text-sm font-medium text-rose-900 [overflow-wrap:anywhere]">{error}</p>
                  </div>
                ) : null}

                <p className="text-sm text-[var(--muted)]">Die Rolle wird ohne Personenzuweisungen erstellt. Bestehende Rollen und Zugänge bleiben unverändert.</p>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="fca-button-secondary min-h-11 max-w-full whitespace-normal"
                    disabled={submitting}
                  >
                    Zurück
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting || undelegatableSelectedKeys.length > 0}
                    className="fca-button-primary min-h-11 max-w-full whitespace-normal disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    {submitting ? "Wird erstellt…" : "Rolle erstellen"}
                  </button>
                </div>
              </div>
            </SectionCard>
          )}

          {error && step !== 2 ? (
            <div className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-rose-200 bg-rose-50 px-4 py-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <p role="alert" className="text-sm font-medium text-rose-900 [overflow-wrap:anywhere]">{error}</p>
            </div>
          ) : null}
        </div>

        {showPermissionPreview ? <aside className="min-w-0 lg:col-span-1">
          <div className="lg:sticky lg:top-6">
            <RolePermissionPreviewPanel
              name={name}
              description={description}
              isActive={isActive}
              onActiveChange={setIsActive}
              presentation={presentation}
              selectedKeys={selectedKeys}
            />
          </div>
        </aside> : null}
      </div>
    </div>
  );
}

type AccessSummaryProps = {
  sections: ReturnType<typeof buildNavPermissionSummary>;
  dangerousCount: number;
};

function AccessSummaryList({ sections, dangerousCount }: AccessSummaryProps) {
  return (
    <div className="mt-3 space-y-4">
      {dangerousCount > 0 ? (
        <p className="text-xs font-medium text-amber-800">
          {dangerousCount} erweiterte Berechtigung{dangerousCount === 1 ? "" : "en"} mit dauerhaftem
          Löschen
        </p>
      ) : null}
      {sections.map((section) => (
        <div key={section.label}>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            {section.label}
          </p>
          <p className="mt-1 text-sm text-[var(--foreground)]">
            {section.modules.join(" · ")}
          </p>
        </div>
      ))}
    </div>
  );
}
