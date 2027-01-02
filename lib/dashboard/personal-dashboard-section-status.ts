/**
 * Loads personal-dashboard sections and maps results to explicit outcomes.
 *
 * Read-model path: programme, work, and secondary sections share one cached
 * `getPersonalCommandCenterData` call per request — not independent network fetches.
 * Legacy path: programme and work sections load independently (parallel Suspense).
 */
import type { ProgrammeFeedGroup } from "@/lib/personal-agenda/programme-feed-groups";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import type {
  DashboardPersonalTaskPreviewItem,
  PersonalAttentionSnapshot,
} from "@/lib/dashboard/personal-attention";
import type { CommandCenterNewsItem } from "@/lib/dashboard/command-center-presentation";
import type { LiveDashboardPersonalTaskSnapshot } from "./live-personal-task-snapshot";
import type { PersonalDashboardSecondaryActivity } from "@/lib/dashboard/secondary-activity-facts";
import {
  type PersonalDashboardSectionContext,
  loadPersonalDashboardProgrammeSection,
  loadPersonalDashboardSecondarySection,
  loadPersonalDashboardWorkSection,
  loadPersonalDashboardTasksSection,
  personalDashboardUsesSharedReadModelCore,
} from "./personal-dashboard-section-loaders";
import {
  personalDashboardSectionFailed,
  type PersonalDashboardSectionOutcome,
  type PersonalDashboardSectionUnavailable,
} from "./personal-dashboard-section-outcome";

export type ProgrammeSectionPayload = {
  groups: ProgrammeFeedGroup[];
  programmeSupported: boolean;
  programmeItems: PersonalProgrammeItem[];
  monthParam: string;
  navigation: {
    previousMonthHref: string;
    nextMonthHref: string;
    todayHref: string;
  };
};

export type WorkSectionPayload = {
  attention: PersonalAttentionSnapshot;
  tasks: {
    authorized: boolean;
    preview: DashboardPersonalTaskPreviewItem[];
  };
};

export type SecondarySectionPayload = {
  newsItems: CommandCenterNewsItem[];
  activitySources: PersonalDashboardSecondaryActivity[];
};

function programmeIsEmpty(groups: ProgrammeFeedGroup[]): boolean {
  return groups.length === 0 || groups.every((group) => group.items.length === 0);
}

export async function loadPersonalDashboardProgrammeSectionOutcome(
  ctx: PersonalDashboardSectionContext,
): Promise<PersonalDashboardSectionOutcome<ProgrammeSectionPayload>> {
  try {
    const data = await loadPersonalDashboardProgrammeSection(ctx);
    if (!data.programmeSupported) {
      return { kind: "unavailable", section: "programme", reason: "not_supported" };
    }
    return {
      kind: "success",
      section: "programme",
      data,
      isEmpty: programmeIsEmpty(data.groups),
    };
  } catch (error) {
    return personalDashboardSectionFailed(
      "programme",
      error,
      "Heute & als Nächstes konnte nicht geladen werden.",
    );
  }
}

export async function loadPersonalDashboardWorkSectionOutcome(
  ctx: PersonalDashboardSectionContext,
): Promise<PersonalDashboardSectionOutcome<WorkSectionPayload>> {
  try {
    const data = await loadPersonalDashboardWorkSection(ctx);
    const attentionDegraded = Boolean(data.attention.operationalSourcesDegraded);
    return {
      kind: "success",
      section: "tasks",
      data,
      isEmpty:
        data.attention.authorized &&
        data.attention.items.length === 0 &&
        (!data.tasks.authorized || data.tasks.preview.length === 0),
      degraded: attentionDegraded,
    };
  } catch (error) {
    return personalDashboardSectionFailed(
      "tasks",
      error,
      "Aufgaben und Aufmerksamkeit konnten nicht geladen werden.",
    );
  }
}

export async function loadPersonalDashboardAttentionSectionOutcome(
  ctx: PersonalDashboardSectionContext,
): Promise<
  | PersonalDashboardSectionOutcome<WorkSectionPayload>
  | PersonalDashboardSectionUnavailable
> {
  const [work, live] = await Promise.all([
    loadPersonalDashboardWorkSectionOutcome(ctx),
    loadPersonalDashboardTasksSectionOutcome(ctx),
  ]);
  if (work.kind === "failed") {
    return { ...work, section: "attention" };
  }
  if (work.kind === "unavailable") {
    return work;
  }
  if (!work.data.attention.authorized) {
    return { kind: "unavailable", section: "attention", reason: "not_authorized" };
  }
  const attention = work.data.attention;
  // Old projections may still contain individual tasks. Never surface stale titles.
  const items = attention.items.filter(row=>row.sourceType!=="TASK");
  const overdue = live.kind==="success" ? live.data.urgency?.overdueCount ?? 0 : 0;
  if(overdue) items.unshift({
    id:"live-overdue-tasks",sourceType:"TASK",title:overdue===1?"1 überfällige Aufgabe":overdue+" überfällige Aufgaben",
    contextLabel:null,summary:null,dueAt:null,urgency:"overdue",deepLink:"/dashboard/aufgaben?bereich=meine&filter=tasks",
    actionLabel:null,presentationStatus:null,urgent:true,
  });
  // An unavailable task source is an intentional authorization decision.
  // A failed source is unknown, not evidence that nothing needs attention.
  const degraded = Boolean(attention.operationalSourcesDegraded) || live.kind === "failed";
  return {
    ...work,
    data:{...work.data, attention:{...attention,items,totalCount:Math.max(items.length,attention.totalCount-attention.items.length+items.length)}},
    section: "attention",
    isEmpty: !degraded && items.length === 0,
    degraded,
  };
}

export async function loadPersonalDashboardTasksSectionOutcome(
  ctx: PersonalDashboardSectionContext,
): Promise<PersonalDashboardSectionOutcome<LiveDashboardPersonalTaskSnapshot>> {
  try {
    const data = await loadPersonalDashboardTasksSection(ctx);
    if (!data.authorized) {
      return { kind: "unavailable", section: "tasks", reason: "not_authorized" };
    }
    if (data.count === null) throw new Error("Missing task count");
    return { kind: "success", section: "tasks", data, isEmpty: data.count === 0 };
  } catch {
    // Never render database/authorization error messages containing query details.
    return personalDashboardSectionFailed(
      "tasks", undefined, "Aufgaben konnten nicht aktualisiert werden.",
    );
  }
}

export async function loadPersonalDashboardSecondarySectionOutcome(
  ctx: PersonalDashboardSectionContext,
): Promise<PersonalDashboardSectionOutcome<SecondarySectionPayload>> {
  try {
    const data = await loadPersonalDashboardSecondarySection(ctx);
    const isEmpty = data.newsItems.length === 0 && data.activitySources.length === 0;
    return {
      kind: "success",
      section: "secondary",
      data,
      isEmpty,
    };
  } catch (error) {
    return personalDashboardSectionFailed(
      "secondary",
      error,
      "Zusatzinhalte konnten nicht geladen werden.",
    );
  }
}

/** @internal test export */
export function personalDashboardSectionLoadingSemantics() {
  return {
    sharedReadModelCore: personalDashboardUsesSharedReadModelCore(),
  };
}