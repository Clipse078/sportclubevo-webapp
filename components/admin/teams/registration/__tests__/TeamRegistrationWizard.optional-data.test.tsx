// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import TeamRegistrationWizard from "../TeamRegistrationWizard";

const mocks=vi.hoisted(()=>({fetch:vi.fn(),push:vi.fn(),refresh:vi.fn(),success:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({push:mocks.push,refresh:mocks.refresh})}));
vi.mock("@/hooks/use-toast",()=>({useToast:()=>({toast:{success:mocks.success}})}));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome",()=>({SceWorkspaceChrome:({children}:{children:ReactNode})=><div>{children}</div>}));
const context=encodeURIComponent(JSON.stringify(["person-a","tenant-a","membership-a"]));
const initial={
  seasons:[{id:"season-a",key:"current",name:"Current Season",isActive:true,startDate:"2026-07-01",endDate:"2027-06-30",lifecycleStatus:"ONGOING",lifecycleStatusLabel:"Laufend"}],
  orgUnits:[{id:"unit-a",name:"First Unit",key:"first",type:"TEAM",status:"ACTIVE"}],
  existingTeams:[],unmappedFederationTeams:[],eligibleCompetitions:[],sportLabel:"Football",optionalDataLoaded:false,
};
const competition={id:"league-a",officialName:"Synthetic League",shortName:null,groupName:null,provider:"MANUAL",competitionType:"LEAGUE",gender:null,ageCategory:null,externalSeasonId:null,isArchived:false,assignedTeamCount:0};
const response=(data:unknown,status=200)=>({ok:status===200,status,redirected:false,json:async()=>data}) as Response;
function deferred() {let resolve!:(value:Response)=>void;const promise=new Promise<Response>(r=>resolve=r);return {promise,resolve};}
function chooseCompetition(){fireEvent.click(screen.getByRole("radio",{name:/Wettkampfteam/}));}
function chooseTraining(){fireEvent.click(screen.getByRole("radio",{name:/Trainingsgruppe/}));}
function submit(){return screen.getByRole("button",{name:"Entwurf speichern"});}
beforeEach(()=>{vi.resetAllMocks();vi.stubGlobal("fetch",mocks.fetch);});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("does not query optional data for the initial training form; loads once on deliberate intent and preserves the core form",async()=>{
  const pending=deferred();mocks.fetch.mockReturnValue(pending.promise);
  render(<TeamRegistrationWizard initialData={initial} eligibilityContext={context}/>);
  expect(mocks.fetch).not.toHaveBeenCalled();
  const name=screen.getByPlaceholderText("z. B. Frauen 1");
  fireEvent.change(name,{target:{value:"Synthetic New Team"}});
  chooseCompetition();
  expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith("/api/teams/register-eligible-data",expect.objectContaining({cache:"no-store",credentials:"same-origin",headers:{"x-sce-team-registration-context":context},signal:expect.any(AbortSignal)}));
  expect(submit()).toBeDisabled();
  fireEvent.submit(submit().closest("form")!);
  expect(mocks.fetch).toHaveBeenCalledOnce();
  await act(async()=>pending.resolve(response({...initial,optionalDataLoaded:undefined,seasons:[],orgUnits:[],eligibleCompetitions:[competition]})));
  expect(await screen.findByText("Synthetic League",{exact:true})).toBeTruthy();
  expect(name).toHaveValue("Synthetic New Team");
  expect(screen.getByLabelText("Saison auswählen")).toHaveValue("season-a");
  expect(screen.getByRole("switch",{name:"First Unit"})).toBeTruthy();
  chooseTraining();
  const details=screen.getByText("Verbandszuordnung (optional)").closest("details")!;
  details.open=true;fireEvent(details,new Event("toggle"));
  expect(await screen.findByText("Keine Verbandsverbindung",{exact:true})).toBeTruthy();
  expect(mocks.fetch).toHaveBeenCalledOnce();
  expect(submit()).not.toBeDisabled();
});

it("fails closed after the exact membership context changes, even if the user switches back to training",async()=>{
  mocks.fetch.mockResolvedValue(response({error:"changed"},409));
  render(<TeamRegistrationWizard initialData={initial} eligibilityContext={context}/>);
  chooseCompetition();
  expect(await screen.findByText(/Verwaltungskontext geändert/)).toBeTruthy();
  expect(submit()).toBeDisabled();
  chooseTraining();
  expect(submit()).toBeDisabled();
  fireEvent.submit(submit().closest("form")!);
  expect(mocks.fetch).toHaveBeenCalledOnce();
});

it("retries an unavailable optional lookup and never treats unknown competitions as an empty list",async()=>{
  mocks.fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response({...initial,optionalDataLoaded:undefined}));
  render(<TeamRegistrationWizard initialData={initial} eligibilityContext={context}/>);
  chooseCompetition();
  expect(await screen.findByText(/Optionale Wettkampf- und Verbandsdaten konnten nicht geladen werden/)).toBeTruthy();
  expect(screen.queryByText("Es wurden noch keine Wettkämpfe angelegt.")).toBeNull();
  expect(submit()).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Erneut versuchen"}));
  expect(await screen.findByText("Es wurden noch keine Wettkämpfe angelegt.")).toBeTruthy();
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
  expect(submit()).not.toBeDisabled();
});

it("aborts obsolete data when returning to training, then uses only the fresh requested result",async()=>{
  const pending=deferred(),fresh=deferred();
  mocks.fetch.mockReturnValueOnce(pending.promise).mockReturnValueOnce(fresh.promise);
  render(<TeamRegistrationWizard initialData={initial} eligibilityContext={context}/>);
  chooseCompetition();
  await waitFor(()=>expect(mocks.fetch).toHaveBeenCalledOnce());
  chooseTraining();
  expect(mocks.fetch.mock.calls[0][1].signal.aborted).toBe(true);
  chooseCompetition();
  await waitFor(()=>expect(mocks.fetch).toHaveBeenCalledTimes(2));
  await act(async()=>pending.resolve(response({...initial,optionalDataLoaded:undefined,eligibleCompetitions:[competition]})));
  expect(screen.queryByText("Synthetic League")).toBeNull();
  await act(async()=>fresh.resolve(response({...initial,optionalDataLoaded:undefined})));
  expect(await screen.findByText("Es wurden noch keine Wettkämpfe angelegt.")).toBeTruthy();
});

it("binds initial training-only submission to the originating membership and holds after a context change",async()=>{
  mocks.fetch.mockResolvedValue(response({code:"REGISTRATION_CONTEXT_CHANGED"},409));
  render(<TeamRegistrationWizard initialData={initial} eligibilityContext={context}/>);
  fireEvent.change(screen.getByPlaceholderText("z. B. Frauen 1"),{target:{value:"Synthetic New Team"}});
  fireEvent.click(screen.getByRole("switch",{name:"First Unit"}));
  fireEvent.submit(submit().closest("form")!);
  await waitFor(()=>expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith("/api/teams/register",expect.objectContaining({
    method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","x-sce-team-registration-context":context},signal:expect.any(AbortSignal),
  })));
  expect(await screen.findByText(/Verwaltungskontext geändert/)).toBeTruthy();
  expect(submit()).toBeDisabled();
  expect(mocks.push).not.toHaveBeenCalled();
});
