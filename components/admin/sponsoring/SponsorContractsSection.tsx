"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatDateShort } from "@/lib/tenant-runtime/formatters";
import { Button } from "@/components/ui/Button";
import { SectionCard } from "@/components/ui/page";
import { SponsorContractReminderFields } from "./SponsorContractReminderFields";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import {
  presentSponsorContractStatus,
  SPONSOR_CONTRACT_STATUS_OPTIONS,
} from "@/lib/sponsoring/sponsor-contract-presentation";

export type SponsorContractRow = {
  id: string;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "TERMINATED";
  startDate: string;
  endDate: string | null;
  cancellationNoticeDays: number | null;
  internalNotes: string | null;
  reminderMonthsBefore?: number[];
  reminderPersonIds?: string[];
  reminderRecipients?: { id: string; label: string }[];
};

type Props = {
  locale?: string | null;
  sponsorOrganisationId: string;
  contracts: SponsorContractRow[];
  canManage: boolean;
};

const statusTone: Record<SponsorContractRow["status"], "default" | "success" | "warning" | "muted"> =
  {
    DRAFT: "muted",
    ACTIVE: "success",
    PAUSED: "warning",
    TERMINATED: "muted",
  };

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SponsorContractsSection({ sponsorOrganisationId, contracts, canManage, locale }: Props) {
  // Date-only values are calendar days. Never shift midnight into the previous day.
  const calendar = { locale, timezone: "UTC" };
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const contractTrigger = useRef<HTMLButtonElement | null>(null);
  const contractEditor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editingId) contractEditor.current?.querySelector("select")?.focus();
    else contractTrigger.current?.focus();
  }, [editingId]);
  const [editForm, setEditForm] = useState<SponsorContractRow | null>(null);
  const [createForm, setCreateForm] = useState({
    status: "DRAFT" as SponsorContractRow["status"],
    startDate: todayIsoDate(),
    endDate: "",
    cancellationNoticeDays: "",
    internalNotes: "",
  });

  async function createContract() {
    if (!canManage) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/sponsoring/organisations/${sponsorOrganisationId}/contracts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: createForm.status,
          startDate: createForm.startDate,
          endDate: createForm.endDate.trim() ? createForm.endDate : null,
          cancellationNoticeDays: createForm.cancellationNoticeDays.trim()
            ? Number(createForm.cancellationNoticeDays)
            : null,
          internalNotes: createForm.internalNotes.trim() ? createForm.internalNotes : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Vertrag konnte nicht erstellt werden.");
        return;
      }
      setCreateForm({
        status: "DRAFT",
        startDate: todayIsoDate(),
        endDate: "",
        cancellationNoticeDays: "",
        internalNotes: "",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit() {
    if (!canManage || !editingId || !editForm) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sponsoring/organisations/${sponsorOrganisationId}/contracts/${editingId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: editForm.status,
            startDate: editForm.startDate,
            endDate: editForm.endDate,
            cancellationNoticeDays: editForm.cancellationNoticeDays,
            internalNotes: editForm.internalNotes,
            reminders: {
              monthsBefore: editForm.endDate ? editForm.reminderMonthsBefore ?? [] : [],
              personIds: editForm.endDate ? editForm.reminderPersonIds ?? [] : [],
            },
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Vertrag konnte nicht gespeichert werden.");
        return;
      }
      setEditingId(null);
      setEditForm(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Verträge">
      {contracts.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]">Noch keine Verträge erfasst.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
          {contracts.map((contract) => (
            <li key={contract.id} id={`sponsor-contract-${contract.id}`} className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--foreground)]">
                  <span className="tabular-nums">
                    <time dateTime={contract.startDate}>{formatDateShort(contract.startDate, calendar)}</time>
                    {" – "}
                    {contract.endDate ? (
                      <time dateTime={contract.endDate}>{formatDateShort(contract.endDate, calendar)}</time>
                    ) : "offen"}
                  </span>
                  <span>
                    <AdminStatusPill
                      tone={statusTone[contract.status]}
                      label={presentSponsorContractStatus(contract.status)}
                    />
                  </span>
                </p>
                <p className="mt-1.5 text-xs text-[var(--text-2)]">
                  {contract.cancellationNoticeDays != null
                    ? `Kündigungsfrist: ${contract.cancellationNoticeDays} Tage`
                    : "Keine Kündigungsfrist hinterlegt"}
                </p>
              </div>
              {canManage ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm" className="min-h-11"
                  aria-label={`Bearbeiten: Vertrag ab ${formatDateShort(contract.startDate, calendar)}`}
                  onClick={(event) => {
                    contractTrigger.current = event.currentTarget;
                    setError(null);
                    setEditingId(contract.id);
                    setEditForm({ ...contract });
                  }}
                >
                  Bearbeiten
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canManage && editingId && editForm ? (
        <div ref={contractEditor} role="group" aria-label="Vertrag bearbeiten" className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">Vertrag bearbeiten</h3>
          <ContractFields value={editForm} onChange={setEditForm} />
          {editForm.endDate ? (
            <SponsorContractReminderFields
              key={editingId}
              monthsBefore={editForm.reminderMonthsBefore ?? []}
              personIds={editForm.reminderPersonIds ?? []}
              recipients={editForm.reminderRecipients ?? []}
              disabled={saving}
              onChange={(reminderMonthsBefore, reminderPersonIds) =>
                setEditForm({ ...editForm, reminderMonthsBefore, reminderPersonIds })
              }
            />
          ) : (
            <p className="mt-3 text-xs text-[var(--text-2)]">Für Vertragserinnerungen ein Enddatum angeben.</p>
          )}
          {error ? <p role="alert" className="mt-2 text-sm text-[var(--sce-danger)]">{error}</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" className="min-h-11" onClick={saveEdit} disabled={saving}>
              Speichern
            </Button>
            <Button
              type="button"
              size="sm" className="min-h-11"
              variant="secondary"
              onClick={() => {
                setEditingId(null);
                setEditForm(null);
              }}
            >
              Abbrechen
            </Button>
          </div>
        </div>
      ) : null}

      {canManage ? (
        <details className="mt-4 border-t border-[var(--border)]">
          <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-offset-2">Neuer Vertrag</summary>
          <ContractFields
            value={{
              id: "",
              status: createForm.status,
              startDate: createForm.startDate,
              endDate: createForm.endDate || null,
              cancellationNoticeDays: createForm.cancellationNoticeDays.trim()
                ? Number(createForm.cancellationNoticeDays)
                : null,
              internalNotes: createForm.internalNotes || null,
            }}
            onChange={(next) =>
              setCreateForm({
                status: next.status,
                startDate: next.startDate,
                endDate: next.endDate ?? "",
                cancellationNoticeDays:
                  next.cancellationNoticeDays != null ? String(next.cancellationNoticeDays) : "",
                internalNotes: next.internalNotes ?? "",
              })
            }
          />
          <Button type="button" className="mt-3" onClick={createContract} disabled={saving}>
            {saving ? "Erstellen…" : "Vertrag anlegen"}
          </Button>
        </details>
      ) : null}
      {error && !editingId ? <p role="alert" className="mt-2 text-sm text-[var(--sce-danger)]">{error}</p> : null}
    </SectionCard>
  );
}

function ContractFields({
  value,
  onChange,
}: {
  value: SponsorContractRow;
  onChange: (value: SponsorContractRow) => void;
}) {
  return (
    <div className="mt-3 grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Status
        <select
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.status}
          onChange={(event) =>
            onChange({ ...value, status: event.target.value as SponsorContractRow["status"] })
          }
        >
          {SPONSOR_CONTRACT_STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {presentSponsorContractStatus(status)}
            </option>
          ))}
        </select>
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Startdatum
        <input
          type="date"
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.startDate}
          onChange={(event) => onChange({ ...value, startDate: event.target.value })}
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Enddatum (optional)
        <input
          type="date"
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.endDate ?? ""}
          onChange={(event) =>
            onChange({ ...value, endDate: event.target.value.trim() ? event.target.value : null })
          }
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)]">
        Kündigungsfrist (Tage, optional)
        <input
          type="number"
          min={0}
          step={1}
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.cancellationNoticeDays ?? ""}
          onChange={(event) =>
            onChange({
              ...value,
              cancellationNoticeDays: event.target.value.trim()
                ? Number(event.target.value)
                : null,
            })
          }
        />
      </label>
      <label className="block min-w-0 text-xs font-medium text-[var(--text-2)] col-span-full">
        Interne Notizen (optional)
        <textarea
          className="mt-1 min-h-[4rem] w-full rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-base sm:text-sm"
          value={value.internalNotes ?? ""}
          onChange={(event) =>
            onChange({ ...value, internalNotes: event.target.value.trim() ? event.target.value : null })
          }
        />
      </label>
    </div>
  );
}