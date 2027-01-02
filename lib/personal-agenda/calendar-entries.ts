import type { PersonalContext } from "@/lib/dashboard/personal-context";
import { loadMeetingProgrammeItems } from "./adapters/meeting-programme-adapter";
import { personalProgrammeItemsToCalendarItems } from "./programme-to-calendar";
import type { PersonalCalendarItem } from "./types";
import type { PersonalEventProjectionActor } from "./event-projection-access";
import { sortPersonalProgrammeItems } from "./programme-sort";
import type { PersonalProgrammeItem } from "./personal-programme-types";
import { loadPersonScopeSportingProgrammeItems } from "./load-person-scope-sporting-programme";
import {
  enrichPersonalProgrammeItemsTenantBranding,
  loadTenantProgrammeIdentity,
  toTenantProgrammeBranding,
} from "./tenant-programme-branding";

export type LoadPersonalCalendarEntryProjectionsArgs = {
  tenantId: string;
  userId: string | null | undefined;
  personalContext: PersonalContext;
  actor: PersonalEventProjectionActor;
  timeZone: string;
  rangeStart: Date;
  rangeEnd: Date;
};

function dedupeProgrammeItems(items: PersonalProgrammeItem[]): PersonalProgrammeItem[] {
  const byKey = new Map<string, PersonalProgrammeItem>();
  for (const item of items) {
    if (!byKey.has(item.id)) {
      byKey.set(item.id, item);
    }
  }
  return [...byKey.values()];
}

export async function loadPersonalCalendarEntryProjections(
  args: LoadPersonalCalendarEntryProjectionsArgs,
): Promise<PersonalCalendarItem[]> {
  if (!args.personalContext.hasActiveTenantMembership ||
      args.personalContext.tenantId !== args.tenantId ||
      args.personalContext.userId !== args.userId ||
      args.actor.tenantId !== args.tenantId ||
      args.actor.userId !== args.userId) {
    return [];
  }
  const hasMeetingScope = Boolean(args.userId);
  const hasProgrammeScope =
    args.personalContext.hasActiveTenantMembership &&
    (args.personalContext.hasLinkedPerson ||
      args.personalContext.teams.length > 0 ||
      args.personalContext.orgUnits.length > 0);

  if (!hasProgrammeScope && !hasMeetingScope) {
    return [];
  }

  const identity = loadTenantProgrammeIdentity(args.tenantId);
  const branding = identity.then(toTenantProgrammeBranding);

  const adapterCtx = {
    personal: args.personalContext,
    permissionKeys: args.actor.permissionKeys,
    timeZone: args.timeZone,
    rangeStart: args.rangeStart,
    rangeEnd: args.rangeEnd,
    tenantBranding: branding,
  };

  const canQueryProgramme = hasProgrammeScope && Boolean(args.userId);

  const [sportingProgramme, meetings, tenantBranding] = await Promise.all([
    canQueryProgramme
      ? loadPersonScopeSportingProgrammeItems({
          tenantId: args.tenantId,
          userId: args.userId!,
          personalContext: args.personalContext,
          timeZone: args.timeZone,
          rangeStart: args.rangeStart,
          rangeEnd: args.rangeEnd,
          permissionKeys: args.actor.permissionKeys,
          tenantIdentity: identity,
        })
      : Promise.resolve([]),
    hasMeetingScope ? loadMeetingProgrammeItems(adapterCtx) : Promise.resolve([]),
    branding,
  ]);

  const programmeItems = enrichPersonalProgrammeItemsTenantBranding(
    sortPersonalProgrammeItems(dedupeProgrammeItems([...sportingProgramme, ...meetings])),
    tenantBranding,
  );
  return personalProgrammeItemsToCalendarItems(programmeItems);
}
