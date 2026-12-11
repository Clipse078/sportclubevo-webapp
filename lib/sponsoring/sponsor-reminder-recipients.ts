import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { resolveSponsorAudienceAuthorization } from "./sponsor-authorization";

export async function findSponsorReminderRecipients(
  db: Prisma.TransactionClient,
  scope: { tenantId: string; tenantKey: string },
  filter: { personIds: string[] } | { query: string },
  allowedUserIds = new Map<string, boolean>(),
) {
  const people = await db.person.findMany({
    where: {
      tenantId: scope.tenantId,
      isActive: true,
      user: {
        isActive: true,
        email: { not: "" },
        tenantMemberships: { some: { tenantId: scope.tenantId, isActive: true } },
      },
      ...("personIds" in filter
        ? { id: { in: filter.personIds } }
        : {
            AND: filter.query.split(/\s+/).map((term) => ({
              OR: [
                { firstName: { contains: term, mode: "insensitive" as const } },
                { lastName: { contains: term, mode: "insensitive" as const } },
                { displayName: { contains: term, mode: "insensitive" as const } },
              ],
            })),
          }),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    ...("query" in filter ? { take: 60 } : {}),
    select: { id: true, firstName: true, lastName: true, displayName: true, userId: true },
  });

  const eligible = [];
  for (const person of people) {
    if (!person.userId) continue;
    let canView = allowedUserIds.get(person.userId);
    if (canView === undefined) {
      canView = (await resolveSponsorAudienceAuthorization({ ...scope, userId: person.userId }))
        .canViewSponsorData;
      allowedUserIds.set(person.userId, canView);
    }
    if (canView) eligible.push({ ...person, userId: person.userId });
    if ("query" in filter && eligible.length >= 15) break;
  }
  return eligible;
}

export async function searchSponsorReminderRecipients(
  scope: { tenantId: string; tenantKey: string },
  query: string,
) {
  const recipients = await findSponsorReminderRecipients(prisma, scope, { query });
  return recipients.map(({ id, firstName, lastName, displayName }) => ({
    id, firstName, lastName, displayName,
  }));
}
