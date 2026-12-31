// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeamRegistrationWorkspace from "../TeamRegistrationWorkspace";
const router=vi.hoisted(()=>({push:vi.fn(),refresh:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>router}));
const scope="synthetic-original-context";
const initial={seasons:[{id:"s",key:"s",name:"Season",isActive:true,startDate:"2026-07-01",endDate:"2027-06-30",lifecycleStatus:"ONGOING",lifecycleStatusLabel:"Laufend"}],orgUnits:[{id:"u",name:"Unit",key:"u",type:"TEAM",status:"ACTIVE"}],existingTeams:[],eligibleCompetitions:[],unmappedFederationTeams:[],tenantConfig:{websiteEnabled:true,sportCategory:"Football"},optionalDataLoaded:false};
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});
function prepare(){render(<TeamRegistrationWorkspace initialData={initial} eligibilityContext={scope}/>);fireEvent.change(screen.getByLabelText("Teamname *"),{target:{value:"Synthetic"}});fireEvent.change(screen.getByLabelText("Organisationseinheit hinzufügen"),{target:{value:"u"}});}
it("renders scoped core data without initial fetch, keeps draft private and invalidates review on visibility change",()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);prepare();
  expect(fetch).not.toHaveBeenCalled();
  const website=screen.getByRole("switch",{name:"Website sichtbar"});
  expect(website).toBeDisabled();
  expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeEnabled();
  fireEvent.click(screen.getByRole("switch",{name:"Team-Saison aktivieren"}));
  const review=screen.getByRole("switch",{name:"Vorschau bestätigen"});
  expect(review).not.toBeChecked();expect(screen.getByRole("button",{name:"Team registrieren"})).toBeDisabled();
  fireEvent.click(review);expect(review).toBeChecked();
  fireEvent.click(website);expect(review).not.toBeChecked();
  expect(screen.getByRole("button",{name:"Team registrieren"})).toBeDisabled();
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
});
it("binds deliberately deferred lookup to initiating scope and fails closed on context switch",async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response("{}",{status:409}));vi.stubGlobal("fetch",fetch);prepare();
  fireEvent.change(screen.getByLabelText("Teilnahmetyp"),{target:{value:"COMPETITION"}});
  await waitFor(()=>expect(fetch).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledWith("/api/teams/register-eligible-data",expect.objectContaining({cache:"no-store",headers:{"x-sce-team-registration-context":scope}}));
  expect(await screen.findAllByText("Verwaltungskontext geändert. Bitte Seite neu laden.")).not.toHaveLength(0);
  expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Teilnahmetyp"),{target:{value:"TRAINING"}});
  expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeDisabled();
});
it("submits the reviewed mode with the original scope and rejects a switched actor",async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({code:"REGISTRATION_CONTEXT_CHANGED"}),{status:409}));vi.stubGlobal("fetch",fetch);prepare();
  const submit=screen.getByRole("button",{name:"Entwurf speichern"});fireEvent.click(submit);
  await waitFor(()=>expect(fetch).toHaveBeenCalledOnce());
  const [url,options]=fetch.mock.calls[0];expect(url).toBe("/api/teams/register");
  expect(options.headers["x-sce-team-registration-context"]).toBe(scope);
  expect(JSON.parse(options.body)).toMatchObject({registrationMode:"DRAFT",primaryOrgUnitId:"u",orgUnitIds:["u"],websiteVisible:false,infoboardVisible:false});
  await waitFor(()=>expect(submit).toBeDisabled());expect(router.push).not.toHaveBeenCalled();
});
