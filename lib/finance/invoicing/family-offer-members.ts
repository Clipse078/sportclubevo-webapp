import type { Prisma } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { activeMembershipOnDay, membershipDayForTenant } from "@/lib/people/membership-validation";
import type { Contact } from "./model";
import { ageOn } from "./pricing";
import { familyOfferForbidden } from "./family-offer-access";

/** Pricing needs current memberships and optionally this season's squads.
 * Do not hydrate the general debtor register, addresses or family links. */
export async function familyOfferMembers(
  tx: Pick<Prisma.TransactionClient, "tenant" | "person" | "clubFinanceParty" | "playerSquadMember">,
  ctx: FinanceAuthContext,
  keys: readonly string[],
  seasonKey: string,
): Promise<Contact[]> {
  if (!hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW) ||
      keys.length < 1 || keys.length > 10 || new Set(keys).size !== keys.length ||
      keys.some(key => !/^member:[\w-]{1,93}$/.test(key))) throw familyOfferForbidden();
  const { tenantId } = ctx;
  const club = await tx.tenant.findFirst({
    where: { id:tenantId, status:"ACTIVE" }, select: { timezone:true },
  });
  if (!club) throw familyOfferForbidden();
  // Membership start and exit are inclusive calendar days. Price age and
  // eligibility on the same club-local day, including around UTC midnight.
  const asOf = membershipDayForTenant(new Date(),club.timezone);
  const membership = { tenantId, ...activeMembershipOnDay(asOf) };
  const ids = keys.map(key => key.slice(7));
  const [people, archived] = await Promise.all([
    tx.person.findMany({
      where: { tenantId, id: { in: ids }, isActive: true, personMemberships: { some: membership } },
      select: { id: true, firstName: true, lastName: true, dateOfBirth: true,
        personMemberships: { where: membership, select: { id: true, membershipType: true, notes: true } } },
    }),
    tx.clubFinanceParty.findFirst({
      where: { tenantId, archived: true, source: { in: [...keys] } }, select: { id: true },
    }),
  ]);
  if (archived || people.length !== keys.length) throw familyOfferForbidden();
  const squads = hasFinancePermission(ctx, PERMISSIONS.TEAMS_VIEW)
    ? await tx.playerSquadMember.findMany({
        where: { personId: { in: ids }, status: "ACTIVE", teamSeason: { status: "ACTIVE",
          team: { tenantId, isActive: true }, season: { isActive: true, key: seasonKey } } },
        select: { personId: true, teamSeason: { select: { team: { select: { id: true, name: true, category: true } } } } },
      }) : [];
  return people.map(person => {
    const labels = new Set<string>();
    const teams = new Map<string, { id: string; name: string }>();
    for (const squad of squads) {
      if (squad.personId !== person.id) continue;
      const { id, name, category } = squad.teamSeason.team;
      teams.set(id, { id, name });
      if (category) labels.add(category.charAt(0).toUpperCase() + category.slice(1).toLowerCase().replaceAll("_", " "));
    }
    for (const row of person.personMemberships) {
      const match = row.id.startsWith("csv-membership-") && row.notes?.match(/^CSV-Kategorie: ([^\r\n]{1,80})$/u);
      if (match) labels.add(match[1]);
    }
    return {
      key: "member:" + person.id, name: [person.firstName, person.lastName].join(" "),
      age: ageOn(person.dateOfBirth, asOf), teams: [...teams.values()], groupLabels: [...labels],
      categories: [...new Set(person.personMemberships.map(row => row.membershipType))],
      email: "", street: "", houseNumber: "", postalCode: "", city: "", countryCode: "",
    };
  });
}
