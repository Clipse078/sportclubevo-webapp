"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Calendar, Pencil } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/page";
import type { PersonAssignment } from "@/lib/people/queries";
import { getPersonFunctionLabel, PERSON_FUNCTION_OPTIONS, personAssignmentVersion } from "@/lib/people/functions";

type OrgUnitOption = { id: string; name: string };
type TeamOption = { id: string; name: string; shortName?: string | null };
type SeasonOption = { id: string; name: string };

type PersonAssignmentsTabProps = {
  personId: string;
  assignments: PersonAssignment[];
  canManage: boolean;
  orgUnits: OrgUnitOption[];
  teams: TeamOption[];
  activeSeason: SeasonOption | null;
};

function AssignmentStatusBadge({ status }: { status: string }) {
  if (status === "ACTIVE") return null;
  return (
    <span data-sce-status-tone={sceStatusTone(status === "INACTIVE" ? "Inaktiv" : "Ausstehend")} className="rounded-full bg-[var(--surface-3)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)]">
      {status === "INACTIVE" ? "Inaktiv" : "Ausstehend"}
    </span>
  );
}

function AssignmentRow({
  assignment,
  canManage,
  onDelete,
  onEdit,
}: {
  assignment: PersonAssignment;
  canManage: boolean;
  onDelete: (a: PersonAssignment) => void;
  onEdit: (a: PersonAssignment) => void;
}) {
  const fn = getPersonFunctionLabel(assignment.functionKey);

  return (
    <div className="group flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 transition hover:bg-[var(--surface-2)]">
      <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--sce-accent-subtle)] text-[var(--sce-primary)]">
        {assignment.team ? <ProductDomainSceIcon name="people" size={16} /> : <ProductDomainSceIcon name="org-unit" size={16} />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {assignment.team?.name ?? assignment.orgUnit?.name ?? "—"}
          </span>
          <span className="inline-flex items-center rounded-full bg-[var(--sce-accent-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--sce-primary)]">
            {fn || assignment.functionKey || "—"}
          </span>
          <AssignmentStatusBadge status={assignment.status} />
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
          {assignment.team && assignment.orgUnit && (
            <span className="flex items-center gap-1">
              <ProductDomainSceIcon name="org-unit" size={12} />
              {assignment.orgUnit.name}
            </span>
          )}
          {assignment.season && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {assignment.season.name}
            </span>
          )}
          {assignment.notes && (
            <span className="truncate max-w-[200px]">{assignment.notes}</span>
          )}
        </div>
      </div>

      {canManage ? (
        <div className="flex flex-shrink-0 flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(assignment)}
            className="flex size-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--foreground)] focus-visible:outline-2"
            title="Bearbeiten"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(assignment)}
            className="flex size-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-red-50 hover:text-red-600 focus-visible:outline-2"
            title="Zuordnung entfernen"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function PersonAssignmentsTab({
  personId,
  assignments: initialAssignments,
  canManage,
  orgUnits,
  teams,
  activeSeason,
}: PersonAssignmentsTabProps) {
  const router = useRouter();
  const [assignments, setAssignments] = useState<PersonAssignment[]>(initialAssignments);
  const [loadedAssignments, setLoadedAssignments] = useState(initialAssignments);
  const mutationBusy = useRef(false);
  // A router refresh must replace local optimistic rows, including after conflicts.
  if (initialAssignments !== loadedAssignments) {
    setLoadedAssignments(initialAssignments);
    setAssignments(initialAssignments);
  }

  // Add assignment sheet
  const [addOpen, setAddOpen] = useState(false);
  const [addOrgUnitId, setAddOrgUnitId] = useState("");
  const [addTeamId, setAddTeamId] = useState("");
  const [addCustomFunction, setAddCustomFunction] = useState("");
  const [addFunctionKey, setAddFunctionKey] = useState("");
  const [addSeasonId, setAddSeasonId] = useState(activeSeason?.id ?? "");
  const [addNotes, setAddNotes] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit assignment sheet
  const [editTarget, setEditTarget] = useState<PersonAssignment | null>(null);
  const [editCustomFunction, setEditCustomFunction] = useState("");
  const [editFunctionKey, setEditFunctionKey] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<PersonAssignment | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openDelete(a: PersonAssignment) {
    setDeleteError(null);
    setDeleteTarget(a);
  }

  function openAdd() {
    setAddOrgUnitId("");
    setAddTeamId("");
    setAddFunctionKey("");
    setAddCustomFunction("");
    setAddSeasonId(activeSeason?.id ?? "");
    setAddNotes("");
    setAddError(null);
    setAddOpen(true);
  }

  function openEdit(a: PersonAssignment) {
    setEditTarget(a);
    const custom = a.functionKey?.startsWith("ANDERE:");
    setEditFunctionKey(custom ? "ANDERE" : a.functionKey ?? "");
    setEditCustomFunction(custom ? getPersonFunctionLabel(a.functionKey) : "");
    setEditNotes(a.notes ?? "");
    setEditError(null);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (mutationBusy.current || !canManage) return;
    if (addFunctionKey === "ANDERE" && !addCustomFunction.trim()) {
      setAddError("Bitte eine Funktionsbezeichnung eingeben.");
      return;
    }
    if (!addOrgUnitId || !addFunctionKey) {
      setAddError("Organisationseinheit und Funktion sind erforderlich.");
      return;
    }
    mutationBusy.current = true;
    setAddLoading(true);
    setAddError(null);
    try {
      const res = await fetch(`/api/people/${personId}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgUnitId: addOrgUnitId,
          teamId: addTeamId || null,
          customFunction: addFunctionKey === "ANDERE" ? addCustomFunction.trim() : undefined,
          functionKey: addFunctionKey,
          seasonId: addSeasonId || null,
          notes: addNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddError(data?.error ?? "Zuordnung konnte nicht erstellt werden.");
        return;
      }
      setAddOpen(false);
      router.refresh();
      // Optimistically update
      const newAssignment = data.assignment as PersonAssignment;
      setAssignments((prev) => [...prev, newAssignment]);
    } catch {
      setAddError("Netzwerkfehler.");
    } finally {
      mutationBusy.current = false;
      setAddLoading(false);
    }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (mutationBusy.current || !canManage) return;
    if (editFunctionKey === "ANDERE" && !editCustomFunction.trim()) {
      setEditError("Bitte eine Funktionsbezeichnung eingeben.");
      return;
    }
    if (!editTarget) return;
    mutationBusy.current = true;
    setEditLoading(true);
    setEditError(null);
    try {
      const res = await fetch(
        `/api/people/${personId}/assignments/${editTarget.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customFunction: editFunctionKey === "ANDERE" ? editCustomFunction.trim() : undefined,
            functionKey: editFunctionKey || null,
            notes: editNotes.trim() || null,
            expectedVersion: personAssignmentVersion(editTarget.updatedAt),
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data?.error ?? "Fehler beim Speichern.");
        if (res.status === 409 || res.status === 403 || res.status === 404) router.refresh();
        return;
      }
      setEditTarget(null);
      router.refresh();
      const updated = data.assignment as PersonAssignment;
      setAssignments((prev) =>
        prev.map((a) => (a.id === updated.id ? updated : a)),
      );
    } catch {
      setEditError("Netzwerkfehler.");
    } finally {
      mutationBusy.current = false;
      setEditLoading(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || mutationBusy.current || !canManage) return;
    mutationBusy.current = true;
    setDeleteLoading(true);
    setDeleteError(null);
    const version = personAssignmentVersion(deleteTarget.updatedAt);
    try {
      const res = await fetch(
        `/api/people/${personId}/assignments/${deleteTarget.id}${version ? `?version=${encodeURIComponent(version)}` : ""}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setDeleteTarget(null);
        router.refresh();
        setAssignments((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      } else {
        const data = await res.json().catch(() => ({}));
        setDeleteError(data?.error ?? "Entfernen nicht möglich.");
        if (res.status === 409 || res.status === 403 || res.status === 404) router.refresh();
      }
    } catch {
      setDeleteError("Netzwerkfehler. Bitte Liste neu laden und die Zuordnung prüfen.");
    } finally {
      mutationBusy.current = false;
      setDeleteLoading(false);
    }
  }

  const activeAssignments = assignments.filter((a) => a.status === "ACTIVE");
  const inactiveAssignments = assignments.filter((a) => a.status !== "ACTIVE");

  // Group by OrgUnit
  const byOrgUnit = activeAssignments.reduce<
    Record<string, { orgUnitName: string; assignments: PersonAssignment[] }>
  >((acc, a) => {
    const key = a.orgUnit?.id ?? "other";
    if (!acc[key]) {
      acc[key] = { orgUnitName: a.orgUnit?.name ?? "Sonstige", assignments: [] };
    }
    acc[key].assignments.push(a);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-[var(--foreground)]">
          Aktive Zuordnungen
        </h3>
        {canManage && activeAssignments.length>0 ? (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--sce-primary)] transition hover:bg-[var(--surface-2)] focus-visible:outline-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Zuordnung hinzufügen
          </button>
        ) : null}
      </div>

      {/* Active assignments grouped by OrgUnit */}
      {activeAssignments.length === 0 ? (
        <EmptyState
          icon={<ProductDomainSceIcon name="people" size={20} />}
          heading="Noch keine Zuordnung"
          description="Ordne diese Person einer Organisationseinheit oder einem Team zu."
          action={
            canManage ? (
              <button
                type="button"
                onClick={openAdd}
                className="fca-button-primary"
              >
                + Zuordnung hinzufügen
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {Object.entries(byOrgUnit).map(([, { orgUnitName, assignments: grpAssignments }]) => (
            <div key={orgUnitName}>
              <p className="mb-2 text-sm font-semibold text-[var(--muted)]">
                {orgUnitName}
              </p>
              <div className="space-y-2">
                {grpAssignments.map((a) => (
                  <AssignmentRow
                    key={a.id}
                    assignment={a}
                    canManage={canManage}
                    onDelete={openDelete}
                    onEdit={openEdit}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inactive assignments */}
      {inactiveAssignments.length > 0 ? (
        <div>
          <h3 className="mb-3 text-sm font-semibold text-[var(--muted)]">
            Frühere / Inaktive Zuordnungen
          </h3>
          <div className="space-y-2">
            {inactiveAssignments.map((a) => (
              <AssignmentRow
                key={a.id}
                assignment={a}
                canManage={canManage}
                onDelete={openDelete}
                onEdit={openEdit}
              />
            ))}
          </div>
        </div>
      ) : null}

      {/* ── Add Assignment Sheet ─────────────────────────────────────── */}
      <Sheet
        open={addOpen}
        onClose={() => { if (!mutationBusy.current) setAddOpen(false); }}
        title="Zuordnung hinzufügen"
        description="Person einer Organisationseinheit oder einem Team zuordnen."
        footer={
          <div className="flex items-center justify-end gap-3">
            <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={addLoading}>
              Abbrechen
            </Button>
            <Button
              type="submit"
              form="add-assignment-form"
              loading={addLoading}
              disabled={!canManage}
            >
              Zuordnung speichern
            </Button>
          </div>
        }
      >
        <form id="add-assignment-form" onSubmit={handleAdd} className="space-y-4 px-1">
          {addError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {addError}
            </div>
          ) : null}

          <div>
            <label className="fca-label block" htmlFor="add-org-unit">Organisationseinheit *</label>
            <select id="add-org-unit"
              value={addOrgUnitId}
              onChange={(e) => { setAddOrgUnitId(e.target.value); setAddTeamId(""); }}
              className="fca-input"
              required
            >
              <option value="">Bitte wählen…</option>
              {orgUnits.map((ou) => (
                <option key={ou.id} value={ou.id}>{ou.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="fca-label block" htmlFor="add-team">Team</label>
            <select id="add-team"
              value={addTeamId}
              onChange={(e) => setAddTeamId(e.target.value)}
              className="fca-input"
            >
              <option value="">Kein Team (nur OrgUnit)</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.shortName ?? t.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="fca-label block" htmlFor="add-fn">Funktion *</label>
            <select id="add-fn"
              value={addFunctionKey}
              onChange={(e) => setAddFunctionKey(e.target.value)}
              className="fca-input"
              required
            >
              <option value="">Bitte wählen…</option>
              {PERSON_FUNCTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          {addFunctionKey === "ANDERE" && (
            <div>
              <label className="fca-label block" htmlFor="add-custom-function">Funktionsbezeichnung *</label>
              <input id="add-custom-function" className="fca-input" type="text" required maxLength={80}
                placeholder="z. B. Materialverantwortliche/r"
                value={addCustomFunction} onChange={(e) => setAddCustomFunction(e.target.value)} />
            </div>
          )}

          {activeSeason ? (
            <div>
              <label className="fca-label block" htmlFor="add-season">Saison</label>
              <select id="add-season"
                value={addSeasonId}
                onChange={(e) => setAddSeasonId(e.target.value)}
                className="fca-input"
              >
                <option value="">Keine Saison</option>
                <option value={activeSeason.id}>{activeSeason.name} (Aktiv)</option>
              </select>
            </div>
          ) : null}

          <div>
            <label className="fca-label block" htmlFor="add-notes">Notizen</label>
            <textarea id="add-notes"
              value={addNotes}
              onChange={(e) => setAddNotes(e.target.value)}
              rows={2}
              placeholder="Optionale Notizen zur Zuordnung…"
              maxLength={500}
              className="fca-input resize-none"
            />
          </div>
        </form>
      </Sheet>

      {/* ── Edit Assignment Sheet ─────────────────────────────────────── */}
      <Sheet
        open={!!editTarget}
        onClose={() => { if (!mutationBusy.current) setEditTarget(null); }}
        title="Zuordnung bearbeiten"
        footer={
          <div className="flex items-center justify-end gap-3">
            <Button variant="secondary" onClick={() => setEditTarget(null)} disabled={editLoading}>
              Abbrechen
            </Button>
            <Button
              type="submit"
              form="edit-assignment-form"
              loading={editLoading}
              disabled={!canManage}
            >
              Speichern
            </Button>
          </div>
        }
      >
        <form id="edit-assignment-form" onSubmit={handleEdit} className="space-y-4 px-1">
          {editError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {editError}
            </div>
          ) : null}

          <div>
            <label className="fca-label block" htmlFor="edit-fn">Funktion</label>
            <select id="edit-fn"
              value={editFunctionKey}
              onChange={(e) => setEditFunctionKey(e.target.value)}
              className="fca-input"
            >
              <option value="">— Keine Funktion —</option>
              {PERSON_FUNCTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          {editFunctionKey === "ANDERE" && (
            <div>
              <label className="fca-label block" htmlFor="edit-custom-function">Funktionsbezeichnung *</label>
              <input id="edit-custom-function" className="fca-input" type="text" required maxLength={80}
                placeholder="z. B. Materialverantwortliche/r"
                value={editCustomFunction} onChange={(e) => setEditCustomFunction(e.target.value)} />
            </div>
          )}

          <div>
            <label className="fca-label block" htmlFor="edit-notes">Notizen</label>
            <textarea id="edit-notes"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              rows={3}
              placeholder="Optionale Notizen zur Zuordnung…"
              maxLength={500}
              className="fca-input resize-none"
            />
          </div>
        </form>
      </Sheet>

      {/* ── Delete Confirmation Dialog ────────────────────────────────── */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => { if (!mutationBusy.current) setDeleteTarget(null); }}
        title="Zuordnung entfernen"
        description="Diese Zuordnung wird dauerhaft gelöscht. Die Person selbst wird dabei nicht gelöscht."
        footer={
          <div className="flex items-center justify-end gap-3">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleteLoading}>
              Abbrechen
            </Button>
            <Button variant="danger" onClick={handleDelete} loading={deleteLoading} disabled={!canManage}>
              Zuordnung entfernen
            </Button>
          </div>
        }
      >
        {deleteError ? <p role="alert" className="text-sm text-red-700">{deleteError}</p> : null}
      </Dialog>
    </div>
  );
}
