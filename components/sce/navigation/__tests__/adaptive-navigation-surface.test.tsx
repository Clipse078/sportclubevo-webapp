/** @vitest-environment jsdom */
import {render,screen,within,fireEvent,act} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {useState} from "react";
import {describe,it,expect,vi,beforeEach} from "vitest";
import {AdaptiveNavigationSurface,type AdaptiveLabels} from "../AdaptiveNavigationSurface";
import {buildAppNavigationModelForUser,buildNavigationHref,resolveActiveAppNavigation} from "@/lib/nav/app-navigation-model";
import {adaptiveClubNavigation} from "@/lib/nav/adaptive-club-navigation";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import type {ComponentProps} from "react";
const labels:AdaptiveLabels={navigation:"Navigation",areas:"Vereinsbereiche",expand:"Navigation ausklappen",collapse:"Navigation einklappen",dashboard:"Dashboard",overview:"Übersicht",personal:"Meine Aufgaben",tasks:"Aufgaben",planning:"Planung",more:"Mehr",mobile:"Mobile Hauptnavigation",close:"Navigation schliessen",submenu:"Untermenü"};
const mocks=vi.hoisted(()=>({navigate:vi.fn()}));
vi.mock("@/components/sce/navigation/IntentLink",()=>({default:({href,onClick,...rest}:ComponentProps<"a">)=>
  <a {...rest} href={href} onClick={e=>{e.preventDefault();onClick?.(e);mocks.navigate(href)}}/>}));
