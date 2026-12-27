"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

type OrgUnitOption = { id: string; key: string; name: string; level: number; type: string };

type OrgUnitFormProps = {
  mode: "create" | "edit";
  layout?: "page" | "composer";
  orgUnitId?: string;
  parentOptions?: OrgUnitOption[];
  membershipCategoryOptions?: { id: string; name: string; archived: boolean }[];
  onSuccess?: (
    orgUnitId: string,
    meta?: { createPayload?: { name: string; key?: string; type: string; parentId: string | null; description?: string | null; status?: string } },
  ) => void;
  onCancel?: () => void;
  defaultValues?: {
    name?: string;
    key?: string;
    type?: string;
    parentId?: string;
    description?: string;
    sortOrder?: number;
    status?: string;
    defaultMembershipCategoryId?: string | null;
  };
};

const TYPE_OPTIONS = [
  { value: "CLUB", label: "Verein (Club)" },
  { value: "DIVISION", label: "Abteilung (Division)" },
  { value: "DEPARTMENT", label: "Ressort (Department)" },
  { value: "SUB_DEPARTMENT", label: "Unterressort" },
  { value: "TEAM", label: "Mannschaft (Team)" },
  { value: "COMMITTEE", label: "Ausschuss (Committee)" },
  { value: "PROJECT_GROUP", label: "Projektgruppe" },
  { value: "CUSTOM", label: "Benutzerdefiniert" },
] as const;

const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Aktiv" },
  { value: "INACTIVE", label: "Inaktiv" },
  { value: "ARCHIVED", label: "Archiviert" },
] as const;

