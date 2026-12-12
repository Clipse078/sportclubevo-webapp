import { buildCalendarCopy } from "./calendar-copy";

export function meetingCalendarAttachment(input: {
  tenantId: string; resourceKey: string; start: Date; end?: Date | null;
  timeZone: string; url: string; recipient: string; sequence: number; cancelled: boolean;
}) {
  const sender = process.env.EMAIL_FROM?.trim() ?? "";
  const organizer = sender.match(/<([^<>]+)>$/)?.[1] ?? sender;
  const address = /^[a-z0-9._+%'-]+@[a-z0-9.-]+$/i;
  if (!address.test(organizer) || !address.test(input.recipient)) return undefined;
  const method = input.cancelled ? "CANCEL" : "REQUEST";
  const copy = buildCalendarCopy({
    ...input, title: "SportClubEvo · Sitzung",
    scheduling: { method, sequence: input.sequence, organizer, recipient: input.recipient },
  });
  if (!copy) return undefined;
  return {
    filename: input.cancelled ? "SCE-Absage.ics" : "SCE-Sitzung.ics",
    content: Buffer.from(copy.calendar,"utf8"),
    contentType: "text/calendar; charset=UTF-8; method=" + method,
  };
}
