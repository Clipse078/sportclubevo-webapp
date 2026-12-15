"use client";

import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import { Dialog } from "@/components/ui/Dialog";
import { sceFormSurfaceClasses } from "@/lib/design-system/sce-composer-form-surface";
import SceInlineDiscardConfirm from "@/components/sce/club-development/SceInlineDiscardConfirm";

import { ChevronDown, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  useTransition,
  type FormEventHandler,
} from "react";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";

type Props = {
  canCreate: boolean;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  hideHeader?: boolean;
};

export type DevelopmentSprintCreateCardHandle = {
  openForm: () => void;
};

type CreateSprintResponse = {
  sprint?: { slug?: string };
  error?: string;
};

const DevelopmentSprintCreateCard = forwardRef<DevelopmentSprintCreateCardHandle, Props>(function DevelopmentSprintCreateCard(
  { canCreate, defaultExpanded = false, expanded: expandedProp, onExpandedChange, hideHeader = false },
  ref,
) {
  const router = useRouter();
  const [expandedInternal, setExpandedInternal] = useState(defaultExpanded);
  const expanded = expandedProp ?? expandedInternal;
  const setExpanded = onExpandedChange ?? setExpandedInternal;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  useImperativeHandle(ref, () => ({
    openForm: () => setExpanded(true),
  }));

  const [person, setPerson] = useState<PersonPickerResult | null>(null);
  const [external, setExternal] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const buttons = sceFormSurfaceClasses("composer");
  function discard() {
    setPerson(null);
    setExternal(false);
    setDirty(false);
    setConfirmClose(false);
    setError(null);
    setExpanded(false);
  }
  function close() {
    if (submittingRef.current || pending) return;
    if (dirty) setConfirmClose(true);
    else discard();
  }

  if (!canCreate) return null;

  const onSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (submittingRef.current || pending) return;
    setError(null);
    const form = event.currentTarget;
    const formData = new FormData(form);
    const title = String(formData.get("title") ?? "").trim();
    const goal = String(formData.get("goal") ?? "").trim();
    const owner = String(formData.get("owner") ?? "").trim();
    const startsAt = String(formData.get("startsAt") ?? "").trim();
    const endsAt = String(formData.get("endsAt") ?? "").trim();

    if (!title) {
      setError("Titel ist erforderlich.");
      return;
    }

    if (startsAt && endsAt && endsAt < startsAt) {
      setError("Das Ende darf nicht vor dem Start liegen.");
      return;
    }
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const result = await clubDevelopmentFetchJson<CreateSprintResponse>(
          "/api/club-development/sprints",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              goal: goal || undefined,
              owner: external ? owner || undefined : undefined,
              ownerPersonId: person?.id,
              startsAt: startsAt || undefined,
              endsAt: endsAt || undefined,
              status: "PLANNED",
            }),
          },
        );
        if (!result.ok) {
          setError(result.message);
          return;
        }
        const slug = result.data.sprint?.slug;
        form.reset();
        discard();
        if (!slug) router.refresh();
        if (slug) router.push(`/vereinsleitung/sprints/${slug}`);
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const content = (
      <form onSubmit={onSubmit} onChange={() => { setDirty(true); setError(null); }} className="space-y-4 [&_input]:min-h-11 [&_input]:min-w-0 [&_label]:min-w-0">
          {confirmClose && <SceInlineDiscardConfirm onDiscard={discard} onContinueEditing={() => setConfirmClose(false)} />}
          {error ? <ClubDevelopmentFormError message={error} /> : null}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Titel *</span>
            <input
              name="title"
              required
              disabled={pending}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Ziel</span>
            <textarea
              name="goal"
              rows={2}
              disabled={pending}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
          </label>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>Verantwortlich</span>
              {!person && <button type="button" disabled={pending} className="min-h-11 text-[var(--sce-primary)]"
                onClick={() => setExternal(!external)}>
                {external ? "Person suchen" : "Externen Namen eingeben"}
              </button>}
            </div>
            {external ? <input name="owner" aria-label="Externer Name" disabled={pending}
              className="w-full rounded-lg border border-[var(--border)] px-3 text-sm" /> :
              <PeoplePicker selected={person} disabled={pending} placeholder="Person suchen …"
                onSelect={value => { setPerson(value); setDirty(true); setError(null); }}
                onClearSelected={() => setPerson(null)} />}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Start</span>
              <input
                name="startsAt"
                type="date"
                disabled={pending}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Ende</span>
              <input
                name="endsAt"
                type="date"
                disabled={pending}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div data-sce-create-actions className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" disabled={pending} onClick={close} className={buttons.cancelButtonClass}>Abbrechen</button>
            <button
              type="submit"
              disabled={pending}
              className={buttons.submitButtonClass}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Phase erstellen
            </button>
          </div>
        </form>
  );
  if (hideHeader) {
    return <Dialog open={expanded} onClose={close} size="workspace" presentation="create" title="Umsetzungsphase erstellen">
      <div data-testid="sprint-create-card">{content}</div>
    </Dialog>;
  }
  return (
    <div data-testid="sprint-create-card" className="rounded-xl border border-[var(--border)] p-4">
      <SprintCreateCollapsibleHeader expanded={expanded} onToggle={() => expanded ? close() : setExpanded(true)} />
      {expanded && content}
    </div>
  );
});

export default DevelopmentSprintCreateCard;

function SprintCreateCollapsibleHeader({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b border-[var(--border)]/60 px-3 py-2.5">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] rounded-md"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${expanded ? "rotate-180" : ""}`}
        />
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Umsetzungsphase erstellen</span>
      </button>
    </div>
  );
}