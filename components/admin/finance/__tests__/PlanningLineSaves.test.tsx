// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePlanningLineSaves } from "../usePlanningLineSaves";

afterEach(cleanup);
it("keeps newer edits dirty after stale saves and recovers from a rejected write", async () => {
  const {result} = renderHook(usePlanningLineSaves);
  let finish!: () => void;
  const waiting = new Promise<void>(resolve => {finish = resolve;});
  const first = vi.fn(async () => {
    await waiting;
    return {ok:true as const};
  });
  act(() => {
    result.current.edit("income");
    result.current.save("income", first, "failed");
  });
  await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
  act(() => { result.current.edit("income"); finish(); });
  await waitFor(() => expect(result.current.inFlightSaveCount).toBe(0));
  expect(result.current.dirtyAccountCount).toBe(1);
  act(() => result.current.save("income", async () => {throw Error();}, "offline"));
  await waitFor(() => expect(result.current.lineErrors.income).toBe("offline"));
  expect(await result.current.readyForApproval()).toBe(false);
  act(() => result.current.save("income", async () => ({ok:true}), "failed"));
  await waitFor(() => expect(result.current.dirtyAccountCount).toBe(0));
  expect(result.current.lineErrors).toEqual({});
  expect(await result.current.readyForApproval()).toBe(true);
});

it("does not save an unchanged field on focus loss", async () => {
  const {result} = renderHook(usePlanningLineSaves);
  const write = vi.fn();
  act(() => result.current.save("expense",write,"failed"));
  expect(write).not.toHaveBeenCalled();
  expect(await result.current.readyForApproval()).toBe(true);
});
