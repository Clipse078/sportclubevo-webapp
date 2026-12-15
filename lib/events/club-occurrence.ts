import { prisma } from "@/lib/db/prisma";

// The original date key identifies a generated occurrence even after a move.
export function activeOccurrence(tenantId: string, eventId: string, occurrenceDateKey: string, allDay=false) {
  return {
    tenantId,
    status: "ACTIVE" as const,
    allDay,
    occurrenceExceptions: { none: { OR: [{ occurrenceDateKey }, { eventId }] } },
  };
}

export async function canMoveOccurrence(tenantId: string, event: {
  id: string;
  allDay?: boolean;
  clubEventSeriesId: string | null;
  clubEventOccurrenceDateKey: string | null;
}) {
  const { clubEventSeriesId: id, clubEventOccurrenceDateKey: key } = event;
  if (!id) return !key;
  if (!key) return false;
  return !!await prisma.clubEventSeries.findFirst({
    where: { id, ...activeOccurrence(tenantId, event.id, key, event.allDay) },
    select: { id: true },
  });
}
