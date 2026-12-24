// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {InlineAdd,DeleteRow} from "../DevelopmentRowActions";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
const request=vi.fn();
beforeEach(()=>{
  vi.stubGlobal("fetch",request);
  HTMLDialogElement.prototype.showModal=function(){this.open=true};
  HTMLDialogElement.prototype.close=function(){this.open=false};
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();request.mockReset()});
it.each(["Strategie","Ziel","Aufgabe"] as const)("creates %s in place and keeps the correct context",async kind=>{
  request.mockResolvedValue({ok:true,json:async()=>({id:"s",target:{id:"g"},task:{id:"t"}})});
  render(<InlineAdd kind={kind} parent={kind==="Strategie"?undefined:"parent"}/>);
  fireEvent.click(screen.getByText(kind+" hinzufügen"));
  const input=screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(input,{target:{value:"  Beispiel  "}});
  fireEvent.submit(input.closest("form")!);
  await waitFor(()=>expect(input.value).toBe(""));
  expect(request).toHaveBeenCalledTimes(1);
  const [path,options]=request.mock.calls[0]!;
  expect(JSON.parse(options.body)).toEqual(kind==="Strategie"?{title:"Beispiel",scopeClubWide:true,orgUnitIds:[]}:
    kind==="Ziel"?{title:"Beispiel",strategyId:"parent"}:{title:"Beispiel"});
  if(kind==="Aufgabe")expect(path).toBe("/api/club-development/targets/parent/tasks");
  fireEvent.keyDown(input,{key:"Escape"});
  expect(screen.queryByRole("textbox")).toBeNull();
});
it.each(["Strategie","Ziel","Aufgabe"] as const)("only confirms %s after explicit second action",async kind=>{
  request.mockResolvedValue({ok:true,json:async()=>({impact:{metrics:2,dataPoints:1},requiresConfirmation:true,revision:"v1"})});
  render(<DeleteRow kind={kind} title="Test" id="item"/>);
  fireEvent.click(screen.getByLabelText(kind+" löschen · Test"));
  const confirm=await screen.findByText(kind+" löschen");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]![0].searchParams.has("confirm")).toBe(false);
  fireEvent.click(confirm);
  expect(request.mock.calls[1]![0].searchParams.get("confirm")).toBe("true");
  if(kind==="Strategie")expect(request.mock.calls[1]![0].searchParams.get("revision")).toBe("v1");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
});
it("does not offer confirmation for blocked tasks",async()=>{
  request.mockResolvedValue({ok:false,json:async()=>({error:"Unteraufgaben vorhanden"})});
  render(<DeleteRow kind="Aufgabe" title="Test" id="blocked"/>);
  fireEvent.click(screen.getByLabelText("Aufgabe löschen · Test"));
  expect((await screen.findByRole("alert")).textContent).toContain("Unteraufgaben");
  expect(screen.queryByText("Aufgabe löschen")).toBeNull();
});
