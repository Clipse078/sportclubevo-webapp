"use client";

/**
 * PERSON-UX-04: PersonMembershipTab — Club membership lifecycle UI.
 *
 * Replaces the former Mitgliedschaft placeholder with a real component.
 *
 * Sections:
 *   - Membership periods are presented as current, upcoming or historical.
 *   - Authorized managers can create, edit and end period records.
 *
 * Authorization: canManage is pre-resolved server-side (people.manage equivalent).
 * This component performs NO authorization checks — it only uses the passed boolean.
 *
 * INVARIANTS (enforced by the API, not here):
 *   - Ending a membership does NOT deactivate the Person.
 *   - ENDED records are permanent — no delete.
 *   - Club membership is independent of User, TenantMembership, assignments, squads.
 */

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useEffect, useState } from "react";
import { MembershipCategoryPill, type CategoryRow } from "./MembershipCategoryManager";
import { useRouter } from "next/navigation";
import { Plus, Pencil, CheckCircle2, XCircle, CircleDot, Clock3, RotateCcw } from "lucide-react";
import { PaymentSceIcon } from "@/components/icons/domain-sce-icon-components";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/page";
import { membershipPeriodOnDay, membershipCategoryPeriodConflict, nextMembershipDay, parseMembershipDay, type MembershipPeriod } from "@/lib/people/membership-validation";
import type { PersonMembershipRecord } from "@/lib/people/queries";
import type { MembershipCategorySuggestion } from "@/lib/people/membership-category-suggestion";
import { PersonMembershipStatus, PersonMembershipType } from "@prisma/client";

// ── Labels ────────────────────────────────────────────────────────────────────

const MEMBERSHIP_TYPE_LABELS: Record<PersonMembershipType, string> = {
  ACTIVE_MEMBER: "Aktivmitglied",
  PASSIVE_MEMBER: "Passivmitglied",
  HONORARY_MEMBER: "Ehrenmitglied",
  OTHER: "Sonstige" };

const MEMBERSHIP_TYPE_OPTIONS = Object.entries(MEMBERSHIP_TYPE_LABELS).map(
  ([value, label]) => ({ value: value as PersonMembershipType, label }),
);

const MEMBERSHIP_STATUS_LABELS: Record<PersonMembershipStatus, string> = {
  ACTIVE: "Aktiv",
  INACTIVE: "Inaktiv",
  ENDED: "Beendet" };

function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("de-CH", {
    timeZone: "UTC",
    day: "2-digit",
    month: "long",
    year: "numeric" });
}

// ── Status badge ──────────────────────────────────────────────────────────────

function MembershipStatusBadge({ status, period }: { status: PersonMembershipStatus; period: MembershipPeriod }) {
  if (period === "upcoming" || period === "expired") {
    const label = period === "upcoming" ? "Geplant" : "Abgelaufen";
    const Icon = period === "upcoming" ? Clock3 : XCircle;
    return (
      <span data-sce-status-tone={sceStatusTone(label)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium">
        <Icon aria-hidden className="size-3" />
        {label}
      </span>
    );
  }
  if (status === PersonMembershipStatus.ACTIVE) {
    return (
      <span data-sce-status-tone={sceStatusTone(MEMBERSHIP_STATUS_LABELS[status])} className="inline-flex items-center gap-1 rounded-full bg-[var(--sce-accent-subtle)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sce-primary)]">
        <CheckCircle2 className="h-3 w-3" />
        {MEMBERSHIP_STATUS_LABELS[status]}
      </span>
    );
  }
  if (status === PersonMembershipStatus.ENDED) {
    return (
      <span data-sce-status-tone={sceStatusTone(MEMBERSHIP_STATUS_LABELS[status])} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-3)] px-2.5 py-0.5 text-xs font-medium text-[var(--muted)]">
        <XCircle className="h-3 w-3" />
        {MEMBERSHIP_STATUS_LABELS[status]}
      </span>
    );
  }
  return (
    <span data-sce-status-tone={sceStatusTone(MEMBERSHIP_STATUS_LABELS[status])} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-3)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
      <CircleDot className="h-3 w-3" />
      {MEMBERSHIP_STATUS_LABELS[status]}
    </span>
  );
}

// ── Membership row ────────────────────────────────────────────────────────────

