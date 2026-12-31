/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { PlayerAttendanceHistoryEntry, PlayerAttendanceSummary } from "@/lib/attendance/types";
import TeamAttendancePlayerDrawer from "../TeamAttendancePlayerDrawer";

vi.mock("@/components/ui/Sheet", () => ({
  Sheet: ({ open, title, children }: {open:boolean; title:string; children:ReactNode}) =>
    open ? <section aria-label={title}>{children}</section> : null,
}));

const player = (id:string):PlayerAttendanceSummary => ({
  personId:id, displayName:`Synthetic player ${id}`, shirtNumber:null, eventCount:1,
  counts:{open:0,present:1,absent:0,excused:0,injured:0}, percentage:1, percentageLabel:"100%",
});
const entry = (id:string):PlayerAttendanceHistoryEntry => ({
  id, date:"2026-12-31", eventKind:"TRAINING", eventKindLabel:"Training",
  eventTitle:`Training ${id}`, status:"PRESENT", statusLabel:"Anwesend", note:`Private note ${id}`,
});
function deferredRequests() {
  const calls:{url:string; signal:AbortSignal | null | undefined; resolve:(response:Response)=>void}[]=[];
  vi.stubGlobal("fetch", vi.fn((url:string, options:RequestInit) => new Promise<Response>(resolve=>{
    calls.push({url,signal:options.signal,resolve});
  })));
  return calls;
}
const response=(history:PlayerAttendanceHistoryEntry[])=>({
  ok:true,json:async()=>({history}),
}) as Response;
const drawer=(personId:string,open=true,teamSeasonId="s1")=><TeamAttendancePlayerDrawer open={open}
  onClose={()=>{}} teamId="t1" teamSeasonId={teamSeasonId} player={player(personId)} />;
afterEach(()=>vi.unstubAllGlobals());

describe("player attendance disclosure isolation",()=>{
  it("never shows the previous person's notes during a new request or after a late response",async()=>{
    const calls=deferredRequests();
    const {rerender}=render(drawer("a"));
    expect(calls[0].url).toContain("/t1/team-seasons/s1/attendance/players/a");
    await act(async()=>calls[0].resolve(response([entry("a")])));
    expect(screen.getByText("Private note a")).toBeVisible();
    rerender(drawer("b"));
    expect(screen.queryByText("Private note a")).not.toBeInTheDocument();
    expect(screen.getByText("Lade Verlauf…")).toBeVisible();
    expect(calls[0].signal?.aborted).toBe(true);
    rerender(drawer("c"));
    expect(calls[1].signal?.aborted).toBe(true);
    await act(async()=>calls[1].resolve(response([entry("b")])));
    expect(screen.queryByText("Private note b")).not.toBeInTheDocument();
    await act(async()=>calls[2].resolve(response([entry("c")])));
    expect(screen.getByText("Private note c")).toBeVisible();
    rerender(drawer("c",true,"s2"));
    expect(screen.queryByText("Private note c")).not.toBeInTheDocument();
    expect(calls[3].url).toContain("/team-seasons/s2/");
    rerender(drawer("c",false,"s2"));
    expect(calls[3].signal?.aborted).toBe(true);
    await act(async()=>calls[3].resolve(response([entry("old-season")])));
    rerender(drawer("c",true,"s2"));
    expect(screen.queryByText("Private note old-season")).not.toBeInTheDocument();
    expect(screen.getByText("Lade Verlauf…")).toBeVisible();
  });
  it("distinguishes a failed or unauthorized request from an empty attendance history",async()=>{
    const calls=deferredRequests();
    const {rerender}=render(drawer("a"));
    await act(async()=>calls[0].resolve({ok:false,status:403} as Response));
    expect(screen.getByRole("alert")).toHaveTextContent("Verlauf konnte nicht geladen werden.");
    expect(screen.queryByText("Noch keine Anwesenheit erfasst.")).not.toBeInTheDocument();
    rerender(drawer("b"));
    await act(async()=>calls[1].resolve(response([])));
    expect(screen.getByText("Noch keine Anwesenheit erfasst.")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
