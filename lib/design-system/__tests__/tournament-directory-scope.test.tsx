// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import Page from "@/app/(admin)/dashboard/tournamentcenter/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { buildTournamentCenterHref, normalizeTournamentListView } from "@/lib/tournaments/navigation";
import { normalizeTournamentSortMode, toCalendarDateKey, toCalendarMonthKey } from "@/lib/tournaments/workspace-view-model";

const f=vi.hoisted(()=>({
  auth:vi.fn(),live:vi.fn(),tenant:vi.fn(),teams:vi.fn(),list:vi.fn(),menu:vi.fn(),crest:vi.fn(),
}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.live}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:f.tenant}));
vi.mock("@/lib/tournaments/tournament-service",()=>({listTournaments:f.list}));
vi.mock("@/lib/tournaments/management-view",()=>({buildTurniereManagementWochenplanerHref:()=>"/week"}));
vi.mock("@/lib/server/request-cache",()=>({getTeamsListDataCached:f.teams,getTenantClubCrestUrlCached:f.crest}));
vi.mock("@/lib/sce/activity-create/build-activity-create-menu-props.server",()=>({buildSceActivityCreateMenuProps:f.menu}));
vi.mock("@/lib/planning-hub/admin-server-timing",()=>({isScePerfTimingEnabled:()=>false}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("notFound")},redirect:(href:string)=>{throw Error("redirect "+href)}}));
vi.mock("@/components/admin/tournamentcenter/TournamentCenterWorkspace",()=>({default:()=>null}));
vi.mock("@/components/admin/tournamentcenter/TurniereManagementHeaderMenu",()=>({default:()=>null}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame",()=>({PlanningActivitiesPageFrame:()=>null}));
vi.mock("@/components/sce/activity-create/SceActivityCreateMenu",()=>({default:()=>null}));

const reader={id:"member",activeTenantId:"club",permissionKeys:[P.EVENTS_VIEW]};
const load=async(query:Record<string,string|string[]>={})=>{
  const result=await Page({searchParams:Promise.resolve(query)});
  return result.props.children.props;
};
beforeEach(()=>{
  vi.resetAllMocks();
  f.auth.mockResolvedValue({user:reader});
  f.tenant.mockResolvedValue({id:"club",name:"Fixture"});
  f.live.mockResolvedValue({tenant:[P.EVENTS_VIEW],platform:[]});
  f.teams.mockResolvedValue([{id:"t1",compactName:"U12",isActive:true},{id:"old",compactName:"Former",isActive:false}]);
  f.list.mockResolvedValue([]);
  f.crest.mockResolvedValue("/club.png");
  f.menu.mockResolvedValue({});
});
it("ignores stale management keys after demotion",async()=>{
  f.auth.mockResolvedValue({user:{...reader,permissionKeys:[P.EVENTS_MANAGE,P.TRAININGS_MANAGE]}});
  const props=await load({team:"t1"});
  expect(f.menu).not.toHaveBeenCalled();
  expect(props.canCreate).toBe(false);
  expect(props.teamOptions).toEqual([{id:"t1",label:"U12"}]);
  expect(f.list).toHaveBeenCalledWith("club");
});
it("uses current effective rights and never borrows the operator's training grant",async()=>{
  f.auth.mockResolvedValue({user:{...reader,effectiveUserId:"member",actorUserId:"operator",isImpersonating:true}});
  f.live.mockResolvedValue({platform:[],tenant:[P.EVENTS_MANAGE]});
  const props=await load();
  expect(props.canCreate).toBe(true);
  expect(f.menu).toHaveBeenCalledWith(expect.objectContaining({tenantId:"club",userId:"member",permissions:expect.objectContaining({training:false,match:true})}));
  expect(f.crest).toHaveBeenCalledWith("club");
});
it("rejects tenant mismatch before data reads",async()=>{
  f.tenant.mockResolvedValue({id:"other"});
  await expect(load()).rejects.toThrow("notFound");
  expect(f.list).not.toHaveBeenCalled();
  expect(f.teams).not.toHaveBeenCalled();
  expect(f.crest).not.toHaveBeenCalled();
});
it("retains live event permission gate",async()=>{
  f.live.mockResolvedValue({tenant:[P.TRAININGS_MANAGE],platform:[]});
  await expect(load()).rejects.toThrow("redirect /dashboard");
  expect(f.list).not.toHaveBeenCalled();
});
it("uses one consistent first query value for repeated filters",async()=>{
  const props=await load({q:[" Cup ","second"],team:["t1","old"],scope:["past","all"],status:["scheduled","live"],view:["kompakt","liste"],month:["2026-13","2026-11"]});
  expect(props).toMatchObject({scope:"PAST",search:"Cup",teamFilter:"t1",statusFilter:"SCHEDULED",listView:"KOMPAKT",monthParam:null});
});
it("does not show all tournaments for a team no longer in the tenant options",async()=>{
  f.list.mockResolvedValue([{id:"tournament"}]);
  const props=await load({team:"old",view:"kalender"});
  expect(props.teamUnavailable).toBe(true);
  expect(props.tournaments).toEqual([]);
  expect(props.listView).toBe("LISTE");
  expect(f.list).not.toHaveBeenCalled();
});
it("retains explicit ascending order on past compact views",()=>{
  const href=buildTournamentCenterHref("/x",{scope:"PAST",sort:"DATE_ASC",listView:"KOMPAKT"});
  const url=new URL(href,"https://example.invalid");
  expect(normalizeTournamentSortMode(url.searchParams.get("sort"),"PAST")).toBe("DATE_ASC");
  expect(normalizeTournamentListView(url.searchParams.get("view"))).toBe("KOMPAKT");
});

it("never shares calendar boundaries between consecutive club time zones",()=>{
  const iso="2026-12-31T23:30:00.000Z";
  for(const [zone,date] of [
    ["Europe/Zurich","2027-01-01"],["America/New_York","2026-12-31"],["Europe/Zurich","2027-01-01"],
  ] as const){
    expect(toCalendarDateKey(iso,zone)).toBe(date);
    expect(toCalendarMonthKey(iso,zone)).toBe(date.slice(0,7));
  }
  expect(toCalendarDateKey("2026-03-29T22:30:00Z","Europe/Zurich")).toBe("2026-03-30");
});
