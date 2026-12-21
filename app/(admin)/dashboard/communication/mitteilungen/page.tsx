import Link from "next/link";
import { Suspense } from "react";
import { Mail } from "lucide-react";
import { notFound } from "next/navigation";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { MitteilungenListToolbar } from "@/components/admin/communication/mitteilungen/MitteilungenListToolbar";
import { EmptyState, PageShell } from "@/components/ui/page";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS } from "@/lib/communication/club/route-access";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { listClubCommunications } from "@/lib/communication/club/club-communication-service";
import { bootstrapMitteilungComposer } from "@/lib/communication/club/mitteilung-composer-bootstrap";
import MitteilungCreateTrigger from "@/components/admin/communication/mitteilungen/MitteilungCreateTrigger";
import {
  formatMitteilungCreator,
  formatMitteilungListTimestamp,
  mitteilungKindLabel,
  mitteilungListTimeColumnLabel,
  resolveMitteilungDisplayStatus,
} from "@/lib/communication/club/mitteilungen-display";

export const dynamic = "force-dynamic";

type PageProps = { searchParams?: Promise<{ q?: string; status?: string; kind?: string }> };

export default async function ClubMitteilungenPage({ searchParams }: PageProps) {
  const session = await requireAnyPermission(CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) notFound();

  const authz = await resolveClubCommunicationAuthorization({
    tenantId: tenant.id,
    tenantKey: tenant.key,
    userId: session.user.id,
  });

  const params = (await searchParams) ?? {};
  const items = await listClubCommunications({
    tenantId: tenant.id,
    viewerUserId: session.user.id,
    viewerCanSend: authz.canSend,
    search: params.q,
    status: params.status,
    kind: params.kind,
  });

  const composerBootstrap = authz.canSend
    ? await bootstrapMitteilungComposer({
        tenantId: tenant.id,
        tenantKey: tenant.key,
        userId: session.user.id,
        tenantTimezone: tenant.timezone,
      })
    : null;

  const primaryAction = composerBootstrap ? (
    <MitteilungCreateTrigger {...composerBootstrap} />
  ) : undefined;

  const timeColumnLabel =
    items.some(
      (item) => item.scheduleStatus === "SCHEDULED" || item.scheduleStatus === "PROCESSING",
    )
      ? "Zeitpunkt"
      : items.some((item) => item.status === "PUBLISHED")
        ? "Gesendet"
        : "Erstellt";

  return (
    <PageShell>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Mitteilungen" },
        ]}
        header={{
          eyebrow: "Kommunikation",
          title: "Mitteilungen",
          description:
            "Operative Vereinsinformationen an definierte Zielgruppen — von der Vorbereitung bis zur Zustellung.",
          primaryAction: items.length > 0 ? primaryAction : undefined,
        }}
      >
      <CommunicationContentSurface padded={items.length === 0}>
        {items.length === 0 ? (
          <EmptyState
            icon={<Mail className="h-8 w-8" aria-hidden />}
            heading="Noch keine Mitteilungen"
            description="Mitteilungen informieren Ihren Verein gezielt — z. B. zu Training, Terminen oder organisatorischen Themen."
            action={primaryAction}
          />
        ) : (
          <>
            <Suspense fallback={null}>
              <MitteilungenListToolbar
                canSend={authz.canSend}
                composerBootstrap={composerBootstrap}
              />
            </Suspense>
            <div className="hidden overflow-x-auto xl:block">
              <table aria-label="Mitteilungen" className="w-full [overflow-wrap:anywhere] min-w-full divide-y divide-[var(--border)] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-[var(--text-2)]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Titel</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="hidden px-4 py-3 lg:table-cell">Zielgruppe</th>
                    <th scope="col" className="hidden px-4 py-3 xl:table-cell">Erstellt von</th>
                    <th scope="col" className="hidden px-4 py-3 lg:table-cell">{timeColumnLabel}</th>
                    <th scope="col" className="hidden px-4 py-3 xl:table-cell">Zustellung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {items.map((item) => {
                    const displayStatus = resolveMitteilungDisplayStatus({
                      status: item.status,
                      scheduleStatus: item.scheduleStatus,
                    });
                    const kindLabel = mitteilungKindLabel(item.kind);
                    return (
                      <tr key={item.id} className="hover:bg-[var(--surface-2)]/40">
                        <td className="px-4 py-3">
                          <Link
                            href={`/dashboard/communication/mitteilungen/${item.id}`}
                            className="inline-flex min-h-11 items-center rounded-md font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2"
                          >
                            {item.subject?.trim() || item.bodyText.slice(0, 80)}
                          </Link>
                          {kindLabel ? (
                            <p className="mt-0.5 text-xs text-[var(--text-2)]">{kindLabel}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <AdminStatusPill
                            label={displayStatus.label}
                            tone={displayStatus.tone}
                          />
                          {displayStatus.srHint ? (
                            <span className="sr-only">{displayStatus.srHint}</span>
                          ) : null}
                        </td>
                        <td className="hidden px-4 py-3 text-[var(--text-2)] lg:table-cell">
                          {item.audienceSummary}
                        </td>
                        <td className="hidden px-4 py-3 text-[var(--text-2)] xl:table-cell">
                          {formatMitteilungCreator(item.senderPerson)}
                        </td>
                        <td className="hidden px-4 py-3 text-[var(--text-2)] lg:table-cell">
                          <span className="sr-only">
                            {mitteilungListTimeColumnLabel({
                              status: item.status,
                              scheduleStatus: item.scheduleStatus,
                            })}
                          </span>
                          {formatMitteilungListTimestamp(item)}
                        </td>
                        <td className="hidden px-4 py-3 text-[var(--text-2)] xl:table-cell">
                          {item.deliverySnapshotCount != null
                            ? `${item.deliverySnapshotCount} Zustellungen`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-[var(--border)] [overflow-wrap:anywhere] xl:hidden">
              {items.map((item) => {
                const displayStatus = resolveMitteilungDisplayStatus({
                  status: item.status,
                  scheduleStatus: item.scheduleStatus,
                });
                return (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3 [&>div:first-child]:min-w-0 [&>div:first-child]:flex-[1_1_15rem]">
                      <div>
                        <Link
                          href={`/dashboard/communication/mitteilungen/${item.id}`}
                          className="inline-flex min-h-11 items-center rounded-md font-semibold text-[var(--sce-primary)] focus-visible:outline-2"
                        >
                          {item.subject?.trim() || item.bodyText.slice(0, 80)}
                        </Link>
                        <p className="mt-1 text-xs text-[var(--text-2)]">{item.audienceSummary}</p>
                        <p className="mt-1 text-xs text-[var(--text-2)]">
                          {formatMitteilungCreator(item.senderPerson)} ·{" "}
                          {formatMitteilungListTimestamp(item)}
                        </p>
                      </div>
                      <div className="flex max-w-full flex-wrap items-center gap-2">
                        <AdminStatusPill label={displayStatus.label} tone={displayStatus.tone} />
                        {displayStatus.srHint && <span className="sr-only">{displayStatus.srHint}</span>}
                        {item.deliverySnapshotCount != null && (
                          <span className="text-xs tabular-nums text-[var(--text-2)]">
                            {item.deliverySnapshotCount} {item.deliverySnapshotCount === 1 ? "Zustellung" : "Zustellungen"}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CommunicationContentSurface>
      </SceWorkspaceChrome>
    </PageShell>
  );
}
