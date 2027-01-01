// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TeamCockpitVisibilityBar from "../TeamCockpitVisibilityBar";
const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("@/components/icons/ProductDomainSceIcon",()=>({ProductDomainSceIcon:()=>null}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const props={teamId:"club-team",teamSeasonId:"current",seasonName:"2026/27",seasonActive:true,
  websiteEnabledForTeam:true,infoboardEnabledForTeam:true,websiteVisible:false,infoboardVisible:true,canManage:true};
it("shows effective channels in the shared header, then updates only after a confirmed write",async()=>{
  let finish!:(result:unknown)=>void;
  const fetcher=vi.fn(()=>new Promise(resolve=>{finish=resolve;}));vi.stubGlobal("fetch",fetcher);
  render(<TeamCockpitVisibilityBar {...props}/>);
  expect(screen.getByTestId("team-cockpit-channel-state").textContent).toContain("Web aus");
  expect(screen.queryByRole("switch",{name:"Website"})).toBeNull();
  fireEvent.click(screen.getByText("Sichtbarkeit"));
  const website=await screen.findByRole("switch",{name:"Website"});
  expect(website.getAttribute("data-sce-switch-control")).toBe("true");
  fireEvent.click(website);
  expect(screen.getByTestId("team-cockpit-channel-state").textContent).toContain("Web aus");
  finish({ok:true,json:async()=>({publication:{websiteVisible:true}})});
  await waitFor(()=>expect(screen.getByTestId("team-cockpit-channel-state").textContent).toContain("Web an"));
  expect(fetcher).toHaveBeenCalledWith("/api/teams/club-team/team-seasons/current/publication",expect.objectContaining({body:'{"websiteVisible":true}'}));
});
it("reconciles the channel display on a different team season, preserving disabled controls",async()=>{
  const view=render(<TeamCockpitVisibilityBar {...props}/>);
  view.rerender(<TeamCockpitVisibilityBar {...props} teamSeasonId="other" seasonActive={false}/>);
  expect(screen.getByTestId("team-cockpit-channel-state").textContent).toContain("Keine Veröffentlichung");
  expect(screen.queryByRole("switch",{name:"Website"})).toBeNull();
  fireEvent.click(screen.getByText("Sichtbarkeit"));
  expect((await screen.findByRole("switch",{name:"Website"}) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("switch",{name:"Infoboard"}) as HTMLButtonElement).disabled).toBe(true);
});

it("renders the same canonical, disabled publication state for read-only users without loading a write surface",async()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  render(<TeamCockpitVisibilityBar {...props} canManage={false}/>);
  fireEvent.click(screen.getByText("Sichtbarkeit"));
  const website=await screen.findByRole("switch",{name:"Website"});
  const infoboard=screen.getByRole("switch",{name:"Infoboard"});
  expect((website as HTMLButtonElement).disabled).toBe(true);
  expect((infoboard as HTMLButtonElement).disabled).toBe(true);
  expect(website.getAttribute("aria-checked")).toBe("false");
  expect(infoboard.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(website);
  expect(fetcher).not.toHaveBeenCalled();
});
