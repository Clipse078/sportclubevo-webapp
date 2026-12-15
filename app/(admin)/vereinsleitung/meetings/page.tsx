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

async function loadMeetingsPage({ searchParams }: PageProps) {
  const started = performance.now();
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const tenantId = session.user.activeTenantId;
  const authenticated = performance.now();
  let tenantMs = 0;
  const [actor, tenantContext, search] = await Promise.all([
    getActorContext(session.user, tenantId ?? undefined),
    tenantId ? getCurrentTenantContextByIdCached(tenantId).then((tenant) => {
      tenantMs = Math.round(performance.now() - authenticated);
      return tenant;
    }) : null,
    searchParams,
  ]);
  const params = search ?? {};
  const locale = "de-CH";
  const timezone = tenantContext?.timezone ?? "Europe/Zurich";
  const canManage = actor.permissionKeys.includes(PERMISSIONS.MEETINGS_MANAGE);
  const authorized = performance.now();
  const [meetings, defaults] = await Promise.all([
    getMeetingCards(actor),
    canManage && tenantId ? getVereinsleitungMeetingCreateDefaults(tenantId) : null,
  ]);

  if (process.env.VERCEL_ENV === "preview" && performance.now() - started > 300) {
    console.info("[SCE-MEETING-START]", {
      sessionMs: Math.round(authenticated - started),
      tenantMs,
      scopeMs: Math.round(authorized - authenticated),
      listMs: Math.round(performance.now() - authorized),
    });
  }
  return { meetings, defaults, params, locale, timezone, canManage };
}

export default async function VereinsleitungMeetingsPage(props: PageProps) {
  const { meetings, defaults, params, locale, timezone, canManage } = await loadMeetingsPage(props);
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
    <PageShell fullWidth>
      <ListPagePattern
        title="Sitzungen"
        description={CD_MEETINGS_WORKSPACE_COPY.pageSubtitle}
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Sitzungen" },
        ]}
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
    </PageShell>
  );
}