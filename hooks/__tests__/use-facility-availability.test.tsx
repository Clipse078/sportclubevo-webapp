// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useFacilityAvailability } from "../use-facility-availability";

afterEach(()=>vi.unstubAllGlobals());

it("never displays availability for a previous time range, plan or reactivated request",async()=>{
  const reads:Array<{href:string;signal:AbortSignal;resolve(value:Response):void}>=[];
  vi.stubGlobal("fetch",vi.fn((href:string,options:RequestInit)=>new Promise<Response>(resolve=>{
    if(!options.signal)throw Error("Expected cancellable availability request");
    reads.push({href,signal:options.signal,resolve});
  })));
  const response=(resourceId:string,status:"FREE"|"OCCUPIED")=>new Response(JSON.stringify({
    availability:[{resourceId,resourceCode:resourceId,status}],
  }),{status:200,headers:{"content-type":"application/json"}});
  const initial={enabled:true,startAt:"2026-12-31T10:00:00Z",weekplannerPlanId:"a"};
  const {result,rerender,unmount}=renderHook(props=>useFacilityAvailability(props),{initialProps:initial});
  expect(reads).toHaveLength(2);
  expect(result.current.isLoading).toBe(true);
  await act(async()=>{reads[0].resolve(response("pitch","FREE"));reads[1].resolve(response("room","FREE"))});
  await waitFor(()=>expect(result.current.pitchAvailability.get("pitch")?.status).toBe("FREE"));
  rerender({...initial,weekplannerPlanId:"b"});
  expect(result.current.pitchAvailability.size).toBe(0);
  expect(result.current.dressingRoomAvailability.size).toBe(0);
  expect(result.current.isLoading).toBe(true);
  expect(reads).toHaveLength(4);
  expect(reads.slice(0,2).every(read=>read.signal.aborted)).toBe(true);
  rerender({...initial,startAt:"2026-12-31T12:00:00Z"});
  expect(reads).toHaveLength(6);
  expect(reads.slice(2,4).every(read=>read.signal.aborted)).toBe(true);
  await act(async()=>{reads[2].resolve(response("stale","FREE"));reads[3].resolve(response("stale","FREE"))});
  expect(result.current.pitchAvailability.size).toBe(0);
  expect(result.current.isLoading).toBe(true);
  await act(async()=>{reads[4].resolve(response("pitch","OCCUPIED"));reads[5].resolve(response("room","FREE"))});
  await waitFor(()=>expect(result.current.pitchAvailability.get("pitch")?.status).toBe("OCCUPIED"));
  rerender({...initial,enabled:false,startAt:"2026-12-31T12:00:00Z"});
  expect(result.current.isLoading).toBe(false);
  expect(result.current.pitchAvailability.size).toBe(0);
  rerender({...initial,startAt:"2026-12-31T12:00:00Z"});
  expect(reads).toHaveLength(8);
  expect(result.current.pitchAvailability.size).toBe(0);
  expect(result.current.isLoading).toBe(true);
  unmount();
  expect(reads.slice(6).every(read=>read.signal.aborted)).toBe(true);
});
