// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {DevelopmentRowTitle,RowTitleScope} from "../DevelopmentRowTitle";
const {refresh,action,request}=vi.hoisted(()=>({refresh:vi.fn(),action:vi.fn(),request:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions",()=>({updateAufgabeTitleAction:action}));
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal("fetch",request)});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks()});
describe("Inline hierarchy titles",()=>{
 it.each([{kind:"ClubStrategy",level:0,label:"Strategie"},{kind:"Target",level:1,label:"Ziel"},{kind:"Task",level:2,label:"Aufgabe"}] as const)("persists $kind only after exact acknowledgement",async ({kind,level,label})=>{
   const onCommitted=vi.fn();
   request.mockResolvedValue({ok:true,json:async()=>kind==="ClubStrategy"?{id:"x",title:"New title"}:{target:{id:"x",title:"New title"}}});
   action.mockResolvedValue({ok:true,taskId:"x",title:"New title"});
   render(<RowTitleScope><DevelopmentRowTitle title="Old title" href="/detail" level={level} edit={{kind,id:"x",onCommitted}}/></RowTitleScope>);
   fireEvent.click(screen.getByRole("button",{name:"Old title · Titel bearbeiten"}));
   fireEvent.change(screen.getByRole("textbox",{name:label+" · Titel bearbeiten"}),{target:{value:"  New title  "}});
   fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
   await waitFor(()=>expect(screen.getByRole("link",{name:"New title"})).toHaveAttribute("href","/detail"));
   if(kind==="Task"){const form=action.mock.calls[0][0] as FormData;expect(form.get("before")).toBe("Old title");expect(form.get("taskId")).toBe("x");expect(form.get("title")).toBe("New title");}
   else expect(request).toHaveBeenCalledWith(kind==="ClubStrategy"?"/api/club-development/club-strategy":"/api/targets/x",expect.objectContaining({method:"PATCH",body:JSON.stringify(kind==="ClubStrategy"?{clubStrategyId:"x",before:"Old title",title:"New title"}:{field:"title",before:"Old title",value:"New title"})}));
   expect(onCommitted).toHaveBeenCalledWith("New title");expect(refresh).toHaveBeenCalledOnce();
 });
 it("holds draft after mismatched acknowledgement and allows cancellation",async()=>{
   request.mockResolvedValue({ok:true,json:async()=>({target:{id:"wrong",title:"New"}})});
   render(<RowTitleScope><DevelopmentRowTitle title="Old" href="/detail" level={1} edit={{kind:"Target",id:"x"}}/></RowTitleScope>);
   fireEvent.click(screen.getByRole("button",{name:"Old · Titel bearbeiten"}));
   fireEvent.change(screen.getByRole("textbox"),{target:{value:"New"}});
   fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
   await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Speicherbestätigung fehlt"));
   expect(screen.getByRole("textbox")).toHaveValue("New");expect(refresh).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole("button",{name:"Abbrechen"}));
   expect(screen.getByRole("link",{name:"Old"})).toBeVisible();
 });
 it("protects dirty edits when switching rows and has no write control for readers",()=>{
   const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
   render(<RowTitleScope><DevelopmentRowTitle title="One" href="/one" level={1} edit={{kind:"Target",id:"a"}}/><DevelopmentRowTitle title="Two" href="/two" level={1} edit={{kind:"Target",id:"b"}}/><DevelopmentRowTitle title="Reader" href="/readonly" level={1}/></RowTitleScope>);
   expect(screen.queryByRole("button",{name:"Reader · Titel bearbeiten"})).toBeNull();
   fireEvent.click(screen.getByRole("button",{name:"One · Titel bearbeiten"}));
   fireEvent.change(screen.getByRole("textbox"),{target:{value:"Draft"}});
   fireEvent.click(screen.getByRole("button",{name:"Two · Titel bearbeiten"}));
   expect(confirm).toHaveBeenCalledOnce();expect(screen.getByRole("textbox")).toHaveValue("Draft");
   fireEvent.keyDown(screen.getByRole("textbox"),{key:"Escape"});
   expect(screen.getByRole("link",{name:"One"})).toBeVisible();expect(request).not.toHaveBeenCalled();
 });
});
