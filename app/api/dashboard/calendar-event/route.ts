import { auth } from "@/auth";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { prisma } from "@/lib/db/prisma";
import { resolvePublicActionBaseUrl } from "@/lib/server/public-action-base-url";
import { loadPersonalProgramme } from "@/lib/personal-agenda/load-personal-programme";
import { loadSportingActivityDetail } from "@/lib/sporting-activity-detail/load-sporting-activity-detail";
import { buildSportingActivityDetailHrefFromResourceKey } from "@/lib/sporting-activity-detail/href";
import { buildCalendarCopy, type CalendarEvent } from "@/lib/calendar/calendar-copy";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const unavailable = (status = 404) => new Response(null, { status, headers });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return unavailable(415);
  const input = await request.json().catch(() => null);
  const key = input?.resourceKey;
  if (typeof key !== "string" || !/^(event|training-session|meeting):[\w-]{1,128}$/.test(key) ||
      !["google", "outlook", "apple", "other"].includes(input.provider)) return unavailable(400);

  const session = await auth();
  if (!session?.user?.id) return unavailable(401);
  const tenant = await getActiveTenant();
  if (!tenant?.id) return unavailable();
  const tenantId = tenant.id;
  const userId = session.user.id;
  const timeZone = tenant.timezone ?? "Europe/Zurich";
  const permissions = await getRequestEffectivePermissions(userId, tenantId);
  const actor = { tenantId, userId, permissionKeys: [...permissions.platform, ...permissions.tenant] };
  const [kind, id] = key.split(":") as [string, string];
  const source = kind === "event" ? await prisma.event.findFirst({
    where: { id, tenantId, status: "SCHEDULED", reviewStage: { in: ["APPROVED", "PUBLISHED"] } },
    select: { type: true, startAt: true },
  }) : null;
  if (kind === "event" && !source) return unavailable();
  const base = { resourceKey: key, tenantId, timeZone };
  const absolute = (path: string) => new URL(path, resolvePublicActionBaseUrl()).href;
  let event: CalendarEvent;

  if (kind === "meeting" || source?.type === "OTHER") {
    const start = source?.startAt ?? (await prisma.meeting.findFirst({
      where: { id, tenantId, status: "PLANNED" }, select: { meetingDate: true },
    }))?.meetingDate;
    if (!start) return unavailable();
    // This reader applies the current club audience and meeting visibility rules.
    const programme = await loadPersonalProgramme({
      ...actor, timeZone, from: new Date(+start - 1000), to: new Date(+start + 1000),
    });
    const row = programme.items.find((item) => item.id === key);
    if (!row || row.status !== "scheduled") return unavailable();
    const meeting = row.sourceType === "MEETING";
    const model = row.canonicalPresentation;
    const title = model?.kind === "CLUB_EVENT" ? model.eventTitle : row.title;
    const path = meeting && /^\/vereinsleitung\/meetings\/[\w-]+$/.test(row.deepLink)
      ? row.deepLink : "/dashboard/mein-programm";
    event = {
      ...base, start: row.startsAt, end: row.endsAt, allDay: row.allDay,
      title: meeting ? "SportClubEvo · Sitzung" : title,
      location: meeting ? undefined : row.venue, url: absolute(path),
    };
  } else {
    const result = await loadSportingActivityDetail({
      ...actor, ref: kind === "training-session" ? { kind, sessionId: id } : { kind: "event", eventId: id },
    });
    if (!result.ok || result.detail.resourceKey !== key) return unavailable();
    const detail = result.detail;
    const { schedule, identity, location, status } = detail.presentation;
    if (status !== "scheduled") return unavailable();
    const fixture = detail.match?.scePresentation?.fixture;
    const title = fixture ? fixture.home.displayName + " – " + fixture.away.displayName
      : [...new Set([identity.title, detail.teamLabel].filter(Boolean))].join(" · ");
    const href = buildSportingActivityDetailHrefFromResourceKey(key);
    if (!href) return unavailable();
    event = {
      ...base, title, start: new Date(schedule.startAt), end: schedule.endAt ? new Date(schedule.endAt) : null,
      allDay: schedule.allDay, location: [location.venueName, location.facilityResource].filter(Boolean).join(" · "),
      meetingAt: detail.meetingAt ? new Date(detail.meetingAt) : undefined, url: absolute(href),
    };
  }
  const copy = buildCalendarCopy(event);
  if (!copy) return unavailable();
  if (input.provider === "google") {
    return Response.json({ url: copy.google }, { headers });
  }
  return new Response(copy.calendar, { headers: {
    ...headers, "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'attachment; filename="SportClubEvo.ics"',
  } });
}
