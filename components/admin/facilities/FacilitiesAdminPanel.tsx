"use client";
import { ReviewBar } from "@/components/admin/shared/AdminReview";
import { matchesText } from "@/lib/admin/review";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { SportVenueGlyph } from "@/components/design-system/icons/SportProfileGlyph";
import type { TenantSportCategory } from "@/lib/tenant-runtime/sport-profile";

import { useId, useRef, useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Archive,
  ChevronDown,
  ChevronRight,
  Building2,
  MapPin,
  Trash2,
  AlertTriangle,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { AddFacilityResourceButton } from "@/components/admin/facilities/AddFacilityResourceButton";
import CreateFacilityComposerDialog, {
  type CreateFacilityResult,
} from "@/components/admin/facilities/CreateFacilityComposerDialog";
import { PopoverContent } from "@/components/ui/Popover";
import type { FacilityType, FacilityResourceType, FacilityStatus } from "@prisma/client";

// ── Types matching lib/facilities/queries.ts ─────────────────────────────────

type ResourceRow = {
  id: string;
  name: string;
  code: string;
  type: FacilityResourceType;
  status: FacilityStatus;
  sortOrder: number;
};

type FacilityRow = {
  id: string;
  name: string;
  type: FacilityType;
  status: FacilityStatus;
  sortOrder: number;
  resources: ResourceRow[];
};

// ── Props ─────────────────────────────────────────────────────────────────────

type Props = {
  initialFacilities: FacilityRow[];
  canManage: boolean;
  canDelete: boolean;
  tenantId: string;
  sportProfile?: TenantSportCategory | null;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const FACILITY_TYPE_LABELS: Record<FacilityType, string> = {
  PITCH: "Spielfeld",
  DRESSING_ROOM_BLOCK: "Garderobenblock",
  INDOOR_HALL: "Innenhalle",
  OTHER: "Sonstiges",
};

const RESOURCE_TYPE_LABELS: Record<FacilityResourceType, string> = {
  FULL_PITCH: "Ganzes Feld",
  HALF_PITCH: "Halbes Feld",
  DRESSING_ROOM: "Garderobe",
  OTHER: "Sonstiges",
};

const STATUS_LABELS: Record<FacilityStatus, string> = {
  ACTIVE: "Aktiv",
  INACTIVE: "Inaktiv",
  ARCHIVED: "Archiviert",
};

// ── Inline edit form component ────────────────────────────────────────────────

function InlineEditForm({
  value,
  onSave,
  onCancel,
  placeholder,
}: {
  value: string;
  onSave: (v: string) => void;
  onCancel: () => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = draft.trim();
        if (!trimmed) return;
        startTransition(() => onSave(trimmed));
      }}
      className="flex min-w-0 flex-wrap items-center gap-2"
    >
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label={placeholder || "Name"}
        placeholder={placeholder}
        className="fca-input min-h-11 min-w-0 flex-[1_1_12rem] py-2 text-base sm:text-sm"
      />
      <button
        type="submit"
        disabled={pending || !draft.trim()}
        className="fca-button-primary min-h-11 disabled:opacity-50"
      >
        Speichern
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)]"
      >
        Abbrechen
      </button>
    </form>
  );
}

// ── Create Resource form ──────────────────────────────────────────────────────