export default function OrgUnitForm({
  mode,
  layout = "page",
  orgUnitId,
  parentOptions = [],
  membershipCategoryOptions,
  onSuccess,
  onCancel,
  defaultValues,
}: OrgUnitFormProps) {
  const router = useRouter();
  const fieldId = useId();
  const [name, setName] = useState(defaultValues?.name ?? "");
  const [key, setKey] = useState(defaultValues?.key ?? "");
  const [type, setType] = useState(defaultValues?.type ?? "DEPARTMENT");
  const [parentId, setParentId] = useState(defaultValues?.parentId ?? "");
  const [description, setDescription] = useState(defaultValues?.description ?? "");
  const [status, setStatus] = useState(defaultValues?.status ?? "ACTIVE");
  const originalCategoryId = defaultValues?.defaultMembershipCategoryId ?? null;
  const [categoryId, setCategoryId] = useState(originalCategoryId ?? "");
  const categoryChanged = mode === "edit" && membershipCategoryOptions !== undefined && (categoryId || null) !== originalCategoryId;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-generate key from name
  function handleNameChange(v: string) {
    setName(v);
    if (mode === "create" && !defaultValues?.key) {
      setKey(v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) { setError("Name ist erforderlich."); return; }
    setLoading(true);
    try {
      const url = mode === "edit" ? `/api/org-units/${orgUnitId}` : "/api/org-units";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          ...(mode === "create" ? { key: key || undefined } : {}),
          type,
          parentId: parentId || null,
          description: description || null,
          status,
          ...(categoryChanged ? {
            defaultMembershipCategoryId: categoryId || null,
            expectedDefaultMembershipCategoryId: originalCategoryId,
          } : {}),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? "Fehler beim Speichern.");
        return;
      }
      const data = await res.json().catch(() => ({}));
      const savedId =
        mode === "edit" && orgUnitId
          ? orgUnitId
          : typeof data?.orgUnit?.id === "string"
            ? data.orgUnit.id
            : "";
      if (onSuccess) {
        onSuccess(
          savedId,
          mode === "create"
            ? {
                createPayload: {
                  name: name.trim(),
                  key: key || undefined,
                  type,
                  parentId: parentId || null,
                  description: description || null,
                  status,
                },
              }
            : undefined,
        );
        return;
      }
      router.push(mode === "edit" && orgUnitId ? `/dashboard/org-units/${orgUnitId}` : "/dashboard/org-units");
      router.refresh();
    } catch { setError("Netzwerkfehler."); } finally { setLoading(false); }
  }

  const isComposer = layout === "composer";
  const fieldClass = isComposer
    ? "fca-input min-h-11 w-full min-w-0 max-w-full text-base sm:text-sm"
    : "min-h-11 min-w-0 max-w-full w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base sm:text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--sce-color-focus)]";
  const labelClass = isComposer
    ? "mb-1 block text-xs font-medium text-[var(--muted)]"
    : "mb-1.5 block text-sm font-semibold text-[var(--foreground)]";

  // Filter eligible parents (exclude self, max depth 2 for parents)
  const eligibleParents = parentOptions.filter((p) => p.id !== orgUnitId && p.level <= 1);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <div
          className={
            isComposer
              ? "rounded-xl border border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] px-4 py-3 text-sm text-[var(--sce-danger)]"
              : "rounded-[20px] border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700"
          }
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <section
        className={
          isComposer
            ? "space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4"
            : "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5"
        }
      >
        {!isComposer ? <h3 className="mb-4 border-b border-[var(--border)] pb-3 text-base font-semibold tracking-tight text-[var(--foreground)]">Einheit</h3> : null}
        <div className="grid min-w-0 gap-4 md:grid-cols-2 [&>div]:min-w-0">
          <div className="md:col-span-2">
            <label className={labelClass} htmlFor={fieldId + "-name"}>Name *</label>
            <input id={fieldId + "-name"} type="text" value={name} onChange={(e) => handleNameChange(e.target.value)} placeholder="z.B. Vorstand" className={fieldClass} required />
          </div>
          <div>
            <label className={labelClass} htmlFor={fieldId + "-key"}>{mode === "edit" ? "Key (unveränderlich)" : "Key (automatisch)"}</label>
            <input id={fieldId + "-key"}
              type="text"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="z.B. vorstand"
              readOnly={mode === "edit"}
              aria-readonly={mode === "edit"}
              className={`${fieldClass} font-mono sm:text-sm ${mode === "edit" ? "cursor-not-allowed bg-[var(--surface-2)] text-[var(--muted)]" : ""}`}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={fieldId + "-type"}>Typ</label>
            <select id={fieldId + "-type"} value={type} onChange={(e) => setType(e.target.value)} className={fieldClass}>
              {TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor={fieldId + "-parentId"}>Übergeordnete Einheit</label>
            <select id={fieldId + "-parentId"} value={parentId} onChange={(e) => setParentId(e.target.value)} className={fieldClass}>
              <option value="">— Keine (Haupteinheit) —</option>
              {eligibleParents.map((p) => (
                <option key={p.id} value={p.id}>{" ".repeat(p.level * 2)}{p.name} ({p.key})</option>
              ))}
            </select>
          </div>
          {mode === "edit" ? (
            <div>
              <label className={labelClass} htmlFor={fieldId + "-status"}>Status</label>
              <select id={fieldId + "-status"} value={status} onChange={(e) => setStatus(e.target.value)} className={fieldClass}>
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          ) : null}
          {mode === "edit" && membershipCategoryOptions && (
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor={fieldId + "-membership-category"}>Vorgeschlagener Mitgliedschaftstyp</label>
              <select
                id={fieldId + "-membership-category"}
                aria-describedby={fieldId + "-membership-category-hint"}
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className={fieldClass}
                disabled={status !== "ACTIVE" || loading}
              >
                <option value="">Kein Vorschlag</option>
                {membershipCategoryOptions.map(category => (
                  <option value={category.id} key={category.id} disabled={category.archived}>
                    {category.name}{category.archived ? " (archiviert)" : ""}
                  </option>
                ))}
              </select>
              <p id={fieldId + "-membership-category-hint"} className="mt-1.5 text-xs text-[var(--muted)]">
                Für Personen, deren Hauptteam in der aktuellen Saison primär dieser Einheit zugeordnet ist.
              </p>
            </div>
          )}
          <div className="md:col-span-2">
            <label className={labelClass} htmlFor={fieldId + "-description"}>Beschreibung</label>
            <textarea id={fieldId + "-description"} value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Optionale Beschreibung…" className={fieldClass} />
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 [&>button]:min-h-11 [&>button]:max-w-full [&>button:focus-visible]:outline-2 [&>button:focus-visible]:outline-[var(--sce-primary)]">
        <button
          type="button"
          onClick={() => (onCancel ? onCancel() : router.back())}
          className={isComposer ? "fca-button-secondary" : "rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]"}
        >
          Abbrechen
        </button>
        <button
          type="submit"
          disabled={loading}
          className={
            isComposer
              ? "fca-button-primary inline-flex items-center gap-2"
              : "inline-flex items-center gap-2 rounded-full bg-[var(--sce-primary)] px-6 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 hover:bg-[var(--sce-primary-hover)]"
          }
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "create" ? "Einheit erstellen" : "Änderungen speichern"}
        </button>
      </div>
    </form>
  );
}
