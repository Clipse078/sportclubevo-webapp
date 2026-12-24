import { capacityPreview } from "@/lib/db/preview-capacity";
import { sharedClubRead } from "@/lib/db/shared-club-read";
import { prisma, moduleReadClient } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";

const pageSize = 30;
export async function memberPage(where: Prisma.PersonMembershipWhereInput, pageInput?: string) {
  const db = capacityPreview() ? moduleReadClient() : prisma;
  const requested = Math.max(1, Math.trunc(Number(pageInput)) || 1);
  const read = (page: number) => db.personMembership.findMany({
    where, take: pageSize, skip: (page-1)*pageSize,
    orderBy: [{person:{lastName:"asc"}},{person:{firstName:"asc"}},{startsAt:"desc"},{id:"asc"}],
    select: { id:true, membershipType:true, status:true, memberNumber:true, startsAt:true, endsAt:true,
      person: { select: {id:true, firstName:true, lastName:true, displayName:true, imageUrl:true} } },
  });
  // A short first page already contains every match. Avoid counting the
  // same filtered set twice, without consuming another pool slot in parallel.
  const first = requested === 1 ? await read(1) : undefined;
  if (first && first.length < pageSize) {
    return { count: first.length, pages: 1, page: 1, entries: first };
  }
  const count = await db.personMembership.count({ where });
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, requested);
  const entries = first ?? await read(page);
  return { count, pages, page, entries };
}

export const defaultMemberPage = sharedClubRead(tenantId => memberPage({tenantId, person: {tenantId}}));