function CreateResourceForm({
  facilityId,
  onCreated,
  onCancel,
  onRefresh,
}: {
  facilityId: string;
  onCreated: (resource: ResourceRow) => void;
  onCancel: () => void;
  onRefresh: () => void;
}) {
  const fieldId = useId();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [type, setType] = useState<FacilityResourceType>("OTHER");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/facilities/${facilityId}/resources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), code: code.trim(), type }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? "Fehler beim Erstellen.");
        return;
      }
      const data = await res.json();
      onCreated(data.resource);
      onRefresh();
    });
  }

  return (
    <form
      onSubmit={submit}
      className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
    >
      <p className="text-xs font-semibold text-slate-700">Neue Ressource hinzufügen</p>
      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <label htmlFor={fieldId + "-Name"} className="text-sm font-medium text-[var(--text-2)]">Name</label>
          <input
            id={fieldId + "-Name"}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="z.B. Hauptplatz A"
            className="fca-input mt-1 min-h-11 min-w-0 w-full max-w-full py-2 text-base sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor={fieldId + "-Code"} className="text-sm font-medium text-[var(--text-2)]">Code</label>
          <input
            id={fieldId + "-Code"}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="z.B. STADION_A"
            className="fca-input mt-1 min-h-11 min-w-0 w-full max-w-full py-2 font-mono text-base sm:text-sm"
          />
        </div>
        <div>
          <label htmlFor={fieldId + "-Typ"} className="text-sm font-medium text-[var(--text-2)]">Typ</label>
          <select
            id={fieldId + "-Typ"}
            value={type}
            onChange={(e) => setType(e.target.value as FacilityResourceType)}
            className="fca-input mt-1 min-h-11 min-w-0 w-full max-w-full py-2 text-base sm:text-sm"
          >
            {(Object.keys(RESOURCE_TYPE_LABELS) as FacilityResourceType[]).map((t) => (
              <option key={t} value={t}>
                {RESOURCE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || !name.trim() || !code.trim()}
          className="fca-button-primary min-h-11 disabled:opacity-50"
        >
          {pending ? "Wird hinzugefügt…" : "Hinzufügen"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="fca-button-secondary min-h-11 disabled:opacity-50"
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
}

function FacilityActionsMenu({
  canManage,
  canDelete,
  isArchived,
  onEdit,
  onArchive,
  onDelete,
  label,
}: {
  canManage: boolean;
  canDelete: boolean;
  isArchived: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  label: string;
}) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={`Aktionen für ${label}`}
        className="inline-grid size-11 shrink-0 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      <PopoverContent
        open={open}
        onOpenChange={setOpen}
        anchorRef={anchorRef}
        matchAnchorWidth={false}
        maxHeight={200}
        className="min-w-[10rem] p-1"
      >
        {canManage && (
          <>
            <button
              type="button"
              disabled={isArchived}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--surface-2)] disabled:opacity-40"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              Bearbeiten
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--surface-2)]"
              onClick={() => {
                setOpen(false);
                onArchive();
              }}
            >
              <Archive className="h-3.5 w-3.5" />
              {isArchived ? "Wiederherstellen" : "Archivieren"}
            </button>
          </>
        )}
        {canDelete && (
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-500/10"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Löschen
          </button>
        )}
      </PopoverContent>
    </>
  );
}

// ── Resource row ──────────────────────────────────────────────────────────────

type ResourceImpact = {
  trainingAllocations: number;
  trainingSessionAllocations: number;
  tournamentResourceAllocations: number;
  tournamentParticipantAllocations: number;
  weekplannerPlanAllocations: number;
  eventFacilityAllocations: number;
};

