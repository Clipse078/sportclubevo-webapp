// @vitest-environment jsdom
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePermissionAwareRoutePrefetch } from "@/lib/nav/use-permission-aware-route-prefetch";
import { buildAppNavigationModelForUser } from "@/lib/nav/app-navigation-model";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import IntentLink from "../IntentLink";
import { SceBreadcrumbs } from "../SceBreadcrumbs";

const router = vi.hoisted(() => ({ prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: { prefetch: boolean | null }) =>
    <a {...props} data-warm={String(prefetch !== false)} />,
}));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); router.prefetch.mockReset(); });

it("keeps visible links idle until focus and resets on destination changes", () => {
  const view = render(<IntentLink href="/dashboard">Home</IntentLink>);
  const link = view.getByRole("link");
  expect(link.dataset.warm).toBe("false");
  fireEvent.focus(link);
  expect(link.dataset.warm).toBe("true");
  view.rerender(<IntentLink href="/dashboard/account">Account</IntentLink>);
  expect(link.dataset.warm).toBe("false");
});

it("only warms the selected permitted domain and cancels a short visit", () => {
  vi.useFakeTimers();
  const model = buildAppNavigationModelForUser([PERMISSIONS.WEBSITE_MANAGE], "club");
  const domain = model.domains.find(d => d.defaultDestination.href === "/dashboard/website")!;
  const view = renderHook((id: string | null) =>
    usePermissionAwareRoutePrefetch(model, id, null, "/dashboard"), { initialProps: null as string | null });
  vi.advanceTimersByTime(3000);
  view.rerender(domain.id);
  view.rerender("unknown");
  vi.advanceTimersByTime(3000);
  expect(router.prefetch).not.toHaveBeenCalled();
  view.rerender(domain.id);
  vi.advanceTimersByTime(200);
  expect(router.prefetch).toHaveBeenCalledExactlyOnceWith("/dashboard/website", { kind: "auto", onInvalidate: expect.any(Function) });
});

it("ignores passing mouse movements and warms only the settled destination", () => {
  vi.useFakeTimers();
  const { container, unmount } = render(<>{Array.from({ length: 20 }, (_, i) =>
    <IntentLink key={i} href={"/dashboard/" + i}>Link {i}</IntentLink>)}</>);
  const links = container.querySelectorAll("a");
  function enter(link: Element) {
    fireEvent(link, Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType: "mouse" }));
  }
  links.forEach(link => {
    enter(link);
    vi.advanceTimersByTime(20);
    fireEvent.pointerOut(link);
  });
  expect(container.querySelectorAll('[data-warm="true"]')).toHaveLength(0);
  enter(links[19]);
  act(() => vi.advanceTimersByTime(100));
  expect(links[19].dataset.warm).toBe("true");
  enter(links[3]);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("coalesces repeated menu opens but respects expiry, invalidation and permission changes", () => {
  vi.useFakeTimers();
  const model = buildAppNavigationModelForUser([PERMISSIONS.WEBSITE_MANAGE], "club");
  const domain = model.domains.find(d => d.defaultDestination.href === "/dashboard/website")!;
  const view = renderHook(({id, season, nav}) =>
    usePermissionAwareRoutePrefetch(nav, id, season, "/dashboard"),
    {initialProps: {id: "", season: "a", nav: model}});
  function open(season = "a", nav = model) {
    view.rerender({id:"", season, nav});
    view.rerender({id:domain.id, season, nav});
    vi.advanceTimersByTime(160);
  }
  for (let i = 0; i < 10; i++) open();
  expect(router.prefetch).toHaveBeenCalledTimes(1);
  const invalidate = router.prefetch.mock.calls[0][1].onInvalidate;
  open("b");
  expect(router.prefetch.mock.calls[1][0]).toBe("/dashboard/website?season=b");
  invalidate();
  open("b");
  expect(router.prefetch).toHaveBeenCalledTimes(2);
  router.prefetch.mock.calls[1][1].onInvalidate();
  open("b");
  expect(router.prefetch).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(5001);
  open("b");
  expect(router.prefetch).toHaveBeenCalledTimes(4);
  open("b", {...model, domains: []});
  expect(router.prefetch).toHaveBeenCalledTimes(4);
  open("b", {...model});
  expect(router.prefetch).toHaveBeenCalledTimes(5);
});

it("rechecks data saver before the scheduled warmup", () => {
  vi.useFakeTimers();
  const model = buildAppNavigationModelForUser([PERMISSIONS.WEBSITE_MANAGE], "club");
  const domain = model.domains.find(d => d.defaultDestination.href === "/dashboard/website")!;
  renderHook(() => usePermissionAwareRoutePrefetch(model, domain.id, null, "/dashboard"));
  vi.stubGlobal("navigator", {connection:{saveData:true}});
  vi.advanceTimersByTime(160);
  expect(router.prefetch).not.toHaveBeenCalled();
});

it("keeps both responsive ancestor trails idle until the user chooses a link", () => {
  const {container, getByRole} = render(<SceBreadcrumbs items={[
    {label:"Übersicht",href:"/dashboard"},
    {label:"Mitglieder",href:"/dashboard/persons"},
    {label:"Kategorien"},
  ]}/>);
  const links = container.querySelectorAll("a");
  expect(links).toHaveLength(3);
  expect(container.querySelectorAll('[data-warm="true"]')).toHaveLength(0);
  const home = getByRole("link",{name:"Übersicht"});
  fireEvent.focus(home);
  expect(home).toHaveAttribute("href","/dashboard");
  expect(home).toHaveAttribute("data-warm","true");
  expect(container.querySelectorAll('[data-warm="true"]')).toHaveLength(1);
  expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(2);
});
