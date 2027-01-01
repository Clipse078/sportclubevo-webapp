"use client";

import { type ReactNode, useCallback, useId, useRef, useState } from "react";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import {
  buildActivityClippedDetailModel,
  buildAggregateClippedDetailModel,
  type ActivityClippedDetailGeometry,
} from "@/lib/planning-hub/activity-clipped-detail";
import { useActivityClippedDetailOffer } from "@/lib/planning-hub/use-activity-clipped-detail-offer";
import { ActivityTypePill } from "@/components/sporting-activity/ActivityTypePill";
import type { SportingActivityKind } from "@/lib/sporting-activity-presentation/types";
import type { WeekplannerItem } from "@/lib/weekplanner/types";
import PlannerOperationalStatusSection from "./PlannerOperationalStatusSection";
import {
  PLANNER_ACTIVITY_DETAIL_POPOVER_CLASS,
  PLANNER_PORTAL_WHITE_THEME_ATTR,
  PLANNER_PORTAL_WHITE_THEME_VALUE,
} from "@/lib/planning-hub/planner-floating-surface";

type PlanningHubActivityDetailSurfaceProps = {
  item?: WeekplannerItem;
  aggregateItems?: WeekplannerItem[];
  aggregateTimeLabel?: string;
  locale: string;
  timezone: string;
  geometry: ActivityClippedDetailGeometry;
  children: (referenceProps: Record<string, unknown>) => ReactNode;
  /**
   * @deprecated R5.4 — detail opens from card hover/focus; no separate info control.
   */
  touchDetailTrigger?: boolean;
};

function sportingKind(type: WeekplannerItem["type"]): SportingActivityKind | undefined {
  if (type === "TRAINING" || type === "MATCH" || type === "TOURNAMENT") return type;
  return undefined;
}

export default function PlanningHubActivityDetailSurface({
  item,
  aggregateItems,
  aggregateTimeLabel,
  locale,
  timezone,
  geometry,
  children,

}: PlanningHubActivityDetailSurfaceProps) {
  const measureRootRef = useRef<HTMLDivElement>(null);
  const isAggregateDetail =
    aggregateItems != null && aggregateItems.length > 0 && aggregateTimeLabel != null;
  const aggregateOffer = useActivityClippedDetailOffer(measureRootRef, geometry);
  const offerDisclosure = isAggregateDetail ? aggregateOffer : Boolean(item);
  const detailId = useId();
  const [open, setOpen] = useState(false);

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "top-start",
    strategy: "fixed",
    whileElementsMounted: open ? autoUpdate : undefined,
    middleware: [
      offset(8),
      flip({ padding: 12, fallbackPlacements: ["bottom-start", "top-end", "bottom-end"] }),
      shift({ padding: 12 }),
    ],
  });

  const hover = useHover(context, {
    enabled: offerDisclosure,
    delay: { open: 220, close: 80 },
    move: false,
  });
  const focus = useFocus(context, { enabled: offerDisclosure });
  const dismiss = useDismiss(context, { outsidePressEvent: "pointerdown" });
  const role = useRole(context, { role: "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);

  const referenceCallback=useCallback((node:HTMLElement|null)=>{refs.setReference(node)},[refs]);
  const floatingCallback=useCallback((node:HTMLDivElement|null)=>{refs.setFloating(node)},[refs]);
  const setMeasureRoot = useCallback((node: HTMLDivElement | null) => {
    measureRootRef.current = node;
  }, []);

  const model =
    isAggregateDetail
      ? buildAggregateClippedDetailModel(aggregateItems!, locale, timezone, aggregateTimeLabel!)
      : item
        ? buildActivityClippedDetailModel(item, locale, timezone)
        : null;

  const kind = item ? sportingKind(item.type) : undefined;
  const visible = offerDisclosure && open && model;

  return (
    <>
      <div
        ref={setMeasureRoot}
        className="relative h-full w-full"
        data-planning-hub-activity-detail-root="true"
      >
        <div className="h-full w-full">
          {children(
            offerDisclosure
              ? {
                  ...getReferenceProps(),
                  ref:referenceCallback,
                }
              : {},
          )}
        </div>
      </div>

      {visible && model ? (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
            <div
              ref={floatingCallback}
              style={floatingStyles}
              id={detailId}
              data-testid="planning-hub-activity-detail"
              className={PLANNER_ACTIVITY_DETAIL_POPOVER_CLASS}
              {...{ [PLANNER_PORTAL_WHITE_THEME_ATTR]: PLANNER_PORTAL_WHITE_THEME_VALUE }}
              {...getFloatingProps({
                "aria-label": `${model.title}, ${model.typeLabel}`,
              })}
            >
              {model.suppressActivityTypeHeader ? (
                <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <p className="text-sm font-semibold leading-snug text-[var(--foreground)]">{model.title}</p>
                  {model.operationalNote ? (
                    <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                      {model.operationalNote}
                    </span>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    {kind ? (
                      <ActivityTypePill
                        activityKind={kind}
                        label={
                          item?.type === "MATCH"
                            ? "SPIEL"
                            : item?.type === "TRAINING"
                              ? "TRAINING"
                              : "TURNIER"
                        }
                        className="!py-0"
                      />
                    ) : (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-2)]">
                        {model.typeLabel}
                      </span>
                    )}
                    {model.operationalNote ? (
                      <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                        {model.operationalNote}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm font-semibold leading-snug text-[var(--foreground)]">{model.title}</p>
                </>
              )}
              <dl className="mt-2 space-y-1">
                {model.lines.map((line) => (
                  <div key={line.term} className="grid grid-cols-[4.5rem_1fr] gap-x-2 text-[11px] leading-snug">
                    <dt className="font-medium text-[var(--muted)]">{line.term}</dt>
                    <dd className="text-[var(--foreground)]">{line.description}</dd>
                  </div>
                ))}
              </dl>
              {item ? (
                <PlannerOperationalStatusSection
                  item={item}
                  locale={locale}
                  timezone={timezone}
                  variant="detail-popover"
                  testId="planning-hub-activity-detail-planungsstatus"
                />
              ) : null}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </>
  );
}
