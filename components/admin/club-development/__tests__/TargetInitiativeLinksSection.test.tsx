// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TargetInitiativeLinksSection from "../../targets/TargetInitiativeLinksSection";

vi.mock("@/components/admin/club-development/ClubDevelopmentInitiativeSearchPicker",()=>({default:()=>null}));
vi.mock("@/components/admin/initiatives/CreateInitiativeContextualCollapsibleCard",()=>({
  default:({contextualLink}:{contextualLink:{onFinished:(data:unknown)=>void}})=>
    <button onClick={()=>contextualLink.onFinished({initiative:{id:"task",title:"Kurs",slug:"kurs"},linkOk:false,linkError:"Offline"})}>Simulate partial success</button>,
}));
afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it("keeps retry available after a network failure and links the existing task exactly once on recovery",async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({links:[]}))
    .mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValueOnce(Response.json({link:{initiativeId:"task",initiative:{slug:"kurs"}}}))
    .mockResolvedValueOnce(Response.json({links:[]}));
  vi.stubGlobal("fetch",request);
  render(<TargetInitiativeLinksSection targetId="goal" targetTitle="Junioren" canManage/>);
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByText("Simulate partial success"));
  const retry=()=>screen.getByRole("button",{name:"Verknüpfung erneut versuchen"});
  await waitFor(()=>expect(retry()).toBeEnabled());
  fireEvent.click(retry());
  await screen.findByText(/Verbindung unterbrochen/);
  await waitFor(()=>expect(retry()).toBeEnabled());
  fireEvent.click(retry());
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(4));
  expect(request.mock.calls.map(([url])=>url)).toEqual(Array(4).fill("/api/club-development/targets/goal/initiative-links"));
  for(const [,options] of request.mock.calls.slice(1,3)){
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({initiativeId:"task"});
  }
});

it("aborts a stale goal read and recovers a failed refresh without issuing writes",async()=>{
  const request=vi.fn().mockImplementationOnce((_u,options)=>new Promise(resolve=>{
    options.signal.addEventListener("abort",()=>resolve(Response.json({links:[]})));
  })).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({links:[]}));
  vi.stubGlobal("fetch",request);
  const ui=render(<TargetInitiativeLinksSection targetId="old" targetTitle="Alt" canManage={false}/>);
  ui.rerender(<TargetInitiativeLinksSection targetId="new" targetTitle="Neu" canManage={false}/>);
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  // A React async transition can render the error before pending becomes false.
  // Wait until the real control is actionable; a click on a disabled button is ignored.
  const retry = await screen.findByRole("button",{name:"Neu laden"});
  await waitFor(()=>expect(retry).toBeEnabled());
  fireEvent.click(retry);
  await waitFor(()=>expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[2][0]).toBe("/api/club-development/targets/new/initiative-links");
  expect(request.mock.calls.every(([,init])=>!init.method)).toBe(true);
  await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
});
