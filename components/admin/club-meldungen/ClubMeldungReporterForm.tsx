"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CLUB_MELDUNG_CATEGORY_LABELS } from "@/lib/club-meldungen/copy";
import type { ClubMeldungCategory } from "@prisma/client";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import ClubMeldungReporterAttachments, {
  type ReporterAttachmentDraft,
} from "@/components/admin/club-meldungen/ClubMeldungReporterAttachments";

const CATEGORY_OPTIONS = Object.entries(CLUB_MELDUNG_CATEGORY_LABELS) as [
  ClubMeldungCategory,
  string,
][];

type Props = {
  tenantSlug: string;
  tenantId: string;
  actorUserId: string;
  initial?: {
    subject?: string;
    description?: string;
    locationHint?: string;
    category?: ClubMeldungCategory;
    urgent?: boolean;
    urgentNote?: string;
    attachmentIds?: string[];
  };
  errorMessage?: string | null;
};

type StoredDraft = NonNullable<Props["initial"]> & { idempotencyKey?: string | null };

function draftStorageKey(tenantId: string, actorUserId: string) {
  return `meldung-draft-v2:${JSON.stringify([tenantId, actorUserId])}`;
}

function readScopedDraft(key: string): StoredDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Record<string, unknown>;
    if (!draft || typeof draft !== "object") return null;
    const category = CATEGORY_OPTIONS.find(([value]) => draft.category === value)?.[0];
    return {
      subject: typeof draft.subject === "string" ? draft.subject : undefined,
      description: typeof draft.description === "string" ? draft.description : undefined,
      locationHint: typeof draft.locationHint === "string" ? draft.locationHint : undefined,
      category,
      urgent: typeof draft.urgent === "boolean" ? draft.urgent : undefined,
      urgentNote: typeof draft.urgentNote === "string" ? draft.urgentNote : undefined,
      attachmentIds: Array.isArray(draft.attachmentIds)
        ? draft.attachmentIds.filter((id): id is string => typeof id === "string" && id.length > 0)
        : undefined,
      idempotencyKey: typeof draft.idempotencyKey === "string" && draft.idempotencyKey.trim()
        ? draft.idempotencyKey : null,
    };
  } catch {
    return null;
  }
}

function writeScopedDraft(key: string, draft: StoredDraft) {
  // Session storage may be unavailable. The active in-memory form remains
  // usable and its idempotency key still survives retries within this mount.
  try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* storage blocked */ }
}

function subscribeHydration() { return () => {}; }
function clientReady() { return true; }
function serverReady() { return false; }

export default function ClubMeldungReporterForm(props: Props) {
  const hydrated = useSyncExternalStore(subscribeHydration, clientReady, serverReady);
  if (!hydrated) return <p role="status" className="text-sm text-[var(--text-2)]">Entwurf wird geladen…</p>;
  const draftKey = draftStorageKey(props.tenantId, props.actorUserId);
  // A new actor or tenant mounts a fresh form; never restore unowned legacy
  // tenant-only drafts or share their global idempotency key.
  return <ScopedReporterForm key={draftKey} {...props} draftKey={draftKey} />;
}

