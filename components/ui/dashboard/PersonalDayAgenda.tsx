"use client";

import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import { buildMeinProgrammKalenderOpenHref } from "@/lib/personal-agenda/mein-programm-url";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PersonalProgrammeFeed, type PersonalProgrammeFeedProps } from "./PersonalProgrammeFeed";

type Day = { key: string; weekday: string; label: string };

export function PersonalDayAgenda({
  days, groups, timeLabelById, fmtCfg, calendarMonth,
}: Pick<PersonalProgrammeFeedProps, "groups" | "timeLabelById" | "fmtCfg"> & { days: Day[]; calendarMonth?: string }) {
  const t = useTranslations("PersonalDashboard.programme");
  const tCalendar = useTranslations("PersonalDashboard.calendar");
  const [index, select] = useState<number | null>(0);
  const focusNext = useRef(false);
  const current = index ?? 0;
  const start = Math.max(0, Math.min(current - 3, days.length - 7));
  const active = days[current];
  const visible = index === null ? groups : groups.filter(group => group.dayKey === active.key);
  const next = days.findIndex((day, i) => i > current && groups.some(group => group.dayKey === day.key && group.items.length));
  const arrow = "inline-flex size-11 items-center justify-center rounded-lg hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-30";

  const month = index === null ? calendarMonth : active.key.slice(0, 7);
  const calendarHref = buildMeinProgrammKalenderOpenHref(month, index === null ? undefined : active.key);

  return (
    <SceWorkspaceSectionShell
      title={t("myDay")}
      href={calendarHref}
      linkLabel={tCalendar("openCalendar")}
      linkTestId="personal-programme-open-calendar"
      testId="personal-dashboard-programme-section"
    >
      <div className="min-w-0" data-testid="personal-day-agenda" data-sce-section-readiness={groups.length ? "ready" : "empty"}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button type="button" className={arrow} disabled={!current} onClick={() => select(current - 1)} aria-label={t("previousDay")}>
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold" onClick={() => select(0)}>
              {t("groupToday")}
            </button>
            <button type="button" className={arrow} disabled={current === days.length - 1} onClick={() => select(current + 1)} aria-label={t("nextDay")}>
              <ChevronRight size={16} aria-hidden />
            </button>
          </div>
          <button type="button" className="sce-link-primary min-h-11 rounded-lg text-sm font-medium" aria-pressed={index === null} onClick={() => select(index === null ? 0 : null)}>
            {t("viewAll")}
          </button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1 border-b border-[var(--border)] pb-4">
          {days.slice(start, start + 7).map((day, i) => {
            const count = groups.find(group => group.dayKey === day.key)?.items.length ?? 0;
            return (
              <button
                key={day.key}
                ref={node => {
                  if (node && focusNext.current && index === start + i) {
                    focusNext.current = false;
                    node.focus();
                  }
                }}
                data-agenda-date={day.key}
                type="button"
                aria-label={day.label + " · " + count}
                aria-current={day === days[0] ? "date" : undefined}
                aria-pressed={index === start + i}
                onClick={() => select(start + i)}
                onKeyDown={event => {
                  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
                  const position = start + i;
                  let target: number;
                  switch (event.key) {
                    case "ArrowLeft": target = Math.max(0, position - 1); break;
                    case "ArrowRight": target = Math.min(days.length - 1, position + 1); break;
                    case "Home": target = 0; break;
                    case "End": target = days.length - 1; break;
                    default: return;
                  }
                  event.preventDefault();
                  if (index === target) {
                    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
                      '[aria-pressed="true"]',
                    )?.focus();
                    return;
                  }
                  focusNext.current = true;
                  select(target);
                }}
                className="flex min-w-0 flex-col focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] items-center gap-1 rounded-xl py-2 text-xs hover:bg-[var(--surface-2)] aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white aria-pressed:hover:bg-[var(--sce-primary)] focus-visible:outline-offset-2"
              >
                <span>{day.weekday}</span>
                <span className="text-base font-semibold tabular-nums">{Number(day.key.slice(-2))}</span>
                <span aria-hidden className={count ? "size-1 rounded-full bg-current" : "size-1"} />
              </button>
            );
          })}
        </div>
        <div aria-live="polite" className="pt-4">
          {index !== null && <p className="text-sm font-semibold text-[var(--foreground)]">{active.label}</p>}
          {index !== null && !visible.length ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-[var(--surface-2)] px-3 py-2">
              <p className="text-sm text-[var(--text-2)]" data-testid="personal-programme-empty">{t("emptyDay")}</p>
              {next >= 0 && (
                <button
                  type="button"
                  className="sce-link-primary inline-flex min-h-11 items-center gap-1 rounded-lg text-left text-sm font-semibold"
                  onClick={() => {
                    focusNext.current = true;
                    select(next);
                  }}
                >
                  {t("nextOccupiedDay", { date: days[next].label })}
                  <ChevronRight aria-hidden size={16} />
                </button>
              )}
            </div>
          ) : (
            <PersonalProgrammeFeed
              groups={visible}
              fmtCfg={fmtCfg}
              timeLabelById={timeLabelById}
              supported
              embedded
              hideDayHeading={index !== null}
            />
          )}
        </div>
      </div>
    </SceWorkspaceSectionShell>
  );
}