function MembershipRow({
  membership,
  canManage,
  onEdit,
  onEnd,
  onRenew,
  period }: {
  membership: PersonMembershipRecord;
  canManage: boolean;
  onEdit: (m: PersonMembershipRecord) => void;
  onEnd: (m: PersonMembershipRecord) => void;
  onRenew: (m: PersonMembershipRecord) => void;
  period: MembershipPeriod;
}) {
  const isCurrent = period === "current";
  const renewable = Boolean(membership.endsAt && membership.category && !membership.category.archivedAt);
  return (
    <div
      className={`group grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border bg-[var(--surface)] px-3 py-3 sm:flex sm:px-4 ${
        isCurrent ? "border-[var(--border)] border-l-2 border-l-[var(--sce-primary)]" : "border-[var(--border)]"
      }`}
    >
      <div
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-3)] text-[var(--muted)]"
      >
        <PaymentSceIcon className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {membership.category ? <MembershipCategoryPill name={membership.category.name} colorHex={membership.category.colorHex} /> : <span className="text-sm font-semibold text-[var(--foreground)]">{MEMBERSHIP_TYPE_LABELS[membership.membershipType]}</span>}
          <MembershipStatusBadge status={membership.status} period={period} />
          {membership.memberNumber ? (
            <span className="text-xs text-[var(--muted)]">Nr. {membership.memberNumber}</span>
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
          <span>
            {period === "upcoming" ? "Beginn:" : "Mitglied seit:"} <span className="text-[var(--text-2)]">{formatDate(membership.startsAt)}</span>
          </span>
          {membership.endsAt ? (
            <span>
              Austritt: <span className="text-[var(--text-2)]">{formatDate(membership.endsAt)}</span>
            </span>
          ) : null}
          {membership.notes ? (
            <span className="min-w-0 max-w-full truncate sm:max-w-[280px]">{membership.notes}</span>
          ) : null}
        </div>
      </div>

      {canManage && (membership.status !== PersonMembershipStatus.ENDED || renewable) ? (
        <div className="col-start-2 flex shrink-0 items-center justify-self-end gap-1">
          {renewable && <button type="button" title="Mitgliedschaft erneuern" aria-label={"Mitgliedschaft "+membership.category?.name+" erneuern"} onClick={() => onRenew(membership)} className="flex size-11 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-3)]"><RotateCcw className="size-4" aria-hidden/></button>}
          {membership.status !== PersonMembershipStatus.ENDED && <>
          <button
            type="button"
            title="Bearbeiten"
            aria-label="Mitgliedschaft bearbeiten"
            onClick={() => onEdit(membership)}
            className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Mitgliedschaft beenden"
            onClick={() => onEnd(membership)}
            className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--sce-danger)]"
          >
            <XCircle className="h-3.5 w-3.5" />
          </button></>}
        </div>
      ) : null}
    </div>
  );
}

// ── Create / Edit form dialog ─────────────────────────────────────────────────

type MembershipFormValues = {
  membershipType: PersonMembershipType;
  categoryId: string;
  memberNumber: string;
  startsAt: string;
  endsAt: string;
  notes: string;
};

