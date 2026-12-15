import { capacityPreview } from "@/lib/db/preview-capacity";
import { sharedClubRead } from "@/lib/db/shared-club-read";
import { prisma, moduleReadClient } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

const pageSize = 30;
export async function memberPage(where: Prisma.PersonMembershipWhereInput, pageInput?: string) {
  const db = capacityPreview() ? moduleReadClient() : prisma;
  const count = await db.personMembership.count({where});
  const pages = Math.max(1,Math.ceil(count/pageSize));
  const page = Math.min(pages,Math.max(1,Math.trunc(Number(pageInput)) || 1));
  const entries = await db.personMembership.findMany({
    where, take: pageSize, skip: (page-1)*pageSize,
    orderBy: [{person:{lastName:"asc"}},{person:{firstName:"asc"}},{startsAt:"desc"},{id:"asc"}],
    select: { id:true, membershipType:true, status:true, memberNumber:true,
      person: { select: {id:true, firstName:true, lastName:true, imageUrl:true} } },
  });
  return { count, pages, page, entries };
}

export const defaultMemberPage = sharedClubRead(tenantId => memberPage({tenantId, person: {tenantId}}));
