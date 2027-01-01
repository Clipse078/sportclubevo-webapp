import { PreviewStudio } from "@/components/infoboard/preview/PreviewStudio";
import { buildBoardConfig } from "@/lib/infoboard/board-config";
import { getInfoboardBySlug } from "@/lib/infoboard/queries";
import { parseInfoboardPreviewDisplayTheme } from "@/lib/infoboard/preview-display-theme";
import { parseInfoboardPreviewMoment } from "@/lib/infoboard/preview-time";

type PageProps = {
  tenant: import("../studio/DisplayStudio").ClubBrand & { id: string; timezone: string; infoboardDisplayTheme: Parameters<typeof parseInfoboardPreviewDisplayTheme>[1] };
  management?: import("react").ReactNode;
  canManageStudio: boolean;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

export async function StudioWorkspace({ searchParams, tenant, management, canManageStudio }: PageProps) {
  const [board, map, params] = await Promise.all([
    getInfoboardBySlug("screen-1", tenant.id),
    getInfoboardBySlug("screen-2", tenant.id),
    searchParams,
  ]);
  const paired = board?.templateType === "TAGESUEBERSICHT" && map?.templateType === "ANLAGENUEBERSICHT" && map.status === "ACTIVE";
  if (management && !board) return management;
  const boardConfig = board ? buildBoardConfig(board) : null;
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
    <PreviewStudio
        key={board?.id ?? tenant.id}
        paired={paired}
        management={management}
        initialView={first(params.screen)}
        startLive={!first(params.date) && !first(params.time)}
        initialScreen={preview.screen}
        initialDate={preview.date}
        initialTime={preview.time}
        initialDisplayTheme={initialDisplayTheme}
        timeZone={tenant.timezone}
        screen1BoardId={board?.id ?? null}
        brand={{logoUrl:tenant.logoUrl,primaryColor:tenant.primaryColor,secondaryColor:tenant.secondaryColor}}
        initialStudio={boardConfig?.studio}
        canManageStudio={canManageStudio}
        />
  );
}
