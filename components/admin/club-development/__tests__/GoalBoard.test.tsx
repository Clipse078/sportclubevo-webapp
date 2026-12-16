// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, waitFor} from "@testing-library/react";
import type {StrategyTargetOverview} from "@/lib/club-development/strategy-overview";
import GoalBoard from "../GoalBoard";

const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("../GoalTracking",()=>({GoalHistory:()=>null,GoalMetrics:()=>null}));
vi.mock("@/components/shared/PeoplePicker",()=>({PeoplePicker:()=>null}));
vi.mock("@/components/shared/PersonAvatar",()=>({PersonAvatar:()=>null}));

afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});
const goal={id:"g",title:"Goal",metrics:[]} as unknown as StrategyTargetOverview;
const task={id:"a",title:"Planung",status:"OPEN",href:"/task/a"};
function open(request:ReturnType<typeof vi.fn>){
 vi.stubGlobal("fetch",request);
 return render(<GoalBoard goal={goal} manage={false} manageMetrics={false} editTasks showTasks detailHref="/goal/g"/>);
}

it("keeps the board open after creation and focuses the new authorized task",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[]}))
  .mockResolvedValueOnce(Response.json({task:{id:task.id}}))
  .mockResolvedValueOnce(Response.json({tasks:[task]}));
 const ui=open(request);
 await ui.findByText("0 von 0 erledigt");
 fireEvent.click(ui.getByTestId("create-target-task-contextual-toggle"));
 const title=ui.getByLabelText("Titel");
 fireEvent.change(title,{target:{value:" Planung "}});
 fireEvent.submit(title.closest("form")!);
 const link=await ui.findByRole("link",{name:"Planung"});
 await waitFor(()=>expect(document.activeElement).toBe(link));
 expect(ui.getByText("0 von 1 erledigt")).toBeTruthy();
 expect(request.mock.calls.map(([,init])=>init.method??"GET")).toEqual(["GET","POST","GET"]);
 expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({title:"Planung"});
 expect(refresh).toHaveBeenCalledTimes(1);
});

it("recovers the actual status on conflict without replaying a move",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[task]}))
   .mockResolvedValueOnce(Response.json({error:"Aktualisiert"},{status:409}))
   .mockResolvedValueOnce(Response.json({tasks:[{...task,status:"DONE"}]}));
 const ui=open(request);
 fireEvent.change(await ui.findByRole("combobox"),{target:{value:"WAITING"}});
 await ui.findByText("1 von 1 erledigt");
 expect(ui.getByRole("alert").textContent).toBe("Aktualisiert");
 expect(request.mock.calls.map(([,init])=>init.method??"GET")).toEqual(["GET","PATCH","GET"]);
});

it("preserves the draft if the create request fails",async()=>{
 const ui=open(vi.fn().mockResolvedValueOnce(Response.json({tasks:[]}))
   .mockResolvedValueOnce(Response.json({error:"Nicht gespeichert"},{status:400})));
 await ui.findByText("0 von 0 erledigt");
 fireEvent.click(ui.getByTestId("create-target-task-contextual-toggle"));
 const title=ui.getByLabelText("Titel") as HTMLInputElement;
 fireEvent.change(title,{target:{value:"Test"}});
 fireEvent.submit(title.closest("form")!);
 expect((await ui.findByRole("alert")).textContent).toBe("Nicht gespeichert");
 expect(title.value).toBe("Test");
 expect(refresh).not.toHaveBeenCalled();
});
