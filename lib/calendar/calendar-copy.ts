import { createHash } from "node:crypto";

export type CalendarEvent = {
  tenantId: string;
  resourceKey: string;
  title: string;
  start: Date;
  end?: Date | null;
  allDay?: boolean;
  timeZone: string;
  location?: string;
  meetingAt?: Date;
  url: string;
  scheduling?: { method: "REQUEST" | "CANCEL"; sequence: number; organizer: string; recipient: string };
};

function instant(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function localDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map((part) => parts.find((p) => p.type === part)!.value).join("");
}

function nextDay(day: string) {
  return instant(new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6) + 1))).slice(0, 8);
}

function escapeText(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, "\\$&");
}

// RFC 5545 counts UTF-8 octets, including the continuation space.
function fold(line: string) {
  const lines: string[] = [];
  let part = "";
  for (const char of line) {
    if (Buffer.byteLength(part + char) > 75) {
      lines.push(part);
      part = " ";
    }
    part += char;
  }
  return [...lines, part].join("\r\n");
}

export function buildCalendarCopy(event: CalendarEvent, now = new Date()) {
  if (!Number.isFinite(+event.start) || (event.end && !(event.end > event.start))) return null;
  const date = (d: Date) => event.allDay ? localDay(d, event.timeZone) : instant(d);
  const start = date(event.start);
  const end = event.end ? date(event.end) : undefined;
  const until = event.allDay && (!end || end === start) ? nextDay(start) : end;
  const uid = createHash("sha256").update(JSON.stringify([event.tenantId, event.resourceKey])).digest("hex");
  const dateType = event.allDay ? ";VALUE=DATE" : "";
  const meeting = event.meetingAt && Number.isFinite(+event.meetingAt)
    ? "Treffpunkt: " + new Intl.DateTimeFormat("de-CH", {
        timeZone: event.timeZone, dateStyle: "short", timeStyle: "short",
      }).format(event.meetingAt) + " (" + event.timeZone + ")"
    : "";
  const description = [meeting, "SportClubEvo", event.url].filter(Boolean).join("\n");
  const schedule = event.scheduling;
  const calendar = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SportClubEvo//Calendar//EN",
    schedule && "METHOD:" + schedule.method,
    "BEGIN:VEVENT", "UID:" + uid + "@sportclubevo.com", "DTSTAMP:" + instant(now),
    schedule && "SEQUENCE:" + schedule.sequence,
    schedule && "ORGANIZER:mailto:" + schedule.organizer,
    schedule && "ATTENDEE;RSVP=FALSE:mailto:" + schedule.recipient,
    schedule && "STATUS:" + (schedule.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"),
    "DTSTART" + dateType + ":" + start,
    until && "DTEND" + dateType + ":" + until,
    "SUMMARY:" + escapeText(event.title),
    event.location && "LOCATION:" + escapeText(event.location),
    "DESCRIPTION:" + escapeText(description), "URL:" + event.url,
    "CLASS:PRIVATE", "END:VEVENT", "END:VCALENDAR",
  ].filter((line): line is string => Boolean(line)).map(fold).join("\r\n") + "\r\n";

  const google = new URL("https://calendar.google.com/calendar/r/eventedit");
  google.search = new URLSearchParams({
    action: "TEMPLATE", text: event.title, dates: start + "/" + (until ?? start),
    details: description, location: event.location ?? "",
    ...(!event.allDay && { stz: event.timeZone, etz: event.timeZone }),
  }).toString();
  return { calendar, google: google.href, missingEnd: !until };
}