function ScopedReporterForm({ tenantSlug, initial, errorMessage, draftKey }: Props & { draftKey: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [stored] = useState(() => readScopedDraft(draftKey));
  const idempotencyKeyRef = useRef<string | null>(stored?.idempotencyKey ?? null);
  const completedRef = useRef(false);
  const submitRequestRef = useRef<AbortController | null>(null);
  useEffect(() => () => submitRequestRef.current?.abort(), []);
  const [subject, setSubject] = useState(stored?.subject ?? initial?.subject ?? "");
  const [description, setDescription] = useState(stored?.description ?? initial?.description ?? "");
  const [locationHint, setLocationHint] = useState(stored?.locationHint ?? initial?.locationHint ?? "");
  const [category, setCategory] = useState<ClubMeldungCategory>(
    stored?.category ?? initial?.category ?? "DAMAGE_OR_PROBLEM",
  );
  const [urgent, setUrgent] = useState(stored?.urgent ?? initial?.urgent ?? false);
  const [urgentNote, setUrgentNote] = useState(stored?.urgentNote ?? initial?.urgentNote ?? "");
  const [localError, setLocalError] = useState<string | null>(errorMessage ?? null);
  const [attachments, setAttachments] = useState<ReporterAttachmentDraft[]>(() =>
    (stored?.attachmentIds ?? initial?.attachmentIds ?? []).map((id, index) => ({
      localId: `restored-${index}-${id}`,
      attachmentId: id,
      filename: `Anhang ${index + 1}`,
      contentType: "application/octet-stream",
      size: 0,
      status: "READY",
    })),
  );
  const uploadsBusy = attachments.some((row) => row.status === "UPLOADING");
  const readyAttachmentIds = useMemo(() => attachments
    .filter((row) => row.status === "READY" && row.attachmentId)
    .map((row) => row.attachmentId as string), [attachments]);

  const draft = useMemo(() => ({
    subject, description, locationHint, category, urgent, urgentNote,
    attachmentIds: readyAttachmentIds,
  }), [subject, description, locationHint, category, urgent, urgentNote, readyAttachmentIds]);

  useEffect(() => {
    if (!completedRef.current) writeScopedDraft(draftKey, {
      ...draft, idempotencyKey: idempotencyKeyRef.current,
    });
  }, [draftKey, draft]);

  function submit() {
    if (uploadsBusy) {
      setLocalError("Bitte warten, bis alle Anhänge hochgeladen sind.");
      return;
    }
    if (completedRef.current || submitRequestRef.current) return;
    const controller = new AbortController();
    submitRequestRef.current = controller;
    setLocalError(null);
    startTransition(async () => {
      try {
        const idempotencyKey = idempotencyKeyRef.current ?? crypto.randomUUID();
        idempotencyKeyRef.current = idempotencyKey;
        // Persist before dispatch so a failed response or reload can retry the exact operation.
        writeScopedDraft(draftKey, { ...draft, idempotencyKey });
        const response = await fetch(`/api/tenants/${tenantSlug}/meldungen`, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            idempotencyKey,
            subject,
            description,
            category,
            locationHint: locationHint || null,
            urgent,
            urgentNote: urgent ? urgentNote : null,
            attachmentIds: readyAttachmentIds,
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setLocalError(payload.error ?? "Meldung konnte nicht gespeichert werden.");
          return;
        }
        completedRef.current = true;
        try { sessionStorage.removeItem(draftKey); } catch { /* successful server commit is authoritative */ }
        router.push(
          `/tenant/${tenantSlug}/anliegen/${payload.meldung.id}?created=${payload.created ? "1" : "0"}`,
        );
        router.refresh();
      } catch {
        if (!controller.signal.aborted) setLocalError("Netzwerkfehler — bitte erneut versuchen.");
      } finally {
        if (submitRequestRef.current === controller) submitRequestRef.current = null;
      }
    });
  }

  return (
    <form
      className="mx-auto flex w-full min-w-0 max-w-2xl flex-col gap-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 [overflow-wrap:anywhere] sm:p-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending && !uploadsBusy) submit();
      }}
    >
      {localError ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {localError}
        </p>
      ) : null}

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold text-[var(--foreground)]">Betreff</span>
        <input
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          disabled={pending}
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold text-[var(--foreground)]">Beschreibung</span>
        <textarea
          required
          rows={6}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          disabled={pending}
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold text-[var(--foreground)]">Kategorie</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ClubMeldungCategory)}
          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          disabled={pending}
        >
          {CATEGORY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold text-[var(--foreground)]">Ort oder Bereichshinweis (optional)</span>
        <input
          value={locationHint}
          onChange={(e) => setLocationHint(e.target.value)}
          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          disabled={pending}
        />
      </label>

      <SwitchToggle
        id="meldung-urgent"
        label="Dringend?"
        description="Signalisiert Dringlichkeit — kein Notruf und keine Garantie für Sofortreaktion."
        checked={urgent}
        onChange={setUrgent}
        disabled={pending}
      />

      <ClubMeldungReporterAttachments
        tenantSlug={tenantSlug}
        attachments={attachments}
        onChange={setAttachments}
        disabled={pending}
      />

      {urgent ? (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold text-[var(--foreground)]">Kurze Erläuterung</span>
          <input
            required
            value={urgentNote}
            onChange={(e) => setUrgentNote(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
            disabled={pending}
          />
        </label>
      ) : null}

      <button
        type="submit"
        disabled={pending || uploadsBusy}
        className="sce-button-primary min-h-11 rounded-xl px-4 py-2 text-sm font-medium disabled:opacity-60"
      >
        {pending ? "Wird gesendet…" : "Anliegen melden"}
      </button>
    </form>
  );
}