vi.mock("@/components/design-system/icons/CopperGlyph",()=>({CopperGlyph:()=>null,isCopperIconName:()=>true}));
beforeEach(()=>{vi.stubGlobal("matchMedia",vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})))});
function Fixture({rights=Object.values(PERMISSIONS),initial="/dashboard",personal=true}:{rights?:string[];initial?:string;personal?:boolean}){
  const [url,setUrl]=useState(initial),[moreOpen,setMoreOpen]=useState(false);
  mocks.navigate.mockImplementation((href:string)=>setUrl(href));
  const [pathname,query]=url.split("?"),search=new URLSearchParams(query??"season=2026%2F2027");
  const model=buildAppNavigationModelForUser(rights as never[],"club",{vereinsleitungWorkspace:rights.length>0,personalActionsModule:personal});
  const hasTasks=rights.includes(PERMISSIONS.TASKS_VIEW);
  const navigation=adaptiveClubNavigation(model,personal,hasTasks),active=resolveActiveAppNavigation(pathname!,model,search);
  return <div className="sce-authenticated-sticky-shell-chrome"><AdaptiveNavigationSurface {...{navigation,active,labels,pathname:pathname!,search,moreOpen}}
    onMoreChange={setMoreOpen} resolveHref={href=>buildNavigationHref(href,search.get("season"))} domainLabel={d=>d.id==="club"?"Verein":d.fallbackLabel}
    renderHeader={({compact,expand,sidebarId})=><header>{compact&&<button type="button" aria-controls={sidebarId} onClick={expand}>Navigation öffnen</button>}</header>}/><button type="button">Inhalt</button></div>;
}
describe("CR084 disclosure, route state and accessibility",()=>{
  it("preserves explicit group through pointer movement, outside clicks and navigation",async()=>{
    const user=userEvent.setup();render(<Fixture/>);
    const sidebar=screen.getByRole("complementary",{name:"Navigation"});
    const club=within(sidebar).getByRole("button",{name:"Verein"});
    expect(club).toHaveAttribute("aria-expanded","false");
    await user.click(club);
    const teams=within(sidebar).getByRole("link",{name:"Personen & Teams"});
    fireEvent.pointerMove(teams);
    await user.click(screen.getByRole("button",{name:"Inhalt"}));
    expect(club).toHaveAttribute("aria-expanded","true");
    await user.click(teams);
    expect(club).toHaveAttribute("aria-expanded","true");
    expect(teams).toHaveAttribute("aria-current","page");
    expect(teams).toHaveAttribute("href","/dashboard/teams?season=2026%2F2027");
    expect(within(sidebar).queryByRole("link",{name:"Dashboard"})).toBeVisible();
  });
  it("supports keyboard collapse/expand and explicit nested access without hover",async()=>{
    const user=userEvent.setup();render(<Fixture initial="/dashboard/teams"/>);
    const sidebar=screen.getByRole("complementary",{name:"Navigation"});
    const club=within(sidebar).getByRole("button",{name:"Verein"});
    expect(club).toHaveAttribute("aria-expanded","true");
    await user.click(within(sidebar).getByRole("button",{name:"Navigation einklappen"}));
    expect(club).toHaveAttribute("aria-expanded","false");
    club.focus();await user.keyboard("{Enter}");
    expect(club).toHaveAttribute("aria-expanded","true");
    await user.click(within(sidebar).getByRole("button",{name:"Navigation einklappen"}));
    const opener=screen.getByRole("button",{name:"Navigation öffnen"});
    expect(opener).toHaveAttribute("aria-controls",sidebar.id);
    opener.focus();await user.keyboard("{Enter}");
    expect(screen.queryByRole("button",{name:"Navigation öffnen"})).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("button",{name:"Navigation einklappen"})).toHaveFocus();
    expect(club).toHaveAttribute("aria-expanded","true");
    const submenu=within(sidebar).getByRole("button",{name:"Personen & Teams · Untermenü"});
    await user.click(submenu);
    expect(within(sidebar).getByRole("link",{name:"Personen"})).toBeVisible();
    expect(submenu).toHaveAttribute("aria-expanded","true");
  });
  it("uses stable mobile slots, closes More on selection or Escape, returns focus",async()=>{
    const user=userEvent.setup();render(<Fixture/>);
    const nav=screen.getByRole("navigation",{name:labels.mobile});
    expect(within(nav).getAllByRole("link").map(x=>x.textContent)).toEqual(["Übersicht","Planung","Aufgaben"]);
    const more=within(nav).getByRole("button",{name:"Mehr"});await user.click(more);
    const panel=screen.getByRole("region",{name:"Navigation"});
    expect(within(panel).getByRole("button",{name:labels.close})).toHaveFocus();
    expect(document.documentElement).toHaveAttribute("data-sce-adaptive-more-open","true");
    const club=within(panel).getByRole("button",{name:"Verein"});await user.click(club);
    await user.click(within(panel).getByRole("link",{name:"Personen & Teams"}));
    expect(panel).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute("data-sce-adaptive-more-open");
    expect(within(nav).getAllByRole("link").map(x=>x.textContent)).toEqual(["Übersicht","Planung","Aufgaben"]);
    await user.click(more);
    const closePanel=screen.getByRole("region",{name:"Navigation"});
    const focusedStates: boolean[]=[];
    more.addEventListener("focus",()=>focusedStates.push(
      !document.documentElement.hasAttribute("data-sce-adaptive-more-open")&&closePanel.hasAttribute("inert")
    ));
    await user.keyboard("{Escape}");
    expect(focusedStates).toEqual([true]);
    expect(more).toHaveFocus();
    expect(more).toHaveAttribute("aria-expanded","false");
  });
  it("retains only the explicitly opened same-route panel while hidden, and reprojects live grants",async()=>{
    const user=userEvent.setup();const view=render(<Fixture/>);
    const mobile=screen.getByRole("navigation",{name:labels.mobile});
    const more=within(mobile).getByRole("button",{name:"Mehr"});
    expect(document.querySelector(".sce-adaptive-mobile-more")).toBeNull();
    await user.click(more);
    const panel=screen.getByRole("region",{name:labels.navigation});
    const club=within(panel).getByRole("button",{name:"Verein"});
    await user.click(club);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region",{name:labels.navigation})).not.toBeInTheDocument();
    expect(panel).toHaveAttribute("aria-hidden","true");
    expect(panel).not.toHaveAttribute("hidden");
    expect(panel).toHaveAttribute("inert");
    expect(more).toHaveFocus();
    await user.click(more);
    expect(screen.getByRole("region",{name:labels.navigation})).toBe(panel);
    expect(club).toHaveAttribute("aria-expanded","true");
    expect(panel).not.toHaveAttribute("inert");
    expect(panel).not.toHaveAttribute("aria-hidden");
    await user.keyboard("{Escape}");
    view.rerender(<Fixture rights={[]}/>);
    await user.click(more);
    const projected=screen.getByRole("region",{name:labels.navigation});
    expect(within(projected).queryByRole("button",{name:"Verein"})).not.toBeInTheDocument();
    expect(within(projected).queryByText("Finanzen")).not.toBeInTheDocument();
  });
  it("dismisses More with Escape after focus moves to a persistent tab, but respects a foreground modal",async()=>{
    const user=userEvent.setup();render(<Fixture/>);
    const nav=screen.getByRole("navigation",{name:labels.mobile});
    const more=within(nav).getByRole("button",{name:"Mehr"});
    await user.click(more);
    within(nav).getByRole("link",{name:"Übersicht"}).focus();
    const modal=document.createElement("div");
    modal.setAttribute("aria-modal","true");modal.setAttribute("role","dialog");
    document.body.append(modal);
    try{
      await user.keyboard("{Escape}");
      expect(more).toHaveAttribute("aria-expanded","true");
    }finally{modal.remove();}
    await user.keyboard("{Escape}");
    expect(more).toHaveAttribute("aria-expanded","false");
    expect(screen.queryByRole("region",{name:"Navigation"})).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });
  it("suspends the rail resize listener and root width on phones, restoring the in-session preference on tablet",()=>{
    let railVisible=true;
    const changes=new Set<()=>void>();
    vi.stubGlobal("matchMedia",vi.fn((query:string)=>({
      get matches(){return railVisible;},
      addEventListener:(_event:string,callback:()=>void)=>{if(query.includes("768px"))changes.add(callback);},
      removeEventListener:(_event:string,callback:()=>void)=>{changes.delete(callback);},
    })));
    const remove=vi.spyOn(window,"removeEventListener"),add=vi.spyOn(window,"addEventListener");
    const initial=localStorage.getItem("sce.navigation.layout.v1.width");
    localStorage.removeItem("sce.navigation.layout.v1.width");
    const save=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("unavailable");});
    try{
      const view=render(<Fixture/>);
      const separator=screen.getByRole("separator",{name:"Navigationsbreite"});
      fireEvent.keyDown(separator,{key:"ArrowRight"});
      expect(document.documentElement.style.getPropertyValue("--sce-user-rail-width")).toBe("260px");
      expect(add.mock.calls.some(([type])=>type==="resize")).toBe(true);
      act(()=>{railVisible=false;for(const notify of changes)notify();});
      expect(screen.queryByRole("separator",{name:"Navigationsbreite",hidden:true})).not.toBeInTheDocument();
      expect(document.documentElement.style.getPropertyValue("--sce-user-rail-width")).toBe("");
      expect(remove.mock.calls.some(([type])=>type==="resize")).toBe(true);
      fireEvent(window,new Event("resize"));
      expect(document.documentElement.style.getPropertyValue("--sce-user-rail-width")).toBe("");
      act(()=>{railVisible=true;for(const notify of changes)notify();});
      expect(screen.getByRole("separator",{name:"Navigationsbreite"})).toHaveAttribute("aria-valuenow","260");
      expect(document.documentElement.style.getPropertyValue("--sce-user-rail-width")).toBe("260px");
      view.unmount();
      expect(document.documentElement.style.getPropertyValue("--sce-user-rail-width")).toBe("");
    }finally{
      save.mockRestore();remove.mockRestore();add.mockRestore();
      if(initial!==null)localStorage.setItem("sce.navigation.layout.v1.width",initial);
    }
  });
  it("renders no unauthorized finance/member/team/management links when actor loses grants",async()=>{
    render(<Fixture rights={[]} personal={true}/>);
    const sidebar=screen.getByRole("complementary",{name:"Navigation"});
    expect(within(sidebar).getByRole("link",{name:"Meine Aufgaben"})).toHaveAttribute("href","/dashboard/aufgaben?bereich=meine&season=2026%2F2027");
    expect(within(sidebar).queryByRole("button",{name:"Verein"})).not.toBeInTheDocument();
    expect(screen.queryByText("Finanzen")).not.toBeInTheDocument();
    expect(screen.queryByText("Administration")).not.toBeInTheDocument();
  });
  it("keeps task management as the active mobile destination when the personal inbox is disabled",async()=>{
    const user=userEvent.setup();render(<Fixture personal={false} initial="/dashboard/aufgaben?bereich=verwaltung&season=2026%2F2027"/>);
    const mobile=screen.getByRole("navigation",{name:labels.mobile});
    const task=within(mobile).getByRole("link",{name:"Aufgaben"});
    const more=within(mobile).getByRole("button",{name:"Mehr"});
    expect(task).toHaveAttribute("href","/dashboard/aufgaben?bereich=verwaltung&season=2026%2F2027");
    expect(task).toHaveAttribute("aria-current","page");
    expect(more).not.toHaveAttribute("data-active");
    await user.click(more);
    expect(task).not.toHaveAttribute("aria-current");
    expect(more).toHaveAttribute("data-active","true");
    await user.keyboard("{Escape}");
    expect(task).toHaveAttribute("aria-current","page");
    expect(more).toHaveFocus();
  });
});
