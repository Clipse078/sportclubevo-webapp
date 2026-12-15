import { notFound } from "next/navigation";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getMeetingBySlug } from "@/lib/meetings/queries";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import MeetingForm from "@/components/admin/meetings/MeetingForm";
import { ClubDevelopmentFormWorkflowShell } from "@/components/sce/club-development/ClubDevelopmentFormWorkflowShell";
import type { VisibilityScopeValue } from "@/components/admin/shared/VisibilityScopeSelect";
import { PageShell } from "@/components/ui/page";
import { FormPagePattern } from "@/components/ui/patterns";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { formatMeetingDateTimeLocalValue, loadMeetingTenantTimezone } from "@/lib/meetings/meeting-datetime";

type PageProps = { params: Promise<{ slug: string }> };

export default async function EditMeetingPage({ params }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const { slug } = await params;
  const actor = await getActorContext(session.user, session.user?.activeTenantId ?? undefined);
  const meeting = await getMeetingBySlug(slug, actor);

  if (!meeting) notFound();

  const tenantId = await requireActiveTenantId();
  const tenantTimeZone = await loadMeetingTenantTimezone(tenantId);

  function parseStringArray(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.filter((v): v is string => typeof v === "string");
  }

  const defaultValues = {
    title: meeting.title,
    description: meeting.description ?? "",
    meetingDate: formatMeetingDateTimeLocalValue(meeting.meetingDate, tenantTimeZone),
    location: meeting.location ?? "",
    plannedDurationMin:
      meeting.plannedDurationMin != null ? String(meeting.plannedDurationMin) : "",
    status: meeting.status,
    visibilityScope: meeting.visibilityScope as VisibilityScopeValue,
    visibleOrgUnitRefs: parseStringArray(meeting.visibleOrgUnitRefs),
    visibleRoleRefs: parseStringArray(meeting.visibleRoleRefs),
    visibleUserRefs: parseStringArray(meeting.visibleUserRefs),
  };

  return (
    <PageShell fullWidth>
      <FormPagePattern
        eyebrow="Sitzungen"
        title="Sitzung bearbeiten"
        description={`Bearbeite: ${meeting.title}`}
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Sitzungen", href: "/vereinsleitung/meetings" },
          { label: meeting.title, href: `/vereinsleitung/meetings/${slug}` },
          { label: "Bearbeiten" },
        ]}
      >
        <ClubDevelopmentFormWorkflowShell>
          <MeetingForm mode="edit" layout="page" meetingId={meeting.id} defaultValues={defaultValues} />
        </ClubDevelopmentFormWorkflowShell>
      </FormPagePattern>
    </PageShell>
  );
}
