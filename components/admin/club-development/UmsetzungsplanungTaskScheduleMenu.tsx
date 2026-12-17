"use client";

import { Loader2, MoreVertical } from "lucide-react";
import { type KeyboardEvent, useCallback, useId, useRef, useState } from "react";
import { PopoverContent } from "@/components/ui/Popover";
import { CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import {
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_ACTION_ITEM_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_DIVIDER_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_EMPTY_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_GROUP_HEADING_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_PHASE_ITEM_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_POPOVER_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_SECTION_HEADING_CLASS,
  UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_THEME_SCOPE_CLASS,
} from "@/lib/club-development/umsetzungsplanung-task-schedule-menu-styles";
import {
  groupScheduleDestinationPhases,
  type UmsetzungsplanungPhaseOption,
} from "@/lib/club-development/sprints/umsetzungsplanung-workspace";
import { SCE_DS2_WHITE_EDITION } from "@/lib/design-system/sce-foundation-contract";
import { resolveSceModalOverlayThemeAttribute } from "@/lib/ui/sce-modal-overlay-theme";

type Props = {
  taskId: string;
  taskTitle: string;
  phaseOptions: UmsetzungsplanungPhaseOption[];
  sourcePhaseId?: string | null;
  canSchedule: boolean;
  canReturnToUnplanned?: boolean;
  pending?: boolean;
  onMoveToPhase: (taskId: string, phaseId: string) => void | Promise<void>;
  onReturnToUnplanned?: (taskId: string) => void | Promise<void>;
  testId?: string;
};

export default function UmsetzungsplanungTaskScheduleMenu({
  taskId,
  taskTitle,
  phaseOptions,
  sourcePhaseId = null,
  canSchedule,
  canReturnToUnplanned = false,
  pending = false,
  onMoveToPhase,
  onReturnToUnplanned,
  testId,
}: Props) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const busy = pending || saving;
  const open = menuOpen && !busy && canSchedule;
  // Keep closed row menus independent of the number of phases.
  const grouped = open ? groupScheduleDestinationPhases(phaseOptions, sourcePhaseId) : null;
  const portalledTheme = open ? resolveSceModalOverlayThemeAttribute() ?? SCE_DS2_WHITE_EDITION.themeValue : undefined;
  const focusLast = useRef(false);

  const focusMenu = useCallback((menu: HTMLDivElement | null) => {
    if (!menu) return;
    const items = menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    (items[focusLast.current ? items.length - 1 : 0] ?? menu).focus({ preventScroll: true });
    if (focusLast.current) {
      requestAnimationFrame(() => {
        if (menu.isConnected && document.activeElement === items[items.length - 1]) {
          const panel = menu.parentElement;
          if (panel) panel.scrollTop = panel.scrollHeight;
        }
      });
    }
    focusLast.current = false;
  }, []);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const { key, currentTarget } = event;
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape") event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const items = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    if (!items.length) return;
    const index = items.findIndex(item => item === document.activeElement);
    const next = key === "Home" ? 0 : key === "End" ? items.length - 1 :
      (index + (key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  async function run(action: () => void | Promise<void>) {
    if (locked.current || busy || !canSchedule) return;
    locked.current = true;
    setActionError(null);
    setMenuOpen(false);
    setSaving(true);
    try {
      await action();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Verschieben fehlgeschlagen.");
      setMenuOpen(true);
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  const pickPhase = (phaseId: string) => void run(() => onMoveToPhase(taskId, phaseId));
  const returnUnplanned = () => void run(() => onReturnToUnplanned?.(taskId));

  if (!canSchedule) {
    return (
      <span className="inline-flex h-8 w-8 items-center justify-center text-[var(--muted)]" aria-hidden>
        <MoreVertical className="h-4 w-4" />
      </span>
    );
  }

  return (
    <div className="relative flex flex-col items-end justify-center" data-testid={testId}>
      <button
        data-sce-schedule-trigger=""
        ref={triggerRef}
        type="button"
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-transparent text-[var(--muted)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={busy}
        onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          focusLast.current = event.key === "ArrowUp";
          setMenuOpen(true);
        }}
        data-testid={testId ? `${testId}-trigger` : undefined}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((open) => !open);
        }}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MoreVertical className="h-4 w-4" aria-hidden />}
        <span className="sr-only">Aktionen für {taskTitle}</span>
      </button>
      <PopoverContent
        id={menuId}
        open={open}
        onOpenChange={setMenuOpen}
        anchorRef={triggerRef}
        placement="bottom-end"
        matchAnchorWidth={false}
        maxHeight={384}
        clipOverflow
        role="dialog"
        surfaceVariant="sce-light"
        className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_POPOVER_CLASS}
      >
        <div
          data-sce-theme={portalledTheme}
          className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_THEME_SCOPE_CLASS}
          role="menu"
          ref={focusMenu}
          tabIndex={-1}
          onKeyDown={navigate}
          aria-label={`Aktionen für ${taskTitle}`}
          data-testid={testId ? `${testId}-menu` : undefined}
        >
          {actionError && <p role="alert" className="px-3 py-2 text-sm text-red-800 [overflow-wrap:anywhere]" data-testid={testId ? testId + "-error" : undefined}>
            {actionError}
          </p>}
          <p
            className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_SECTION_HEADING_CLASS}
            role="presentation"
            data-testid={testId ? `${testId}-move-heading` : undefined}
          >
            {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.taskMoveToPhaseMenuHeading}
          </p>

          {grouped && grouped.ongoing.length + grouped.planned.length > 0 ? (
            <>
              {grouped.ongoing.length > 0 ? (
                <ScheduleDestinationGroup
                  heading={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.scheduleDestinationOngoingGroup}
                  phases={grouped.ongoing}
                  taskId={taskId}
                  onPick={pickPhase}
                  testIdPrefix={testId ? `${testId}-ongoing` : undefined}
                />
              ) : null}
              {grouped.planned.length > 0 ? (
                <ScheduleDestinationGroup
                  heading={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.scheduleDestinationPlannedGroup}
                  phases={grouped.planned}
                  taskId={taskId}
                  onPick={pickPhase}
                  testIdPrefix={testId ? `${testId}-planned` : undefined}
                />
              ) : null}
            </>
          ) : (
            <p
              className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_EMPTY_CLASS}
              role="presentation"
              data-testid={testId ? `${testId}-empty` : undefined}
            >
              {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.taskScheduleDestinationEmpty}
            </p>
          )}

          {canReturnToUnplanned && onReturnToUnplanned ? (
            <>
              <div className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_DIVIDER_CLASS} role="separator" />
              <button
                type="button"
                role="menuitem" tabIndex={-1}
                className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_ACTION_ITEM_CLASS}
                onClick={returnUnplanned}
                data-testid={testId ? `${testId}-return-unplanned` : undefined}
              >
                {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.taskMoveToUnplannedMenuAction}
              </button>
            </>
          ) : null}
        </div>
      </PopoverContent>
    </div>
  );
}

function ScheduleDestinationGroup({
  heading,
  phases,
  taskId,
  onPick,
  testIdPrefix,
}: {
  heading: string;
  phases: UmsetzungsplanungPhaseOption[];
  taskId: string;
  onPick: (phaseId: string) => void;
  testIdPrefix?: string;
}) {
  return (
    <div role="group" aria-label={heading} className="py-0.5">
      <p className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_GROUP_HEADING_CLASS} role="presentation">
        {heading}
      </p>
      {phases.map((phase) => (
        <button
          key={phase.id}
          type="button"
          role="menuitem" tabIndex={-1}
          className={UMSETZUNGSPLANUNG_TASK_SCHEDULE_MENU_PHASE_ITEM_CLASS}
          onClick={() => onPick(phase.id)}
          data-testid={testIdPrefix ? `${testIdPrefix}-${taskId}-${phase.id}` : undefined}
        >
          {phase.title}
        </button>
      ))}
    </div>
  );
}