function MembershipFormDialog({
  open,
  onClose,
  title,
  initialValues,
  suggestForPersonId,
  editing = false,
  existingCategory,
  existingRecords,
  excludedId,
  onSubmit,
  submitting,
  submitError }: {
  open: boolean;
  onClose: () => void;
  title: string;
  initialValues: MembershipFormValues;
  suggestForPersonId?: string;
  editing?: boolean;
  existingCategory?: PersonMembershipRecord["category"];
  existingRecords: PersonMembershipRecord[];
  excludedId?: string;
  onSubmit: (values: MembershipFormValues) => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const [values, setValues] = useState<MembershipFormValues>(initialValues);

  const [requestedDay, setRequestedDay] = useState(initialValues.startsAt);
  const [requestRevision, setRequestRevision] = useState(0);
  const requestKey = JSON.stringify([suggestForPersonId ?? null,requestedDay,requestRevision]);
  const [catalog,setCatalog]=useState<{
    key:string; categories:CategoryRow[]; suggestion:MembershipCategorySuggestion|null;
    suggestionUnavailable:boolean; confirmedDay:string|null; error:boolean;
  }|null>(null);
  const currentCatalog=catalog?.key===requestKey && !existingCategory ? catalog : null;
  const categories=currentCatalog?.categories??[];
  const suggestion=currentCatalog?.suggestion??null;
  const categoryError=currentCatalog?.error??false;
  const suggestionUnavailable=currentCatalog?.suggestionUnavailable??false;
  const confirmedDay=currentCatalog?.confirmedDay??null;
  const loadingCategory=!existingCategory && currentCatalog===null;
  useEffect(() => {
    if (existingCategory) return;
    const controller = new AbortController();
    const catalogUrl = "/api/membership-categories";
    const url = suggestForPersonId ? `${catalogUrl}?suggestFor=${encodeURIComponent(suggestForPersonId)}&onDate=${encodeURIComponent(requestedDay)}` : catalogUrl;
    fetch(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Katalog nicht verfügbar");
      return response.json();
    }).then(data => {
      if (controller.signal.aborted) return;
      const suggestion = suggestForPersonId && typeof data.suggestion?.categoryId === "string" &&
          typeof data.suggestion.orgUnitName === "string" &&
          (data.suggestion.source === "team" || data.suggestion.source === "organisation")
        ? data.suggestion : null;
      setCatalog({key:requestKey,suggestion,suggestionUnavailable:data.suggestionUnavailable===true,
        confirmedDay:requestedDay,error:false,
        categories:Array.isArray(data.categories)?data.categories.filter((row:CategoryRow)=>!row.archivedAt):[]});
    }).catch(() => {
      if (!controller.signal.aborted) setCatalog({key:requestKey,categories:[],suggestion:null,
        suggestionUnavailable:false,confirmedDay:null,error:true});
    });
    return () => controller.abort();
  }, [existingCategory, suggestForPersonId, requestedDay, requestKey]);

  const options = categories.filter(row => !editing || row.legacyType === initialValues.membershipType);
  const suggestedCategory = suggestion && values.startsAt === confirmedDay
    ? options.find(row => row.id === suggestion.categoryId)
    : undefined;

  const invalidDates = !parseMembershipDay(values.startsAt) || Boolean(values.endsAt &&
    (!parseMembershipDay(values.endsAt) || values.endsAt < values.startsAt));
  const expandsPeriod = values.startsAt < initialValues.startsAt ||
    Boolean(initialValues.endsAt && (!values.endsAt || values.endsAt > initialValues.endsAt));
  const overlap = !invalidDates && (!editing || !existingCategory || expandsPeriod) &&
    membershipCategoryPeriodConflict(existingRecords,values.categoryId,values.startsAt,values.endsAt,excludedId);
  const unavailableCategory = Boolean(values.categoryId && !existingCategory && !options.some(row => row.id === values.categoryId));
  function refreshSuggestion() {
    if (!parseMembershipDay(values.startsAt) || loadingCategory) return;
    setRequestedDay(values.startsAt);setRequestRevision(current=>current+1);
  }

  function selectCategory(category: CategoryRow) {
    setValues(current => ({ ...current, categoryId: category.id, membershipType: category.legacyType }));
  }


  const set = (key: keyof MembershipFormValues) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => setValues((v) => ({ ...v, [key]: e.target.value }));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => onSubmit(values)}
            disabled={submitting || invalidDates || overlap || unavailableCategory}
          >
            {submitting ? "Speichern…" : "Speichern"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {submitError ? (
          <p className="rounded-lg bg-[var(--sce-danger-bg,#fee2e2)] px-3 py-2 text-sm text-[var(--sce-danger)]">
            {submitError}
          </p>
        ) : null}

        <div>
          <label htmlFor="membership-category" className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
            Mitgliedschaftstyp
          </label>
          {existingCategory ? <div className="space-y-1"><MembershipCategoryPill name={existingCategory.name} colorHex={existingCategory.colorHex} /><p className="text-xs text-[var(--muted)]">Für einen Typwechsel die bisherige Mitgliedschaft beenden und eine neue erfassen.</p></div> : <select
            id="membership-category"
            value={values.categoryId ? "category:" + values.categoryId : values.membershipType}
            onChange={e => {
              const option = options.find(row => "category:" + row.id === e.target.value);
              if (option) selectCategory(option);
              else setValues(v => ({ ...v, categoryId: "", membershipType: e.target.value as PersonMembershipType }));
            }}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
          >
            {loadingCategory && values.categoryId && <option value={"category:"+values.categoryId}>Gewählter Typ wird geprüft…</option>}
            {options.map(row => <option key={row.id} value={"category:" + row.id}>{row.name}</option>)}
            {MEMBERSHIP_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>}
          {suggestedCategory && suggestion && suggestedCategory.id !== values.categoryId && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
              <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                <span className="font-medium">Vorschlag: {suggestedCategory.name}</span>
                <span className="block text-xs text-[var(--muted)]">{suggestion.source === "team" ? "Teamvorgabe" : suggestion.orgUnitName} · aktuelle Saison</span>
              </p>
              <Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={() => selectCategory(suggestedCategory)}>
                Übernehmen
              </Button>
            </div>
          )}
          {suggestForPersonId && <div className="mt-2 flex flex-wrap items-center gap-2"><Button type="button" variant="secondary" size="sm" className="min-h-11" onClick={refreshSuggestion} disabled={loadingCategory || !parseMembershipDay(values.startsAt)}>{loadingCategory ? "Vorschlag wird geprüft…" : "Vorschlag aktualisieren"}</Button>{values.startsAt !== confirmedDay && !loadingCategory && <span className="text-xs text-[var(--muted)]">Vorschlag für das gewählte Eintrittsdatum neu prüfen.</span>}</div>}
          {suggestionUnavailable && (
            <p role="status" className="mt-1 text-xs text-[var(--muted)]">
              Der Vorschlag ist momentan nicht verfügbar. Sie können den Typ direkt wählen.
            </p>
          )}
          {unavailableCategory && !loadingCategory && <p role="alert" className="text-xs text-[var(--sce-danger)]">Der gewählte Typ ist nicht mehr verfügbar. Bitte einen aktiven Typ wählen.</p>}
          {categoryError && <p role="status" className="text-xs text-[var(--muted)]">Individuelle Typen konnten nicht geladen werden.</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
            Mitgliedsnummer <span className="font-normal text-[var(--muted)]">(optional)</span>
          </label>
          <input
            type="text"
            value={values.memberNumber}
            onChange={set("memberNumber")}
            placeholder="z.B. 12345"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="membership-start-date" className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
              Eintrittsdatum <span className="text-[var(--sce-danger)]">*</span>
            </label>
            <input
              type="date" id="membership-start-date"
              value={values.startsAt}
              onChange={set("startsAt")}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
            />
          </div>
          <div>
            <label htmlFor="membership-end-date" className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
              Austrittsdatum <span className="font-normal text-[var(--muted)]">(optional)</span>
            </label>
            <input
              type="date" id="membership-end-date" min={values.startsAt || undefined}
              value={values.endsAt}
              onChange={set("endsAt")}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
            />
          </div>
        </div>

        {invalidDates && <p role="alert" className="text-xs text-[var(--sce-danger)]">Eintritt und Austritt prüfen. Der Austritt darf nicht vor dem Eintritt liegen.</p>}
        {overlap && <p role="alert" className="text-xs text-[var(--sce-danger)]">Dieser Typ überschneidet sich mit einer bestehenden Mitgliedschaft. Andere Typen können parallel bestehen.</p>}
        <div>
          <label className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
            Notizen <span className="font-normal text-[var(--muted)]">(optional)</span>
          </label>
          <textarea
            value={values.notes}
            onChange={set("notes")}
            rows={2}
            placeholder="Interne Notizen zur Mitgliedschaft"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
          />
        </div>
      </div>
    </Dialog>
  );
}

