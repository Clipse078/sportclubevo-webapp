// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import NotificationCenterClient from "../NotificationCenterClient";
import NotificationBell from "../NotificationBell";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
const follow = vi.hoisted(() => vi.fn());
vi.mock("@/app/(admin)/dashboard/notifications/actions", () => ({ setNotificationTaskFollowingAction: follow }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/ui/Popover", () => ({
  PopoverContent: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? children : null,
}));

const item = {
  id: "one", type: "TASK_ASSIGNED", category: "TASK", title: "Spielplan", body: "Bitte prüfen",
  href: "/dashboard/aufgaben", unread: true, createdAt: "2026-12-12T08:00:00Z",
  readAt: null, entityId: null, entityType: null,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("shows errors and updates the bell only after the read state persists", async () => {
  let unreadCount = 1;
  const request = vi.fn(async (url: string) => {
    if (url.endsWith("/summary?view=badge")) return Response.json({ unreadCount, latest: [] });
    if (url.endsWith("/summary")) return Response.json({ unreadCount, latest: [item] });
    if (url.endsWith("/read")) return new Response(null, { status: 503 });
    unreadCount = 0;
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", request);
  render(<>
    <NotificationBell />
    <NotificationCenterClient filter="UNREAD" items={[item]} page={1} pageCount={1} totalCount={1} unreadCount={1} />
  </>);
  await screen.findByRole("button", { name: /1 ungelesen/ });
  fireEvent.click(screen.getByRole("button", { name: /Als gelesen · Spielplan/ }));
  await screen.findByRole("alert");
  expect(router.refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Alle als gelesen markieren" }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
  await screen.findByRole("button", { name: "Benachrichtigungen" });
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the destination reachable when marking an alert read fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/summary?view=badge")) return Response.json({ unreadCount: 1, latest: [] });
    if (url.endsWith("/summary")) return Response.json({ unreadCount: 1, latest: [item] });
    throw new Error("offline");
  }));
  render(<NotificationBell />);
  fireEvent.click(await screen.findByRole("button", { name: /1 ungelesen/ }));
  fireEvent.click(await screen.findByText("Spielplan"));
  expect(router.push).toHaveBeenCalledWith(item.href);
  fireEvent.click(screen.getByRole("button", { name: /1 ungelesen/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Lesestatus");
});

it("returns to the previous unread page after clearing its last item", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
  render(<NotificationCenterClient filter="UNREAD" items={[item]} page={3} pageCount={3} totalCount={41} unreadCount={30} />);
  fireEvent.click(screen.getByRole("button", { name: /Als gelesen · Spielplan/ }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard/notifications?view=unread&page=2"));
});

it("lets the user opt into focused tab refresh without writing a delivery preference", async () => {
  const fetcher = vi.fn(async () => Response.json({ unreadCount: 2, latest: [] }));
  vi.stubGlobal("fetch", fetcher);
  render(<NotificationBell />);
  fireEvent.click(await screen.findByRole("button", { name: /2 ungelesen/ }));
  const toggle = await screen.findByRole("switch", { name: /In diesem Tab/ });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-checked", "true");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-checked", "false");
  for (const args of fetcher.mock.calls as unknown as [string, RequestInit][]) {
    expect(args[0]).toMatch(/^\/api\/notifications\/summary/);
    expect(args[1]?.method ?? "GET").toBe("GET");
  }
});

it("offers the assignment and mention views and preserves the latter across pages", () => {
  render(<NotificationCenterClient filter="MENTIONS" items={[]} page={2} pageCount={3} totalCount={41} unreadCount={30} />);
  expect(screen.getByRole("link", { name: "Mir zugewiesen" })).toHaveAttribute("href", "/dashboard/notifications?view=assigned");
  expect(screen.getByRole("link", { name: "Erwähnungen" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Weiter" })).toHaveAttribute("href", "/dashboard/notifications?view=mentions&page=3");
  expect(screen.getByRole("link", { name: "Zurück" })).toHaveAttribute("href", "/dashboard/notifications?view=mentions&page=1");
  expect(screen.getByText("Keine Erwähnungen vorhanden.")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("30 ungelesen in dieser Ansicht");
});

it("persists snooze and offers restoration in the later view", async () => {
  const request = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", request);
  const { rerender } = render(<NotificationCenterClient filter="ALL" items={[item]} page={1} pageCount={1} totalCount={1} unreadCount={1} />);
  fireEvent.click(screen.getByText("Später", { selector: "summary" }));
  fireEvent.click(screen.getByRole("button", { name: "1 Stunde · Spielplan" }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledWith("/api/notifications/one/snooze", expect.objectContaining({ method: "PATCH", body: '{"duration":"hour"}' }));
  rerender(<NotificationCenterClient filter="LATER" items={[{...item, snoozedUntil: "2026-12-30T12:00:00Z"}]} page={1} pageCount={1} totalCount={1} unreadCount={1} />);
  fireEvent.click(screen.getByRole("button", { name: "Jetzt anzeigen · Spielplan" }));
  await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(2));
  expect(request).toHaveBeenLastCalledWith("/api/notifications/one/snooze", expect.objectContaining({ body: '{"duration":"clear"}' }));
});

it("shows the server-confirmed read state immediately and does not apply it over a newer authoritative row", async () => {
  const original = {...item, updatedAt: "2026-12-12T08:00:00Z"};
  const version = "2026-12-30T12:00:00.000Z";
  const request = vi.fn(async (_url: string, options: RequestInit) => {
    const read = JSON.parse(String(options.body)).read;
    return Response.json({ ok: true, readAt: read ? version : null, updatedAt: version });
  });
  vi.stubGlobal("fetch", request);
  const { rerender } = render(<NotificationCenterClient filter="ALL" items={[original]} page={1} pageCount={1} totalCount={1} unreadCount={1} />);
  fireEvent.click(screen.getByRole("button", {name:"Als gelesen · Spielplan"}));
  await screen.findByRole("button", {name:"Als ungelesen · Spielplan"});
  expect(request).toHaveBeenCalledWith("/api/notifications/one/read", expect.objectContaining({body: JSON.stringify({read:true})}));
  expect(screen.getByRole("status")).toHaveTextContent("0 ungelesen");
  expect(router.refresh).toHaveBeenCalledOnce();
  rerender(<NotificationCenterClient filter="ALL" items={[{...original}]} page={1} pageCount={1} totalCount={1} unreadCount={1} />);
  expect(screen.getByRole("button", {name:"Als ungelesen · Spielplan"})).toBeVisible();
  rerender(<NotificationCenterClient filter="ALL" items={[{...original, updatedAt:"2026-12-30T12:01:00.000Z"}]} page={1} pageCount={1} totalCount={1} unreadCount={1} />);
  expect(screen.getByRole("button", {name:"Als gelesen · Spielplan"})).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("1 ungelesen");
});


it("sends read=false when marking a read item unread, and updates the visible count", async () => {
  const version = "2026-12-30T12:00:00.000Z";
  const readItem = {...item, unread:false, readAt:item.createdAt, updatedAt:item.createdAt};
  const request = vi.fn(async (_url:string, options:RequestInit) => Response.json({ok:true, readAt:JSON.parse(String(options.body)).read ? version : null, updatedAt:version}));
  vi.stubGlobal("fetch", request);
  render(<NotificationCenterClient filter="ALL" items={[readItem]} page={1} pageCount={1} totalCount={1} unreadCount={0} />);
  fireEvent.click(screen.getByRole("button", {name:"Als ungelesen · Spielplan"}));
  await screen.findByRole("button", {name:"Als gelesen · Spielplan"});
  expect(request).toHaveBeenCalledWith("/api/notifications/one/read", expect.objectContaining({body: JSON.stringify({read:false})}));
  expect(screen.getByRole("status")).toHaveTextContent("1 ungelesen");
});


it("follows and unfollows the existing task separately from read state", async () => {
  const task = {...item, entityType:"TASK", entityId:"t1", taskFollowing:false};
  const second = {...task,id:"two",title:"Zweite Meldung"};
  follow.mockResolvedValueOnce({ok:true,taskId:"t1",isFollowing:true}).mockResolvedValueOnce({ok:true,taskId:"t1",isFollowing:false});
  const fetcher = vi.fn();
  vi.stubGlobal("fetch",fetcher);
  render(<NotificationCenterClient filter="ALL" items={[task,second,{...item,id:"three",title:"Andere Meldung"}]} page={1} pageCount={1} totalCount={3} unreadCount={3}/>);
  fireEvent.click(screen.getByRole("button",{name:"Aufgabe folgen · Spielplan"}));
  await screen.findByRole("button",{name:"Aufgabe nicht mehr folgen · Zweite Meldung"});
  expect(follow).toHaveBeenCalledWith("one",true);
  expect(screen.getByRole("status")).toHaveTextContent("3 ungelesen");
  fireEvent.click(screen.getByRole("button",{name:"Aufgabe nicht mehr folgen · Zweite Meldung"}));
  await screen.findByRole("button",{name:"Aufgabe folgen · Zweite Meldung"});
  expect(follow).toHaveBeenLastCalledWith("two",false);
  expect(fetcher).not.toHaveBeenCalled();
});
it("keeps the subscription unchanged when denied", async () => {
  follow.mockResolvedValueOnce({ok:false});
  render(<NotificationCenterClient filter="ALL" items={[{...item,entityType:"TASK",entityId:"t1",taskFollowing:false}]} page={1} pageCount={1} totalCount={1} unreadCount={1}/>);
  fireEvent.click(screen.getByRole("button",{name:"Aufgabe folgen · Spielplan"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Aufgabenabo konnte nicht gespeichert werden");
  expect(screen.getByRole("button",{name:"Aufgabe folgen · Spielplan"})).toHaveAttribute("aria-pressed","false");
});

it("loads only the badge while closed and keeps the deferred panel reachable on explicit intent", async () => {
  const request = vi.fn(async (url: string) => {
    if (url.endsWith("/summary?view=badge")) return Response.json({ unreadCount: 1, latest: [] });
    if (url.endsWith("/summary")) return Response.json({ unreadCount: 1, latest: [item] });
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", request);
  render(<NotificationBell />);
  const bell = await screen.findByRole("button", { name: /1 ungelesen/ });
  expect(request).toHaveBeenCalledWith("/api/notifications/summary?view=badge", { cache: "no-store" });
  expect(request.mock.calls.every(([url]) => url === "/api/notifications/summary?view=badge")).toBe(true);
  expect(screen.queryByText("Spielplan")).toBeNull();
  fireEvent.click(bell);
  expect(await screen.findByText("Spielplan")).toBeVisible();
  expect(request).toHaveBeenCalledWith("/api/notifications/summary", { cache: "no-store" });
  expect(screen.getByRole("switch", { name: /In diesem Tab/ })).toBeVisible();
  expect(screen.getByRole("link", { name: "Alle Benachrichtigungen" })).toHaveAttribute("href", "/dashboard/notifications");
  fireEvent.click(bell);
  await waitFor(() => expect(screen.queryByText("Spielplan")).toBeNull());
});