function ResourceItem({
  facilityId,
  resource,
  sportProfile,
  canManage,
  canDelete,
  onUpdate,
  onRefresh,
  onDeleted,
}: {
  facilityId: string;
  resource: ResourceRow;
  sportProfile: TenantSportCategory | null;
  canManage: boolean;
  canDelete: boolean;
  onUpdate: (updated: ResourceRow) => void;
  onRefresh: () => void;
  onDeleted: (resourceId: string) => void;
}) {
  const [editingName, setEditingName] = useState(false);
  const [, startTransition] = useTransition();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteImpact, setDeleteImpact] = useState<ResourceImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isArchived = resource.status === "ARCHIVED";
  const isField = resource.type === "FULL_PITCH" || resource.type === "HALF_PITCH";

  async function openDeleteDialog() {
    setShowDeleteDialog(true);
    setDeleteImpact(null);
    setDeleteError(null);
    setLoadingImpact(true);
    try {
      const res = await fetch(
        `/api/facilities/${facilityId}/resources/${resource.id}/permanent`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Vorschau nicht verfügbar.");
      setDeleteImpact(data?.impact ?? null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Fehler.");
    } finally {
      setLoadingImpact(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(
        `/api/facilities/${facilityId}/resources/${resource.id}/permanent?confirm=true`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) { setDeleteError(data?.error ?? "Fehler."); return; }
      setShowDeleteDialog(false);
      onDeleted(resource.id);
      onRefresh();
    } catch { setDeleteError("Netzwerkfehler."); }
    finally { setDeleting(false); }
  }

  const totalAllocations = deleteImpact
    ? deleteImpact.trainingAllocations +
      deleteImpact.trainingSessionAllocations +
      deleteImpact.tournamentResourceAllocations +
      deleteImpact.tournamentParticipantAllocations +
      deleteImpact.weekplannerPlanAllocations +
      deleteImpact.eventFacilityAllocations
    : 0;

  async function patchResource(data: Record<string, unknown>) {
    const res = await fetch(`/api/facilities/${facilityId}/resources/${resource.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      onUpdate({ ...resource, ...data } as ResourceRow);
      onRefresh();
    }
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 px-2 py-1.5",
        isArchived && "opacity-50",
      )}
      data-testid="facility-resource-row"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <SportVenueGlyph sport={isField ? sportProfile : null} size={16} />
        <div className="min-w-0">
          {editingName ? (
            <InlineEditForm
              value={resource.name}
              placeholder="Ressourcenname"
              onSave={(name) => {
                startTransition(async () => {
                  await patchResource({ name });
                  setEditingName(false);
                });
              }}
              onCancel={() => setEditingName(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-[var(--foreground)]">{resource.name}</span>
              <span className="text-[11px] text-[var(--muted)]">
                {RESOURCE_TYPE_LABELS[resource.type]}
              </span>
            </div>
          )}
        </div>
      </div>

      {(canManage || canDelete) && !editingName ? (
        <FacilityActionsMenu
          canManage={canManage}
          canDelete={canDelete}
          isArchived={isArchived}
          onEdit={() => setEditingName(true)}
          onArchive={() =>
            startTransition(async () => {
              await patchResource({ status: isArchived ? "ACTIVE" : "ARCHIVED" });
            })
          }
          onDelete={openDeleteDialog}
          label={resource.name}
        />
      ) : null}

      {/* Delete confirmation dialog */}
      {showDeleteDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl">
            <h3 className="mb-1 text-base font-semibold text-slate-900">
              Ressource endgültig löschen
            </h3>
            <p className="mb-4 text-sm text-slate-500">
          &bdquo;{resource.name}&ldquo; ({resource.code}) dauerhaft entfernen.
        </p>
            {loadingImpact && (
              <p className="mb-4 text-sm text-slate-400">Auswirkungen werden geprüft…</p>
            )}
            {deleteImpact && (
              <div className="mb-4 space-y-3 text-sm">
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-lg border px-3 py-2",
                    totalAllocations > 0
                      ? "border-red-200 bg-red-50"
                      : "border-emerald-200 bg-emerald-50",
                  )}
                >
                  <AlertTriangle
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      totalAllocations > 0 ? "text-red-600" : "text-emerald-600",
                    )}
                  />
                  <p className={totalAllocations > 0 ? "text-red-800" : "text-emerald-800"}>
                    {totalAllocations > 0
                      ? `Diese Ressource wird bereits verwendet (${totalAllocations} Zuweisung${totalAllocations !== 1 ? "en" : ""}) und kann nicht gelöscht werden. Deaktiviere sie stattdessen.`
                      : "Keine Planungszuweisungen. Endgültiges Löschen ist möglich."}
                  </p>
                </div>
              </div>
            )}
            {deleteError && <p className="mb-3 text-sm text-red-600">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeleteDialog(false)}
                disabled={deleting}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Abbrechen
              </button>
              <button
                onClick={confirmDelete}
                disabled={
                  deleting ||
                  loadingImpact ||
                  !!deleteError ||
                  (deleteImpact !== null && totalAllocations > 0)
                }
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Löschen…" : "Endgültig löschen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Facility card ─────────────────────────────────────────────────────────────

type FacilityImpact = { resources: number; totalAllocationRefs: number; deletable?: boolean };

function facilityMatches(facility: FacilityRow, query: string) {
  const location = facility.name + " " + FACILITY_TYPE_LABELS[facility.type];
  return matchesText(location, query) || facility.resources.some(resource =>
    matchesText([location, resource.name, resource.code, RESOURCE_TYPE_LABELS[resource.type]].join(" "), query));
}

function FacilityCard({
  query,
  facility,
  sportProfile,
  canManage,
  canDelete,
  onUpdate,
  onRefresh,
  onDeleted,
}: {
  query: string;
  facility: FacilityRow;
  sportProfile: TenantSportCategory | null;
  canManage: boolean;
  canDelete: boolean;
  onUpdate: (updated: FacilityRow) => void;
  onRefresh: () => void;
  onDeleted: (facilityId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [closedSearch, setClosedSearch] = useState("");
  const expanded = query ? closedSearch !== query : open;
  const [editingName, setEditingName] = useState(false);
  const [addingResource, setAddingResource] = useState(false);
  const [, startTransition] = useTransition();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteImpact, setDeleteImpact] = useState<FacilityImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isArchived = facility.status === "ARCHIVED";
  const resourceCount = facility.resources.filter(resource => resource.status !== "ARCHIVED").length;

  async function openDeleteDialog() {
    setShowDeleteDialog(true);
    setDeleteImpact(null);
    setDeleteError(null);
    setLoadingImpact(true);
    try {
      const res = await fetch(`/api/facilities/${facility.id}/permanent`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Vorschau nicht verfügbar.");
      setDeleteImpact(data?.impact ?? null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Fehler.");
    } finally {
      setLoadingImpact(false);
    }
  }

  async function confirmFacilityDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/facilities/${facility.id}/permanent?confirm=true`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) { setDeleteError(data?.error ?? "Fehler."); return; }
      setShowDeleteDialog(false);
      onDeleted(facility.id);
      onRefresh();
    } catch { setDeleteError("Netzwerkfehler."); }
    finally { setDeleting(false); }
  }

  async function patchFacility(data: Record<string, unknown>) {
    const res = await fetch(`/api/facilities/${facility.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      onUpdate({ ...facility, ...data } as FacilityRow);
      onRefresh();
    }
  }

  function updateResource(updated: ResourceRow) {
    onUpdate({
      ...facility,
      resources: facility.resources.map((r) => (r.id === updated.id ? updated : r)),
    });
  }

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--border)] bg-[var(--surface)]",
        isArchived && "opacity-60",
      )}
      data-testid="facility-group"
    >
      {/* Facility header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button" aria-label={facility.name + " · Ressourcen"} aria-expanded={expanded}
          onClick={() => query ? setClosedSearch(expanded ? query : "") : setOpen(!open)}
          className="grid size-11 shrink-0 place-items-center text-[var(--text-2)]"
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>

        <SportVenueGlyph sport={facility.type === "PITCH" ? sportProfile : null} size={18} />

        <div className="min-w-0 flex-1">
          {editingName ? (
            <InlineEditForm
              value={facility.name}
              placeholder="Anlagenname"
              onSave={(name) => {
                startTransition(async () => {
                  await patchFacility({ name });
                  setEditingName(false);
                });
              }}
              onCancel={() => setEditingName(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)]">
                {facility.name}
              </span>
              <span className="text-[11px] text-[var(--muted)]">
                {FACILITY_TYPE_LABELS[facility.type]} · {resourceCount} {resourceCount === 1 ? "Ressource" : "Ressourcen"}
              </span>
              {isArchived ? (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                  Archiviert
                </span>
              ) : null}
            </div>
          )}
        </div>

        {(canManage || canDelete) && !editingName ? (
          <FacilityActionsMenu
            canManage={canManage}
            canDelete={canDelete}
            isArchived={isArchived}
            onEdit={() => setEditingName(true)}
            onArchive={() =>
              startTransition(async () => {
                await patchFacility({ status: isArchived ? "ACTIVE" : "ARCHIVED" });
              })
            }
            onDelete={openDeleteDialog}
            label={facility.name}
          />
        ) : null}
      </div>

      {/* Resources */}
        <div hidden={!expanded} className="border-t border-[var(--border)]/60 px-2 pb-2 pt-1">
          <div className="divide-y divide-[var(--border)]/40">
            {facility.resources.length === 0 ? (
              <p className="text-sm text-slate-400">Noch keine Ressourcen konfiguriert.</p>
            ) : (
              facility.resources.map((resource) => (
                <div key={resource.id} hidden={!facilityMatches({ ...facility, resources: [resource] }, query)}>
                <ResourceItem
                  facilityId={facility.id}
                  resource={resource}
                  sportProfile={sportProfile}
                  canManage={canManage}
                  canDelete={canDelete}
                  onUpdate={updateResource}
                  onRefresh={onRefresh}
                  onDeleted={(rid) => {
                    onUpdate({
                      ...facility,
                      resources: facility.resources.filter((r) => r.id !== rid),
                    });
                  }}
                />
                </div>
              ))
            )}
          </div>

          {canManage && !isArchived ? (
            addingResource ? (
              <CreateResourceForm
                facilityId={facility.id}
                onCreated={(resource) => {
                  onUpdate({ ...facility, resources: [...facility.resources, resource] });
                  setAddingResource(false);
                }}
                onCancel={() => setAddingResource(false)}
                onRefresh={onRefresh}
              />
            ) : (
              <AddFacilityResourceButton onClick={() => setAddingResource(true)} />
            )
          ) : null}
        </div>

      {/* Facility delete dialog */}
      {showDeleteDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl">
            <h3 className="mb-1 text-base font-semibold text-slate-900">
              Anlage endgültig löschen
            </h3>
            <p className="mb-4 text-sm text-slate-500">
              &bdquo;{facility.name}&ldquo; und alle Ressourcen dauerhaft entfernen.
            </p>
            {loadingImpact && <p className="mb-4 text-sm text-slate-400">Auswirkungen werden geprüft…</p>}
            {deleteImpact && (
              <div className="mb-4 space-y-3 text-sm">
                {deleteImpact.totalAllocationRefs > 0 ? (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <p className="text-red-800">
                      Diese Anlage oder ihre Ressourcen werden bereits verwendet (
                      {deleteImpact.totalAllocationRefs} Zuweisung
                      {deleteImpact.totalAllocationRefs !== 1 ? "en" : ""}) und können nicht gelöscht werden.
                      Deaktiviere sie stattdessen.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="text-amber-800">
                      <p className="font-medium">Wird gelöscht:</p>
                      <ul className="mt-1 ml-3 list-disc space-y-0.5">
                        <li>Anlage &bdquo;{facility.name}&ldquo;</li>
                        {deleteImpact.resources > 0 && (
                          <li>
                            {deleteImpact.resources} unbenutzte Ressource
                            {deleteImpact.resources !== 1 ? "n" : ""}
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}
            {deleteError && <p className="mb-3 text-sm text-red-600">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDeleteDialog(false)}
                disabled={deleting}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Abbrechen
              </button>
              <button
                onClick={confirmFacilityDelete}
                disabled={
                  deleting ||
                  loadingImpact ||
                  !!deleteError ||
                  (deleteImpact !== null && deleteImpact.totalAllocationRefs > 0)
                }
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Löschen…" : "Endgültig löschen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────

export default function FacilitiesAdminPanel({
  initialFacilities,
  sportProfile = null,
  canManage,
  canDelete,
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [facilities, setFacilities] = useState<FacilityRow[]>(initialFacilities);
  const active = facilities.filter(f => f.status === "ACTIVE");
  const groups: Record<string, FacilityRow[]> = {
    all: facilities, active,
    empty: active.filter(f => !f.resources.some(r => r.status === "ACTIVE")),
    inactive: facilities.filter(f => f.status === "INACTIVE"),
    archived: facilities.filter(f => f.status === "ARCHIVED"),
  };
  const visible = new Set(groups[filter].filter(f => facilityMatches(f, query)).map(f => f.id));
  const [showCreate, setShowCreate] = useState(false);

  // Sync local state when the server re-renders with fresh data (after router.refresh()).
  // This ensures the list reflects the latest server state after any mutation.
  useEffect(() => {
    setFacilities(initialFacilities);
  }, [initialFacilities]);

  function updateFacility(updated: FacilityRow) {
    setFacilities((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  }

  function handleRefresh() {
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {/* Action bar */}
      {canManage ? (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="fca-button-primary flex items-center gap-2"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Anlage erstellen
        </button>
      ) : null}

      <CreateFacilityComposerDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(facility: CreateFacilityResult) => {
          setQuery(""); setFilter("active");
          setFacilities((prev) => [...prev, { ...facility, resources: [] }]);
        }}
        onRefresh={handleRefresh}
      />

      {facilities.length > 0 && <ReviewBar label="Anlage, Ressource, Code"
        query={query} setQuery={setQuery} filter={filter} defaultFilter="active" setFilter={setFilter} count={visible.size}
        options={[
          ["all", "Alle Anlagen", facilities.length], ["active", "Aktiv", active.length],
          ["empty", "Aktiv ohne aktive Ressourcen", groups.empty.length],
          ["inactive", "Inaktiv", groups.inactive.length], ["archived", "Archiviert", groups.archived.length],
        ]} />}
      {facilities.length > 0 && visible.size === 0 && <p role="status" className="rounded-xl border border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">Keine Anlagen für diese Auswahl.</p>}
      {/* Facility list */}
      {facilities.length === 0 ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <ProductDomainSceIcon name="org-unit" size={20} className="mx-auto h-8 w-8 text-[var(--muted)]" />
          <p className="mt-3 text-sm font-medium text-[var(--foreground)]">
            Noch keine Anlagen konfiguriert
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {canManage ? "Erstelle eine Anlage und füge danach buchbare Ressourcen hinzu." : "Die Vereinsadministration kann Anlagen einrichten."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {facilities.map((facility) => (
            <div key={facility.id} hidden={!visible.has(facility.id)}>
            <FacilityCard query={query.trim()}
              facility={facility}
              sportProfile={sportProfile}
              canManage={canManage}
              canDelete={canDelete}
              onUpdate={updateFacility}
              onRefresh={handleRefresh}
              onDeleted={(fid) => setFacilities((prev) => prev.filter((f) => f.id !== fid))}
            />
            </div>
          ))}
        </div>
      )}

      <details className="rounded-xl border border-[var(--border)] p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Anlagen und Ressourcen erklärt</summary>
        <p className="mt-2">Eine Anlage ist ein Standort, zum Beispiel eine Halle. Eine Ressource ist eine buchbare Einheit wie ein Feld oder eine Garderobe. Ihr Code bleibt bei einer Umbenennung gleich.</p>
        <p className="mt-2">Die Wochenplanung und das Infoboard verwenden die hier gepflegten Namen.</p>
      </details>
    </div>
  );
}