// ── End membership dialog ─────────────────────────────────────────────────────

function EndMembershipDialog({
  open,
  onClose,
  membership,
  onConfirm,
  submitting,
  submitError }: {
  open: boolean;
  onClose: () => void;
  membership: PersonMembershipRecord | null;
  onConfirm: (endsAt: string) => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const today = new Date().toISOString().split("T")[0];
  const [endsAt, setEndsAt] = useState(today);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mitgliedschaft beenden"
      description="Die Mitgliedschaft wird als beendet markiert. Der Datensatz bleibt permanent erhalten."
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => onConfirm(endsAt)}
            disabled={submitting || !endsAt}
          >
            {submitting ? "Beenden…" : "Mitgliedschaft beenden"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {submitError ? (
          <p className="rounded-lg bg-[var(--sce-danger-bg,#fee2e2)] px-3 py-2 text-sm text-[var(--sce-danger)]">
            {submitError}
          </p>
        ) : null}

        {membership ? (
          <p className="text-sm text-[var(--text-2)]">
            <span className="font-semibold">{membership.category?.name ?? MEMBERSHIP_TYPE_LABELS[membership.membershipType]}</span>
            {" — Mitglied seit "}
            <span className="font-semibold">{formatDate(membership.startsAt)}</span>
          </p>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-semibold text-[var(--text-2)]">
            Austrittsdatum <span className="text-[var(--sce-danger)]">*</span>
          </label>
          <input
            type="date"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]"
          />
        </div>
      </div>
    </Dialog>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

type PersonMembershipTabProps = {
  personId: string;
  memberships: PersonMembershipRecord[];
  membershipDay?: string;
  canManage: boolean;
};

const EMPTY_FORM: MembershipFormValues = {
  membershipType: PersonMembershipType.ACTIVE_MEMBER,
  categoryId: "",
  memberNumber: "",
  startsAt: new Date().toISOString().split("T")[0],
  endsAt: "",
  notes: "" };

export default function PersonMembershipTab({
  personId,
  memberships: initialMemberships,
  membershipDay = new Date().toISOString().slice(0, 10),
  canManage }: PersonMembershipTabProps) {
  const router = useRouter();
  const [memberships, setMemberships] = useState<PersonMembershipRecord[]>(initialMemberships);

  // ── Dialog state ─────────────────────────────────────────────────────────
  const [createOpen, setCreateOpen] = useState(false);
  const [renewalDraft, setRenewalDraft] = useState<MembershipFormValues | null>(null);
  const [editTarget, setEditTarget] = useState<PersonMembershipRecord | null>(null);
  const [endTarget, setEndTarget] = useState<PersonMembershipRecord | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const periods = memberships.map(membership => ({
    membership,
    period: membershipPeriodOnDay(membership, membershipDay),
  }));
  const current = periods.filter(({ period }) => period === "current");
  const sections = [
    { title: current.length === 1 ? "Aktuelle Mitgliedschaft" : "Aktuelle Mitgliedschaften", rows: current },
    { title: "Geplante Mitgliedschaften", rows: periods.filter(({ period }) => period === "upcoming") },
    { title: "Mitgliedschaftsverlauf", rows: periods.filter(({ period }) => period === "ended" || period === "expired") },
  ];

  // ── Create ────────────────────────────────────────────────────────────────
  async function handleCreate(values: MembershipFormValues) {
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/people/${personId}/memberships`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          membershipType: values.membershipType,
          ...(values.categoryId ? { categoryId: values.categoryId } : {}),
          memberNumber: values.memberNumber || null,
          startsAt: values.startsAt,
          endsAt: values.endsAt || null,
          notes: values.notes || null }) });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Fehler beim Erstellen.");
        return;
      }
      setMemberships((prev) =>
        [data.membership, ...prev].sort(
          (a, b) =>
            new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
        ),
      );
      setCreateOpen(false);
      router.refresh();
    } catch {
      setSubmitError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Update ────────────────────────────────────────────────────────────────
  async function handleUpdate(values: MembershipFormValues) {
    if (!editTarget) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/people/${personId}/memberships/${editTarget.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            membershipType: values.membershipType,
          ...(values.categoryId ? { categoryId: values.categoryId } : {}),
            memberNumber: values.memberNumber || null,
            startsAt: values.startsAt,
            endsAt: values.endsAt || null,
            notes: values.notes || null }) },
      );
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Fehler beim Speichern.");
        return;
      }
      setMemberships((prev) =>
        prev
          .map((m) => (m.id === editTarget.id ? data.membership : m))
          .sort(
            (a, b) =>
              new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
          ),
      );
      setEditTarget(null);
      router.refresh();
    } catch {
      setSubmitError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setSubmitting(false);
    }
  }

  // ── End ───────────────────────────────────────────────────────────────────
  async function handleEnd(endsAt: string) {
    if (!endTarget) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/people/${personId}/memberships/${endTarget.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "end", endsAt }) },
      );
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Fehler beim Beenden.");
        return;
      }
      setMemberships((prev) =>
        prev
          .map((m) => (m.id === endTarget.id ? data.membership : m))
          .sort(
            (a, b) =>
              new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
          ),
      );
      setEndTarget(null);
      router.refresh();
    } catch {
      setSubmitError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setSubmitting(false);
    }
  }

  function openCreate() {setSubmitError(null);setRenewalDraft(null);setCreateOpen(true);}
  function openRenew(m:PersonMembershipRecord) {
    if (!m.endsAt || !m.category || m.category.archivedAt) return;
    setSubmitError(null);
    setRenewalDraft({...EMPTY_FORM,membershipType:m.membershipType,categoryId:m.category.id,
      startsAt:nextMembershipDay(m.endsAt),endsAt:"",memberNumber:"",notes:""});
    setCreateOpen(true);
  }

  function openEdit(m: PersonMembershipRecord) {
    setSubmitError(null);
    setEditTarget(m);
  }

  function openEnd(m: PersonMembershipRecord) {
    setSubmitError(null);
    setEndTarget(m);
  }

  const editFormValues: MembershipFormValues = editTarget
    ? {
        membershipType: editTarget.membershipType,
        categoryId: editTarget.category?.id ?? "",
        memberNumber: editTarget.memberNumber ?? "",
        startsAt: new Date(editTarget.startsAt).toISOString().split("T")[0],
        endsAt: editTarget.endsAt
          ? new Date(editTarget.endsAt).toISOString().split("T")[0]
          : "",
        notes: editTarget.notes ?? "" }
    : EMPTY_FORM;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-[var(--foreground)]">Mitgliedschaft</h3>
        {canManage && memberships.length > 0 ? (
          <Button
            variant="primary"
            size="sm"
            className="min-h-11"
            onClick={openCreate}
          >
            <Plus className="h-3.5 w-3.5" />
            Mitgliedschaft erfassen
          </Button>
        ) : null}
      </div>

      {/* Empty state — no memberships at all */}
      {memberships.length === 0 ? (
        <EmptyState
          icon={<PaymentSceIcon className="h-8 w-8" />}
          heading="Keine Mitgliedschaft"
          description={
            canManage
              ? "Diese Person ist noch kein Vereinsmitglied. Mitgliedschaft erfassen, um die Geschichte zu beginnen."
              : "Diese Person hat keine Vereinsmitgliedschaft. Externe Personen (Sponsoren, Kontakte) können ohne Mitgliedschaft existieren."
          }
          action={
            canManage ? (
              <Button
                variant="primary"
                size="sm"
                onClick={openCreate}
              >
                <Plus className="h-3.5 w-3.5" />
                Mitgliedschaft erfassen
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {sections.map(({ title, rows }) => rows.length > 0 && (
            <section key={title} aria-label={title}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                {title}
              </h3>
              <div className="space-y-2">
                {rows.map(({ membership, period }) => (
                  <MembershipRow
                    key={membership.id}
                    membership={membership}
                    period={period}
                    canManage={canManage}
                    onEdit={openEdit}
                    onEnd={openEnd}
                    onRenew={openRenew}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Create dialog */}
      {createOpen && <MembershipFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Mitgliedschaft erfassen"
        initialValues={renewalDraft ?? {...EMPTY_FORM, startsAt: membershipDay}}
        existingRecords={memberships}
        suggestForPersonId={personId}
        onSubmit={handleCreate}
        submitting={submitting}
        submitError={submitError}
      />}

      {/* Edit dialog */}
      {editTarget && <MembershipFormDialog
        open={!!editTarget}
        editing
        existingCategory={editTarget.category}
        onClose={() => setEditTarget(null)}
        title="Mitgliedschaft bearbeiten"
        initialValues={editFormValues}
        existingRecords={memberships}
        excludedId={editTarget.id}
        onSubmit={handleUpdate}
        submitting={submitting}
        submitError={submitError}
      />}

      {/* End dialog */}
      <EndMembershipDialog
        open={!!endTarget}
        onClose={() => setEndTarget(null)}
        membership={endTarget}
        onConfirm={handleEnd}
        submitting={submitting}
        submitError={submitError}
      />
    </div>
  );
}
