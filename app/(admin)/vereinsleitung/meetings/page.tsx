import { SceSkeleton } from "@/components/sce/feedback/SceSkeleton";
import { Suspense } from "react";
import { CalendarDays } from "lucide-react";
import CreateMeetingTrigger from "@/components/admin/meetings/CreateMeetingTrigger";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getMeetingCards } from "@/lib/meetings/queries";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getCurrentTenantContextByIdCached } from "@/lib/server/request-cache";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import VereinsleitungMeetingsWorkspaceClient from "@/components/admin/vereinsleitung/VereinsleitungMeetingsWorkspaceClient";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { CD_MEETINGS_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import { getVereinsleitungMeetingCreateDefaults } from "@/lib/meetings/meeting-create-defaults";

type PageProps = { searchParams?: Promise<{ status?: string }> };

const meetingHeader = {
  title: "Sitzungen",
  description: CD_MEETINGS_WORKSPACE_COPY.pageSubtitle,
  breadcrumbs: [
    { label: "Vereinsleitung", href: "/vereinsleitung" },
    { label: "Sitzungen" },
  ],
};

export default async function VereinsleitungMeetingsPage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  // Let the authenticated shell paint while the scoped list resolves. Keep the
  // create action with its event listener so clicks cannot be lost on startup.
  return (
    <PageShell fullWidth>
      <Suspense
        fallback={
          <ListPagePattern {...meetingHeader}>
            <SceSkeleton recipe="list-row" rows={5} />
          </ListPagePattern>
        }
      >
        <MeetingList user={session.user} searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function MeetingList({
  user,
  searchParams,
}: PageProps & { user: NonNullable<Awaited<ReturnType<typeof getRequestAuthSession>>>["user"] }) {
  const tenantId = user.activeTenantId;
  const [actor, tenantContext, search] = await Promise.all([
    getActorContext(user, tenantId ?? undefined),
    tenantId ? getCurrentTenantContextByIdCached(tenantId) : null,
    searchParams,
  ]);
  const params = search ?? {};
  const locale = "de-CH";
  const timezone = tenantContext?.timezone ?? "Europe/Zurich";
  const canManage = actor.permissionKeys.includes(PERMISSIONS.MEETINGS_MANAGE);
  const [meetings, defaults] = await Promise.all([
    getMeetingCards(actor),
    canManage && tenantId ? getVereinsleitungMeetingCreateDefaults(tenantId) : null,
  ]);

  const visibilityHint =
    defaults?.vereinsleitungOrgUnitLabel != null
      ? `Standard: eingeschränkt auf «${defaults.vereinsleitungOrgUnitLabel}». Sie können die Sichtbarkeit in den erweiterten Einstellungen anpassen.`
      : "Standard: eingeschränkt. Bitte mindestens eine Org.-Einheit, Rolle oder Person für die Sichtbarkeit wählen.";

  const createDefaults = canManage
    ? {
        visibilityScope: defaults?.visibilityScope ?? ("RESTRICTED" as const),
        visibleOrgUnitRefs: defaults?.visibleOrgUnitRefs ?? [],
        visibilityHint,
      }
    : null;

  return (
    <ListPagePattern
      {...meetingHeader}
      headerActions={canManage ? <CreateMeetingTrigger /> : undefined}
      isEmpty={false}
      emptyIcon={<CalendarDays className="h-10 w-10" />}
      emptyHeading="Keine zugänglichen Sitzungen"
      emptyDescription="Noch keine Sitzungen erfasst oder keine für dich sichtbaren Einträge."
    >
      {params.status === "deleted" ? (
        <div
          className="mb-4 rounded-[20px] border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-medium text-emerald-800"
          data-testid="meetings-list-feedback-deleted"
        >
          Sitzung wurde gelöscht.
        </div>
      ) : null}
      {params.status === "saved" ? (
        <div className="mb-4 rounded-[20px] border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-medium text-emerald-800">
          Sitzung gespeichert.
        </div>
      ) : null}
      <VereinsleitungMeetingsWorkspaceClient
        meetings={meetings.map(({ slug, title, meetingDate, location, attendeeCount,
          plannedDurationMin, status, reviewStage, visibilityScope }) => ({
          slug, title, meetingDate, location, attendeeCount, plannedDurationMin,
          status, reviewStage, visibilityScope,
        }))}
        canManage={canManage}
        locale={locale}
        timezone={timezone}
        createDefaults={createDefaults}
      />
    </ListPagePattern>
  );
}
