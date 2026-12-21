/**
 * app/(admin)/dashboard/infoboard/[id]/page.tsx
 *
 * Individual Infoboard configuration page — INFOBOARD-DESIGNER-01
 *
 * Route: /dashboard/infoboard/[id]
 *
 * Architecture:
 *   - Server component. Auth + tenant from session.
 *   - Loads the specific Infoboard by id (tenant-scoped).
 *   - Renders InboardDetailClient for premium tab-based UX.
 */

import { resolveKioskTenant } from "@/lib/infoboard/kiosk-tenant";
import { buildScreen1LivePayload } from "@/lib/publishing/infoboard/screen1-live-service";
import { createCanonicalInfoboardSourceLoader, type CanonicalInfoboardPolicyDatabase } from "@/lib/publishing/infoboard/canonical-source-loader";
import { prisma } from "@/lib/db/prisma";
import { notFound } from "next/navigation";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { getInfoboard } from "@/lib/infoboard/queries";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import type { AnlageplanResourceOption } from "@/lib/infoboard/anlageplan-types";
import { InboardDetailClient } from "@/components/infoboard/v2/InboardDetailClient";
import { PageShell } from "@/components/ui/page";
import { DetailPagePattern } from "@/components/ui/patterns";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function InboardDetailPage({ params }: PageProps) {
  await requireAnyPermission([PERMISSIONS.INFOBOARD_MANAGE]);

  const tenantContext = await getActiveTenant();
  if (!tenantContext) notFound();

  const { id } = await params;

  // Load board + facility options in parallel
  const [board, facilities, kiosk] = await Promise.all([
    getInfoboard(id, tenantContext.id),
    getFacilitiesForTenant(tenantContext.id),
    resolveKioskTenant().catch(() => null),
  ]);

  if (!board) notFound();

  let scheduleCount: number | null = null;
  if (board.status === "DRAFT" && board.templateType === "TAGESUEBERSICHT" && tenantContext.timezone) {
    const loader = createCanonicalInfoboardSourceLoader({
    event: {
      findMany: (args) =>
        prisma.event.findMany(
          args as Parameters<typeof prisma.event.findMany>[0],
        ) as unknown as ReturnType<CanonicalInfoboardPolicyDatabase["event"]["findMany"]>,
    },
    trainingSession: {
      findMany: (args) =>
        prisma.trainingSession.findMany(
          args as Parameters<typeof prisma.trainingSession.findMany>[0],
        ) as unknown as ReturnType<CanonicalInfoboardPolicyDatabase["trainingSession"]["findMany"]>,
    },
    });
    const payload = await buildScreen1LivePayload({
      tenant: { ...tenantContext, timezone: tenantContext.timezone },
      now: new Date(),
      loader,
    }).catch(() => null);
    if (payload) {
      const { current, next, later } = payload.feed;
      scheduleCount = current.length + next.length + later.length;
    }
  }

  // Flatten to serialisable AnlageplanResourceOption[] (FULL_PITCH/HALF_PITCH only)
  const facilityOptions: AnlageplanResourceOption[] = facilities.flatMap((f) =>
    f.resources
      .filter(
        (r): r is typeof r & { type: "FULL_PITCH" | "HALF_PITCH" } =>
          r.type === "FULL_PITCH" || r.type === "HALF_PITCH",
      )
      .map((r) => ({
        code: r.code,
        name: r.name,
        type: r.type,
        facilityName: f.name,
      })),
  );

  return (
    <PageShell fullWidth>
      <DetailPagePattern
        eyebrow="Infoboard"
        title={board.name}
        description={board.headerSubtitleEnabled ? board.headerSubtitleText ?? undefined : undefined}
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Infoboards", href: "/dashboard/infoboard" },
          { label: board.name },
        ]}
      >
        <InboardDetailClient
          scheduleCount={scheduleCount}
          kioskMatches={kiosk?.id === tenantContext.id}
          board={board}
          tenantName={tenantContext.name}
          facilityOptions={facilityOptions}
        />
      </DetailPagePattern>
    </PageShell>
  );
}
