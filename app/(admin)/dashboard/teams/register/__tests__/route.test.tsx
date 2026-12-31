// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TeamRegisterPage from "../page";
const mocks=vi.hoisted(()=>({permission:vi.fn(),read:vi.fn(),wizard:vi.fn()}));
vi.mock("@/lib/permissions/require-permission",()=>({requirePermission:mocks.permission}));
vi.mock("@/lib/teams/team-registration-eligibility",()=>({readTeamRegistrationEligibility:mocks.read,teamRegistrationScopeKey:(user:{id:string;activeTenantId:string;activeMembershipId:string})=>encodeURIComponent(JSON.stringify([user.id,user.activeTenantId,user.activeMembershipId]))}));
vi.mock("next/navigation",()=>({redirect:(to:string)=>{throw new Error("redirect:"+to)}}));
vi.mock("@/components/admin/teams/registration/TeamRegistrationWorkspace",()=>({default:({initialData,eligibilityContext}:{initialData:unknown;eligibilityContext:unknown})=>{mocks.wizard(initialData,eligibilityContext);return <div>Team form</div>}}));
const user={id:"actor",activeTenantId:"tenant-a",activeMembershipId:"membership-a"};
const data={seasons:[{id:"s",name:"Season",isActive:true,lifecycleStatusLabel:"Laufend",key:"legacy",startDate:"2026-07-01",endDate:"2027-06-30",lifecycleStatus:"ONGOING"}],organisationDefaults:{u:"Active"},orgUnits:[{id:"u",name:"Unit",defaultMembershipName:"Active",key:"legacy",type:"TEAM",status:"ACTIVE"}],existingTeams:[{id:"t",name:"Team",slug:"team",websiteVisible:false,infoboardVisible:true}],unmappedFederationTeams:[],eligibleCompetitions:[],sportLabel:"Football",tenantConfig:{websiteEnabled:true,sportCategory:"Football"},optionalDataLoaded:false};
beforeEach(()=>{vi.clearAllMocks();mocks.permission.mockResolvedValue({user});mocks.read.mockResolvedValue({ok:true,data});});
afterEach(cleanup);
it("renders only the exact own live eligibility data after teams.manage",async()=>{
  const ui=render(await TeamRegisterPage());
  expect(ui.getByText("Team form")).toBeTruthy();
  expect(ui.getByTestId("sce-workspace-chrome")).toBeTruthy();
  expect(ui.getAllByRole("main")).toHaveLength(1);
  expect(ui.getByRole("main")).toHaveAttribute("data-sce-page-shell");
  expect(ui.getByRole("main")).toHaveClass("sce-page-shell--readable");
  expect(mocks.permission).toHaveBeenCalledExactlyOnceWith("teams.manage");
  expect(mocks.read).toHaveBeenCalledExactlyOnceWith(user,false);
  expect(mocks.wizard).toHaveBeenCalledExactlyOnceWith({
    seasons:[{id:"s",name:"Season",isActive:true,lifecycleStatusLabel:"Laufend"}],
    organisationDefaults:{u:"Active"},orgUnits:[{id:"u",name:"Unit",defaultMembershipName:"Active"}],
    existingTeams:data.existingTeams,unmappedFederationTeams:[],eligibleCompetitions:[],
    tenantConfig:data.tenantConfig,optionalDataLoaded:false,
  },encodeURIComponent(JSON.stringify(["actor","tenant-a","membership-a"])));
});
it("does not read eligibility for a denied visitor, and never renders a denied membership",async()=>{
  mocks.permission.mockRejectedValueOnce(new Error("denied"));
  await expect(TeamRegisterPage()).rejects.toThrow("denied");
  expect(mocks.read).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce({ok:false,status:403,error:"Forbidden"});
  await expect(TeamRegisterPage()).rejects.toThrow("redirect:/dashboard/teams");
  expect(mocks.wizard).not.toHaveBeenCalled();
});
