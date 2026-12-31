// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import TeamRegisterPage from "../page";
const mocks=vi.hoisted(()=>({permission:vi.fn(),read:vi.fn(),wizard:vi.fn()}));
vi.mock("@/lib/permissions/require-permission",()=>({requirePermission:mocks.permission}));
vi.mock("@/lib/teams/team-registration-eligibility",()=>({readTeamRegistrationEligibility:mocks.read}));
vi.mock("next/navigation",()=>({redirect:(to:string)=>{throw new Error("redirect:"+to)}}));
vi.mock("@/components/ui/page",()=>({PageShell:({children}:{children:ReactNode})=>children}));
vi.mock("@/components/ui/ToastProvider",()=>({ToastProvider:({children}:{children:ReactNode})=>children}));
vi.mock("@/components/admin/teams/registration/TeamRegistrationWizard",()=>({default:({initialData}:{initialData:unknown})=>{mocks.wizard(initialData);return <div>Team form</div>}}));
const user={id:"actor",activeTenantId:"tenant-a",activeMembershipId:"membership-a"};
const data={seasons:[],orgUnits:[],existingTeams:[],unmappedFederationTeams:[],eligibleCompetitions:[],sportLabel:"Football"};
beforeEach(()=>{vi.clearAllMocks();mocks.permission.mockResolvedValue({user});mocks.read.mockResolvedValue({ok:true,data});});
afterEach(cleanup);
it("renders only the exact own live eligibility data after teams.manage",async()=>{
  const ui=render(await TeamRegisterPage());
  expect(ui.getByText("Team form")).toBeTruthy();
  expect(mocks.permission).toHaveBeenCalledExactlyOnceWith("teams.manage");
  expect(mocks.read).toHaveBeenCalledExactlyOnceWith(user);
  expect(mocks.wizard).toHaveBeenCalledExactlyOnceWith(data);
});
it("does not read eligibility for a denied visitor, and never renders a denied membership",async()=>{
  mocks.permission.mockRejectedValueOnce(new Error("denied"));
  await expect(TeamRegisterPage()).rejects.toThrow("denied");
  expect(mocks.read).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce({ok:false,status:403,error:"Forbidden"});
  await expect(TeamRegisterPage()).rejects.toThrow("redirect:/dashboard/teams");
  expect(mocks.wizard).not.toHaveBeenCalled();
});
