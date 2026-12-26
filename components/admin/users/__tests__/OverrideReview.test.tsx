// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRolePreview } from "../people-access/useRolePreview";
import { useOverrideReview } from "../people-access/useOverrideReview";

const first = "1".repeat(64);
const second = "2".repeat(64);
const grant = { "teams.view": "ALLOW" } as const;
const review = () => Response.json({ revision: first, overrides: [{ permissionKey: "teams.view", effect: "ALLOW" }] });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("locks on failed read and retries without converting the failure to an empty replacement", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({}, { status: 403 })).mockResolvedValueOnce(review());
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useOverrideReview("one"));
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.ready).toBe(false);
  await act(async () => result.current.save({}));
  expect(fetcher).toHaveBeenCalledTimes(1);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.draft).toEqual(grant);
});

it("keeps confirmed rights on conflict and rejects a concurrent double save", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(review()).mockResolvedValueOnce(Response.json({}, { status: 409 }));
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useOverrideReview("one"));
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => { await Promise.all([result.current.save({}), result.current.save({})]); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ revision: first, overrides: [] });
  expect(result.current.error).toContain("geändert");
  expect(result.current.draft).toEqual(grant);
  expect(result.current.ready).toBe(false);
});

it("submits the last confirmed revision and clears state when switching members", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(review())
    .mockResolvedValueOnce(Response.json({ success: true, revision: second }))
    .mockResolvedValueOnce(Response.json({ success: true, revision: first }))
    .mockResolvedValueOnce(Response.json({}, { status: 404 }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook((id: string) => useOverrideReview(id), { initialProps: "one" });
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => result.current.save({}));
  expect(result.current.draft).toEqual({});
  await act(async () => result.current.save(grant));
  expect(JSON.parse(fetcher.mock.calls[2][1].body).revision).toBe(second);
  rerender("two");
  expect(result.current.draft).toEqual({});
  await waitFor(() => expect(result.current.error).toBeTruthy());
});

it("ignores a previous account response even when the transport ignores abort", async () => {
  const late = Promise.withResolvers<Response>();
  const fetcher = vi.fn().mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(Response.json({ revision: second, overrides: [] }));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook((id: string) => useOverrideReview(id), { initialProps: "one" });
  rerender("two");
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => late.resolve(review()));
  expect(result.current.draft).toEqual({});
  expect(result.current.ready).toBe(true);
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
});

it("requires a new review when reopening the same drawer", async () => {
  const waiting = Promise.withResolvers<Response>();
  const fetcher = vi.fn().mockResolvedValueOnce(review()).mockReturnValueOnce(waiting.promise);
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(({ id }: { id?: string }) => useOverrideReview(id),
    { initialProps: { id: "one" } as { id?: string } });
  await waitFor(() => expect(result.current.ready).toBe(true));
  rerender({});
  rerender({ id: "one" });
  expect(result.current.ready).toBe(false);
  expect(result.current.draft).toEqual({});
  await act(async () => waiting.resolve(Response.json({ revision: second, overrides: [] })));
  expect(result.current.ready).toBe(true);
});

it("clears inherited rights while a different person or role set is loading", async () => {
  const first = { summary: [], permissionKeys: ["teams.view"], roleNamesByKey: { "teams.view": ["A"] } };
  const deferred = Promise.withResolvers<Response>();
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(first)).mockReturnValueOnce(deferred.promise)
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json(first));
  vi.stubGlobal("fetch", fetcher);
  const { result, rerender } = renderHook(user => useRolePreview(user), {
    initialProps: { userId: "first", roles: [{ id: "a" }] },
  });
  await waitFor(() => expect(result.current.ready).toBe(true));
  rerender({ userId: "second", roles: [{ id: "a" }] });
  expect(result.current.permissionKeys).toEqual([]);
  expect(result.current.ready).toBe(false);
  rerender({ userId: "second", roles: [{ id: "b" }] });
  await waitFor(() => expect(result.current.error).toBeTruthy());
  await act(async () => deferred.resolve(Response.json(first)));
  expect(result.current.roleNamesByKey).toEqual({});
  expect(result.current.ready).toBe(false);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(JSON.parse(fetcher.mock.calls[3][1].body)).toEqual({ roleIds: ["b"] });
});
