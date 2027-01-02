import { getTranslations } from "next-intl/server";
import { PersonalDayAgenda } from "@/components/ui/dashboard/PersonalDayAgenda";
import { personalProgrammeDayKey } from "@/lib/personal-agenda/programme-day-key";
import { DEFAULT_PERSONAL_PROGRAMME_FORWARD_DAYS } from "@/lib/personal-agenda/programme-range";
import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import { formatTime } from "@/lib/tenant-runtime/formatters";
import { loadPersonalDashboardProgrammeSectionOutcome } from "@/lib/dashboard/personal-dashboard-section-status";
import { PersonalDashboardSectionRetry } from "../PersonalDashboardSectionRetry";
import {
  toPersonalDashboardSectionContext,
  type ClubDashboardSectionsBaseProps,
} from "./ClubDashboardSectionContext";

export async function loadClubDashboardProgrammeSectionAsyncNode(
  props: ClubDashboardSectionsBaseProps,
) {
  const [tProgramme, tSection, outcome] = await Promise.all([
    getTranslations("PersonalDashboard.programme"),
    getTranslations("PersonalDashboard.sectionStatus"),
    loadPersonalDashboardProgrammeSectionOutcome(toPersonalDashboardSectionContext(props)),
  ]);

  if (outcome.kind === "unavailable") {
    return (
      <SceWorkspaceSectionShell
        title={tProgramme("myDay")}
        testId="personal-dashboard-programme-section"
      >
        <p className="text-sm text-[var(--muted)]" data-testid="personal-programme-unavailable">
          {tSection("programmeUnavailable")}
        </p>
      </SceWorkspaceSectionShell>
    );
  }

  if (outcome.kind === "failed") {
    return (
      <SceWorkspaceSectionShell
        title={tProgramme("myDay")}
        testId="personal-dashboard-programme-section"
        bodyClassName="p-5"
      >
        <PersonalDashboardSectionRetry
          title={tSection("loadFailedTitle")}
          description={outcome.message}
          testId="personal-dashboard-programme-error"
        />
      </SceWorkspaceSectionShell>
    );
  }

  const programme = outcome.data;
  const timeLabelById: Record<string, string> = {};
  for (const item of programme.programmeItems) {
    timeLabelById[item.id] = item.allDay ? "" : formatTime(item.startsAt, props.fmtCfg);
  }

  const today = personalProgrammeDayKey(new Date(), props.fmtCfg.timezone ?? "Europe/Zurich");
  const locale = props.fmtCfg.locale ?? "de-CH";
  const short = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
  // Advance calendar dates independently of daylight-saving transitions.
  const days = Array.from({ length: DEFAULT_PERSONAL_PROGRAMME_FORWARD_DAYS }, (_, offset) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() + offset);
    return {
      key: date.toISOString().slice(0, 10),
      weekday: short.format(date).replace(/\.$/, ""),
      label: full.format(date),
    };
  });

  return (
    <PersonalDayAgenda
      key={today}
      days={days}
      groups={programme.groups}
      fmtCfg={props.fmtCfg}
      timeLabelById={timeLabelById}
      calendarMonth={programme.monthParam}
    />
  );
}

export default async function ClubDashboardProgrammeSectionAsync(props: ClubDashboardSectionsBaseProps) {
  return loadClubDashboardProgrammeSectionAsyncNode(props);
}
