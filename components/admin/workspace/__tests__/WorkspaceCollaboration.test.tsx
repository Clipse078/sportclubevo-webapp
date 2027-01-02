// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useWorkspaceFavorites, useWorkspaceRecentList } from "../useWorkspaceCollaboration";
import { WorkspaceCollaborationProvider } from "../WorkspaceCollaborationProvider";
import { WorkspaceFavoriteToggle } from "../WorkspaceFavoriteToggle";
vi.mock("next-intl",()=>({useTranslations:()=> (key:string)=>key}));

const scope = { tenantId: "synthetic-a", actorUserId: "synthetic-user" };
const item = (name: string) => ({ resourceType: "DOCUMENT", resourceId: "doc", name, lifecycle: "ACTIVE", parentFolderName: null });
function response(key: string, value: unknown) { return new Response(JSON.stringify({ [key]: value }), { status: 200 }); }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("ignores an older response after a new scope/read and clears private names when revalidating", async () => {
  let older!: (value: Response) => void;
  let newer!: (value: Response) => void;
  const fetcher = vi.fn()
    .mockResolvedValueOnce(response("favorites", [item("Current")]))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { older = resolve; }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { newer = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  const view = renderHook(() => useWorkspaceFavorites(scope));
  await waitFor(() => expect(view.result.current.favorites[0]?.name).toBe("Current"));
  act(() => { void view.result.current.reload(); });
  expect(view.result.current.favorites).toEqual([]);
  act(() => { void view.result.current.reload(); });
  expect(fetcher.mock.calls[1][1].signal.aborted).toBe(true);
  expect(fetcher.mock.calls[2][1]).toMatchObject({ cache: "no-store", headers: { "x-sce-workspace-tenant": scope.tenantId, "x-sce-workspace-actor": scope.actorUserId } });
  await act(async () => { newer(response("favorites", [item("New") ])); });
  await act(async () => { older(response("favorites", [item("Stale private")])); });
  expect(view.result.current.favorites.map(x => x.name)).toEqual(["New"]);
});
it("deduplicates a rapid favorite toggle and reconciles the canonical response", async () => {
  let finish!: (value: Response) => void;
  const fetcher = vi.fn().mockResolvedValueOnce(response("favorites", [item("Present")]))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(response("favorites", []));
  vi.stubGlobal("fetch", fetcher);
  const view = renderHook(() => useWorkspaceFavorites(scope));
  await waitFor(() => expect(view.result.current.isFavorite("DOCUMENT", "doc")).toBe(true));
  act(() => {
    void view.result.current.toggleFavorite("DOCUMENT", "doc");
    void view.result.current.toggleFavorite("DOCUMENT", "doc");
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(view.result.current.isPending("DOCUMENT", "doc")).toBe(true);
  await act(async () => { finish(new Response("{}", { status: 200 })); });
  expect(view.result.current.isFavorite("DOCUMENT", "doc")).toBe(false);
  expect(fetcher.mock.calls[1][1]).toMatchObject({ method: "POST", cache: "no-store" });
});
it("does not load recent metadata in browse mode; fresh read when opening recents, revoked result clears rows", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(response("recent", [item("Recent")]))
    .mockResolvedValueOnce(new Response("{}", { status: 403 }));
  vi.stubGlobal("fetch", fetcher);
  const view = renderHook(({ enabled }) => useWorkspaceRecentList(scope, enabled), { initialProps: { enabled: false } });
  expect(fetcher).not.toHaveBeenCalled();
  view.rerender({ enabled: true });
  await waitFor(() => expect(view.result.current.recent[0]?.name).toBe("Recent"));
  await act(async () => { await view.result.current.reload(); });
  expect(view.result.current.recent).toEqual([]);
  expect(view.result.current.error).toBe("load_failed");
});


it("keeps a refreshing favorite visible, explicitly disabled, then restores its confirmed pressed state", async () => {
  let finish!: (value: Response) => void;
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetcher);
  render(<WorkspaceCollaborationProvider scope={scope}><WorkspaceFavoriteToggle resourceType="DOCUMENT" resourceId="doc" /></WorkspaceCollaborationProvider>);
  const button=screen.getByRole("button",{name:"add"}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.className).not.toContain("disabled:opacity");
  expect(button.className).toContain("disabled:cursor-not-allowed");
  await act(async()=>{finish(response("favorites",[item("Visible")]));});
  await waitFor(()=>expect(button.disabled).toBe(false));
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(button.getAttribute("aria-label")).toBe("remove");
});
