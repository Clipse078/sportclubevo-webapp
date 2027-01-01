import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { renderPersonalDashboardRoute } from "../PersonalDashboardRouteContent";
import { SCE_INITIAL_RENDER_BUDGET_MS, resolveBeforeInitialRenderDeadline } from "@/lib/sce/initial-render-budget";

vi.mock("@/components/sce/route-loading/SceModuleRouteLoading",()=>({
  SceModuleRouteLoading: ({module}:{module:string}) => <div aria-busy="true" data-testid={"route-loading-"+module}>Dashboard wird geladen</div>,
}));
afterEach(()=>vi.useRealTimers());

it("uses the real resolved view directly, without a loading placeholder", async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  const deadline=performance.now()+SCE_INITIAL_RENDER_BUDGET_MS;
  const rendered=await renderPersonalDashboardRoute(Promise.resolve(<p>Prepared workspace</p>),deadline);
  const html=renderToStaticMarkup(rendered);
  expect(html).toContain("Prepared workspace");
  expect(html).not.toContain("route-loading-dashboard");
  expect(vi.getTimerCount()).toBe(0);
});

it("renders the same accessible dashboard skeleton for a genuinely slow read; no view is discarded",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  let finish!:(value:ReactNode)=>void;
  const view=new Promise<ReactNode>(resolve=>{finish=resolve;});
  const route=renderPersonalDashboardRoute(view,performance.now()+SCE_INITIAL_RENDER_BUDGET_MS);
  await vi.advanceTimersByTimeAsync(SCE_INITIAL_RENDER_BUDGET_MS);
  const rendered=await route;
  expect(renderToStaticMarkup(rendered)).toContain('data-testid="route-loading-dashboard"');
  finish(<p>Complete workspace</p>);
  expect(renderToStaticMarkup(await view)).toContain("Complete workspace");
  expect(vi.getTimerCount()).toBe(0);
});

it("preserves early errors instead of converting them into allowed or empty content",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  const error=new Error("authorized read failed");
  await expect(renderPersonalDashboardRoute(Promise.reject(error),performance.now()+100)).rejects.toBe(error);
  expect(vi.getTimerCount()).toBe(0);
});

it("never extends the shared deadline and leaves a late failure available to the normal boundary",async()=>{
  vi.useFakeTimers({toFake:["setTimeout","clearTimeout","performance"]});
  let fail!:(error:Error)=>void;
  const original=new Promise<never>((_,reject)=>{fail=reject;});
  const deadline=performance.now()+20;
  const result=resolveBeforeInitialRenderDeadline(original,deadline);
  await vi.advanceTimersByTimeAsync(20);
  expect(await result).toEqual({kind:"pending"});
  const error=new Error("late read failure");
  const failure=expect(original).rejects.toBe(error);
  fail(error);
  await failure;
  expect(vi.getTimerCount()).toBe(0);
});
