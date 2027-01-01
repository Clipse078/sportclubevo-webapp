/** @vitest-environment jsdom */
import { act,cleanup,fireEvent,render,waitFor } from "@testing-library/react";
import { afterEach,describe,expect,it,vi } from "vitest";
import PersonDirectory from "../PersonDirectory";
import { buildDirectoryWindow,initialDirectoryFilter,type DirectoryFilter,type DirectoryReadAction,type DirectoryWindow } from "@/lib/people/directory-window";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("next/link",()=>({default:({prefetch,...props}:React.ComponentProps<"a">&{prefetch?:boolean|null})=><a {...props} data-auto={String(prefetch!==false)}/>}));
const rows=Array.from({length:55},(_,i)=>({id:"id"+i,name:"Fixture "+i,email:null,imageUrl:null,isActive:true,assignments:[]}));
const initial=buildDirectoryWindow(rows,initialDirectoryFilter());
afterEach(cleanup);
describe("remote directory window",()=>{
  it("pages server results, resets search, and restores focus to the first visible profile",async()=>{
    const action=vi.fn<DirectoryReadAction>().mockImplementation(async input=>({ok:true,page:buildDirectoryWindow(rows,input)}));
    const view=render(<PersonDirectory persons={[]} initialWindow={initial} readWindowAction={action} orgUnits={[]} teams={[]}/>);
    expect(view.getAllByRole("link")).toHaveLength(40);
    fireEvent.click(view.getByRole("button",{name:"Weiter"}));
    await view.findByText("Seite 2 von 2");
    expect(view.getAllByRole("link")).toHaveLength(15);
    expect(view.getAllByRole("link")[0]).toHaveFocus();
    fireEvent.change(view.getByRole("textbox",{name:"Personen suchen"}),{target:{value:"Fixture 54"}});
    expect(view.queryByText("Fixture 40")).toBeNull();
    await view.findByText("Fixture 54");
    expect(view.getAllByRole("link")).toHaveLength(1);
    expect(action.mock.calls.at(-1)?.[0].page).toBe(0);
  });
  it("ignores obsolete responses after a new search and clears denied rows",async()=>{
    type Result={ok:true;page:DirectoryWindow}|{ok:false};
    let resolveFirst:(result:Result)=>void=()=>{};
    let resolveSecond:(result:Result)=>void=()=>{};
    const action=vi.fn<DirectoryReadAction>().mockImplementation((filter:DirectoryFilter)=>new Promise(resolve=>{
      if(filter.query==="Fixture 1")resolveFirst=resolve;else resolveSecond=resolve;
    }));
    const view=render(<PersonDirectory persons={[]} initialWindow={initial} readWindowAction={action} orgUnits={[]} teams={[]}/>);
    const search=view.getByRole("textbox",{name:"Personen suchen"});
    fireEvent.change(search,{target:{value:"Fixture 1"}});
    await waitFor(()=>expect(action).toHaveBeenCalledTimes(1));
    fireEvent.change(search,{target:{value:"Fixture 54"}});
    await waitFor(()=>expect(action).toHaveBeenCalledTimes(2));
    await act(async()=>resolveSecond({ok:false}));
    await view.findByRole("alert");
    await act(async()=>resolveFirst({ok:true,page:buildDirectoryWindow(rows,{...initialDirectoryFilter(),query:"Fixture 1"})}));
    expect(view.queryByRole("link")).toBeNull();
    expect(view.getByRole("alert")).toBeVisible();
  });
  it("does not move focus back to page rows if the user focuses search during the pending request",async()=>{
    let resolvePage!:(result:{ok:true;page:DirectoryWindow})=>void;
    const action=vi.fn<DirectoryReadAction>().mockImplementation(()=>new Promise(resolve=>{resolvePage=resolve;}));
    const view=render(<PersonDirectory persons={[]} initialWindow={initial} readWindowAction={action} orgUnits={[]} teams={[]}/>);
    const next=view.getByRole("button",{name:"Weiter"});
    next.focus();fireEvent.click(next);
    await waitFor(()=>expect(action).toHaveBeenCalledOnce());
    const search=view.getByRole("textbox",{name:"Personen suchen"});
    search.focus();
    await act(async()=>resolvePage({ok:true,page:buildDirectoryWindow(rows,{...initialDirectoryFilter(),page:1})}));
    await view.findByText("Seite 2 von 2");
    expect(view.getAllByRole("link")).toHaveLength(15);
    expect(search).toHaveFocus();
  });
  it("clears pending pagination focus when a new search supersedes it",async()=>{
    const action=vi.fn<DirectoryReadAction>().mockImplementation(async input=>({ok:true,page:buildDirectoryWindow(rows,input)}));
    const view=render(<PersonDirectory persons={[]} initialWindow={initial} readWindowAction={action} orgUnits={[]} teams={[]}/>);
    fireEvent.click(view.getByRole("button",{name:"Weiter"}));
    // A new user query before the previous debounce fires must not inherit
    // the page navigation's focus command, even if the input was not focused.
    fireEvent.change(view.getByRole("textbox",{name:"Personen suchen"}),{target:{value:"Fixture 54"}});
    await view.findByText("Fixture 54");
    expect(view.getAllByRole("link")).toHaveLength(1);
    expect(view.getAllByRole("link")[0]).not.toHaveFocus();
    expect(action).toHaveBeenCalledOnce();
    expect(action.mock.calls[0][0].page).toBe(0);
  });
});
