import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { PreviewStudio } from "@/components/infoboard/preview/PreviewStudio";
import { buildBoardConfig } from "@/lib/infoboard/board-config";
import { getInfoboardBySlug } from "@/lib/infoboard/queries";
import { parseInfoboardPreviewDisplayTheme } from "@/lib/infoboard/preview-display-theme";
import { parseInfoboardPreviewMoment } from "@/lib/infoboard/preview-time";
import { sessionCanWriteInfoboard } from "@/lib/permissions/content-view-access";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { INFOBOARD_READ_PERMISSIONS } from "@/lib/permissions/content-view-permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

export default async function InfoboardPreviewPage({ searchParams }: PageProps) {
  const session = await requireAnyPermission([...INFOBOARD_READ_PERMISSIONS]);
  const canManageStudio = sessionCanWriteInfoboard(session);
  const tenant = await getActiveTenant();
  if (!tenant?.timezone) notFound();

  const board = await getInfoboardBySlug("screen-1", tenant.id);
  const boardConfig = board ? buildBoardConfig(board) : null;

  const params = await searchParams;
  const preview = parseInfoboardPreviewMoment(
    {
      screen: first(params.screen),
      date: first(params.date),
      time: first(params.time),
    },
    tenant.timezone,
  );
  const initialDisplayTheme = parseInfoboardPreviewDisplayTheme(
    first(params.displayTheme),
    boardConfig?.displayTheme ?? tenant.infoboardDisplayTheme,
  );

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Infoboard"
        title="Vorschau"
        description="Wähle Bildschirm, Datum und Uhrzeit. Die Vorschau zeigt die Daten deines Vereins."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Infoboards", href: "/dashboard/infoboard" },
          { label: "Vorschau" },
        ]}
      >
        <PreviewStudio
        key={`${preview.screen}:${preview.date}:${preview.time}:${initialDisplayTheme}`}
        initialScreen={preview.screen}
        initialDate={preview.date}
        initialTime={preview.time}
        initialDisplayTheme={initialDisplayTheme}
        timeZone={tenant.timezone}
        screen1BoardId={board?.id ?? null}
        initialStudio={boardConfig?.studio}
        canManageStudio={canManageStudio}
        />
      </ListPagePattern>
    </PageShell>
  );
}
