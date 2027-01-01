import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { renderInitialRoute } from "../InitialRouteContent";
import { SCE_INITIAL_RENDER_BUDGET_MS, resolveBeforeInitialRenderDeadline, startInitialRender } from "@/lib/sce/initial-render-budget";

const fallback=<p role="status" aria-busy="true">Modul wird geladen</p>;
afterEach(()=>vi.useRealTimers());

it("renders real content without an unnecessary automatic fallback",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  const started=performance.now();
  const load=vi.fn(async (deadline:number)=>{expect(deadline).toBe(started+SCE_INITIAL_RENDER_BUDGET_MS);return <p>Authorized workspace</p>;});
  const {view,deadline}=startInitialRender(load);
  expect(load).toHaveBeenCalledOnce();
  const rendered=await renderInitialRoute(view,deadline,fallback);
  const html=renderToStaticMarkup(rendered);
  expect(html).toContain("Authorized workspace");
  expect(html).not.toContain("Modul wird geladen");
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps the caller's actual loading surface when the original read is slow",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  let finish!:(value:ReactNode)=>void;
  const view=new Promise<ReactNode>(resolve=>{finish=resolve;});
  const rendered=renderInitialRoute(view,performance.now()+SCE_INITIAL_RENDER_BUDGET_MS,fallback);
  await vi.advanceTimersByTimeAsync(SCE_INITIAL_RENDER_BUDGET_MS);
  const html=renderToStaticMarkup(await rendered);
  expect(html).toContain("Modul wird geladen");
  expect(html).toContain('aria-busy="true"');
  finish(<p>Complete workspace</p>);
  expect(renderToStaticMarkup(await view)).toContain("Complete workspace");
  expect(vi.getTimerCount()).toBe(0);
});

it("propagates an early authorization or read failure without synthesizing content",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  const error=new Error("authorized read failed");
  await expect(renderInitialRoute(Promise.reject(error),performance.now()+100,fallback)).rejects.toBe(error);
  expect(vi.getTimerCount()).toBe(0);
});

it("uses the existing deadline and preserves late rejection for the normal boundary",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  let fail!:(error:Error)=>void;
  const original=new Promise<never>((_,reject)=>{fail=reject;});
  const result=resolveBeforeInitialRenderDeadline(original,performance.now()+20);
  await vi.advanceTimersByTimeAsync(20);
  expect(await result).toEqual({kind:"pending"});
  const error=new Error("late read failure");
  const failure=expect(original).rejects.toBe(error);
  fail(error);
  await failure;
  expect(vi.getTimerCount()).toBe(0);
});
