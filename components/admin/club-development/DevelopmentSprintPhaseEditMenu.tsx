"use client";

import { Loader2, MoreVertical } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEventHandler } from "react";
import type { DevelopmentSprintStatus } from "@prisma/client";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import {
  CD_SPRINT_WORKSPACE_COPY,
  CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY,
} from "@/lib/club-development/product-copy";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";

type SprintSnapshot = {
  id: string;
  slug: string;
  title: string;
  goal: string | null;
  status: DevelopmentSprintStatus;
  startsAt: string | null;
  endsAt: string | null;
};

type Props = {
  sprint: SprintSnapshot;
  canManage: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  reorderPending?: boolean;
};

function toDateInputValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export default function DevelopmentSprintPhaseEditMenu({
  sprint,
  canManage,
  canMoveUp = false,
  canMoveDown = false,
  onMoveUp,
  onMoveDown,
  reorderPending = false,
}: Props) {
  const router = useRouter();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState(sprint.title);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [startsAt, setStartsAt] = useState(toDateInputValue(sprint.startsAt));
  const [endsAt, setEndsAt] = useState(toDateInputValue(sprint.endsAt));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const editable = canManage && sprint.status !== "COMPLETED";

  const snapshotKey = JSON.stringify([sprint.id, sprint.title, sprint.goal, sprint.startsAt, sprint.endsAt]);
  const [previousSnapshot, setPreviousSnapshot] = useState(snapshotKey);
  if (previousSnapshot !== snapshotKey) {
    setPreviousSnapshot(snapshotKey);
    setTitle(sprint.title);
    setGoal(sprint.goal ?? "");
    setStartsAt(toDateInputValue(sprint.startsAt));
    setEndsAt(toDateInputValue(sprint.endsAt));
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  if (!editable) return null;

  const onSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (pending) return;
    const nextTitle = title.trim();
    if (!nextTitle) {
      setError("Titel ist erforderlich.");
      return;
    }
    if (startsAt && endsAt && endsAt < startsAt) {
      setError("Das Ende darf nicht vor dem Start liegen.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await clubDevelopmentFetchJson<{ sprint?: { slug: string } }>(
        `/api/club-development/sprints/${sprint.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: nextTitle,
            goal: goal.trim() || null,
            startsAt: startsAt ? `${startsAt}T12:00:00.000Z` : null,
            endsAt: endsAt ? `${endsAt}T12:00:00.000Z` : null,
          }),
        },
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const slug = result.data?.sprint?.slug;
      if (!slug) {
        setError("Änderung nicht bestätigt. Bitte die Planung neu laden.");
        return;
      }
      setFormOpen(false);
      setMenuOpen(false);
      router.refresh();
      if (slug !== sprint.slug) {
        router.push(`/vereinsleitung/sprints/${slug}/board`);
      }
    });
  };

  return (
    <div ref={rootRef} className={formOpen ? "relative col-span-full min-w-0" : "relative col-start-2 row-start-1 ml-2 @3xl:col-start-3"}>
      <button
        type="button"
        className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface-2)]"
        aria-label={`Aktionen für ${sprint.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        data-testid={`umsetzungsplanung-phase-menu-${sprint.slug}`}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <MoreVertical className="h-4 w-4" aria-hidden />
        <span className="sr-only">Aktionen</span>
      </button>
      {menuOpen ? (
        <div
          id={menuId}
          role="menu"
          onKeyDown={(event) => { if (event.key === "Escape") { setMenuOpen(false); rootRef.current?.querySelector("button")?.focus(); } }}
          className="absolute right-0 z-20 mt-1 min-w-[12rem] rounded-md border border-[var(--border)] bg-[var(--surface)] py-1 text-left shadow-lg"
        >
          {sprint.status === "PLANNED" && (onMoveUp || onMoveDown) ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="block min-h-11 w-full px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40"
                disabled={!canMoveUp || reorderPending}
                onClick={() => {
                  setMenuOpen(false);
                  onMoveUp?.();
                }}
                data-testid={`umsetzungsplanung-phase-move-up-${sprint.slug}`}
              >
                {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.phaseMoveUpAction}
              </button>
              <button
                type="button"
                role="menuitem"
                className="block min-h-11 w-full px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] disabled:opacity-40"
                disabled={!canMoveDown || reorderPending}
                onClick={() => {
                  setMenuOpen(false);
                  onMoveDown?.();
                }}
                data-testid={`umsetzungsplanung-phase-move-down-${sprint.slug}`}
              >
                {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.phaseMoveDownAction}
              </button>
            </>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="block min-h-11 w-full px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)]"
            onClick={() => {
              setMenuOpen(false);
              setFormOpen(true);
            }}
            data-testid={`umsetzungsplanung-phase-edit-action-${sprint.slug}`}
          >
            {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.phaseEditAction}
          </button>
        </div>
      ) : null}
      {formOpen ? (
        <form
          onSubmit={onSubmit}
          className="mt-2 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/80 p-3"
          data-testid={`umsetzungsplanung-phase-edit-form-${sprint.slug}`}
        >
          {error ? <ClubDevelopmentFormError message={error} /> : null}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Name</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={pending}
              className="min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              required
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--muted)]">
              {CD_SPRINT_WORKSPACE_COPY.phaseGoalLabel}
            </span>
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={2}
              disabled={pending}
              placeholder={CD_SPRINT_WORKSPACE_COPY.goalPlaceholder}
              className="min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
          </label>
          <div className="grid gap-3 @lg:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Start</span>
              <input
                type="date"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                disabled={pending}
                className="min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--muted)]">Ende</span>
              <input
                type="date"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                disabled={pending}
                className="min-h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={pending}
              className="min-h-11 rounded-md border border-[var(--border)] px-3 py-1.5 text-xs"
              onClick={() => {
                setFormOpen(false);
                setTitle(sprint.title);
                setGoal(sprint.goal ?? "");
                setStartsAt(toDateInputValue(sprint.startsAt));
                setEndsAt(toDateInputValue(sprint.endsAt));
              }}
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--sce-primary)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
            >
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Speichern
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}