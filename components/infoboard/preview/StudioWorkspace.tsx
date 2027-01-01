import {hasSharedLayout} from "@/lib/infoboard/shared-layout";
import { PreviewStudio } from "@/components/infoboard/preview/PreviewStudio";
import { buildBoardConfig } from "@/lib/infoboard/board-config";
import { listInfoboards, getInfoboardBySlug } from "@/lib/infoboard/queries";
import { parseInfoboardPreviewDisplayTheme } from "@/lib/infoboard/preview-display-theme";
import { parseInfoboardPreviewMoment } from "@/lib/infoboard/preview-time";

type PageProps = {
  tenant: import("../studio/DisplayStudio").ClubBrand & { id: string; timezone: string; infoboardDisplayTheme: Parameters<typeof parseInfoboardPreviewDisplayTheme>[1] };
  fallbackSlug?:string;
  management?: import("react").ReactNode;
  canManageStudio: boolean;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

export async function StudioWorkspace({ searchParams, tenant, fallbackSlug, management, canManageStudio }: PageProps) {
  const [primary, canonicalMap, params, boards] = await Promise.all([
    getInfoboardBySlug("screen-1", tenant.id),
    getInfoboardBySlug("screen-2", tenant.id),
    searchParams, listInfoboards(tenant.id),
  ]);
  const selected=boards.find(b=>b.slug===first(params.board));
  const mapSlug=selected?.templateType==="ANLAGENUEBERSICHT"?selected.slug:boards.find(b=>b.templateType==="ANLAGENUEBERSICHT")?.slug;
  const map=mapSlug && (selected?.slug===mapSlug || !canonicalMap) ? await getInfoboardBySlug(mapSlug,tenant.id):canonicalMap;
  const dailySlug=selected?.templateType==="TAGESUEBERSICHT"?selected.slug:primary?.slug??boards.find(b=>b.templateType==="TAGESUEBERSICHT")?.slug??fallbackSlug;
  const board=dailySlug?await getInfoboardBySlug(dailySlug,tenant.id):null;
  const second=first(params.screen)==="2";
  const current=second?map:board;
  const paired = board?.templateType === "TAGESUEBERSICHT" && map?.templateType === "ANLAGENUEBERSICHT" && map.status === "ACTIVE";
  if (management && !board && !map) return management;
  const boardConfig = current ? buildBoardConfig(current) : null;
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
        fallbackSlug={board?.slug}
        startEditing={first(params.edit)==="1"} mapSlug={map?.slug}
        boards={boards.map(({slug,name,templateType})=>({slug,name,map:templateType==="ANLAGENUEBERSICHT"}))}
        shared={hasSharedLayout(current?.screen1StudioJson)}
        secondBoardId={map?.id}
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
        initialStudio={{...(boardConfig?.studio ?? {cardOverrides:{}}),showWeather:current?.headerShowWeather ?? second}}
        canManageStudio={canManageStudio}
        />
  );
}
