import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { queryProgramme } from "@/lib/programme-engine/query-programme";
import { buildPersonProgrammeScope } from "@/lib/programme-engine/person-programme-scope";
import { programmeItemsToPersonalProgrammeItems } from "@/lib/programme-engine/programme-item-personal-adapter";
import { loadTenantProgrammeIdentity, type TenantProgrammeIdentity } from "./tenant-programme-branding";
import type { PersonalProgrammeItem } from "./personal-programme-types";

export type LoadPersonScopeSportingProgrammeArgs = {
  tenantId: string;
  userId: string;
  personalContext: PersonalContext;
  timeZone: string;
  rangeStart: Date;
  rangeEnd: Date;
  permissionKeys: string[];
  now?: Date;
  /** Shared only within the owning programme/calendar load. */
  tenantIdentity?: Promise<TenantProgrammeIdentity>;
};

/**
 * Canonical PERSON-scope sporting programme rows from the Programme Engine.
 * Shared by Dashboard, Mein Programm, Mein Kalender, and personal agenda loaders (01J-R1).
 * Does not include meetings — callers merge `loadMeetingProgrammeItems` when needed.
 */
export async function loadPersonScopeSportingProgrammeItems(
  args: LoadPersonScopeSportingProgrammeArgs,
): Promise<PersonalProgrammeItem[]> {
  const identity = await (args.tenantIdentity ?? loadTenantProgrammeIdentity(args.tenantId));
  if (identity.tenantId !== args.tenantId) {
    throw new Error("Mismatched programme tenant identity");
  }

  const result = await queryProgramme({
    tenantId: args.tenantId,
    userId: args.userId,
    timeZone: args.timeZone,
    now: args.now,
    from: args.rangeStart,
    to: args.rangeEnd,
    permissionKeys: args.permissionKeys,
    tenantClubName: identity.name,
    tenantLogoUrl: identity.logoUrl,
    scope: buildPersonProgrammeScope(args.personalContext),
  });

  return programmeItemsToPersonalProgrammeItems(result.items, args.personalContext);
}
