// @vitest-environment jsdom
/**
 * SCE-COMM-EVO-01 — Ansicht / INBOX-02 layout preference defects.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  defaultListSplitPercentForLayout,
  defaultInboxWorkspacePreference,
} from "@/lib/communication/inbox/inbox-workspace-preferences";
import { useCommunicationInboxWorkspacePreferences } from "@/components/admin/communication/inbox/useCommunicationInboxWorkspacePreferences";

describe("SCE-COMM-EVO-01 inbox Ansicht defects", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("localStorage", { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  });

  it("product contract: switching layout preset applies that layout default split", () => {
    const { result } = renderHook(() => useCommunicationInboxWorkspacePreferences());

    act(() => {
      result.current.setLayout("READING_LARGE");
    });

    expect(result.current.preference.layout).toBe("READING_LARGE");
    expect(result.current.preference.listSplitPercent).toBe(
      defaultListSplitPercentForLayout("READING_LARGE"),
    );
  });

  it("product contract: stale initial GET must not overwrite a newer local layout choice", async () => {
    let resolveGet: ((value: Response) => void) | undefined;
    const getPromise = new Promise<Response>((resolve) => {
      resolveGet = resolve;
    });

    vi.mocked(fetch).mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes("/api/communication/inbox/workspace-preferences") && init?.method !== "PUT") {
        return getPromise;
      }
      if (url.includes("/api/communication/inbox/workspace-preferences") && init?.method === "PUT") {
        return new Promise(() => {
          /* intentionally pending — isolate GET race from PUT reconciliation */
        });
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    const { result } = renderHook(() => useCommunicationInboxWorkspacePreferences());

    act(() => {
      result.current.setLayout("READING_LARGE");
    });

    expect(result.current.preference.layout).toBe("READING_LARGE");

    await act(async () => {
      resolveGet!(
        new Response(
          JSON.stringify({
            preference: defaultInboxWorkspacePreference(),
          }),
          { status: 200 },
        ),
      );
    });

    await waitFor(() => {
      expect(result.current.preference.layout).toBe("READING_LARGE");
    });
  });

  it("coalesces rapid edits, keeps the final split and ignores hydration even after a completed write", async () => {
    const get = Promise.withResolvers<Response>();
    const first = Promise.withResolvers<Response>();
    const writes: Record<string, unknown>[] = [];
    vi.mocked(fetch).mockImplementation(async (_, init) => {
      if (!init?.method) return get.promise;
      const patch = JSON.parse(String(init.body));
      writes.push(patch);
      if (writes.length === 1) return first.promise;
      return Response.json({ preference: { ...defaultInboxWorkspacePreference(), ...patch } });
    });
    const { result } = renderHook(() => useCommunicationInboxWorkspacePreferences());
    act(() => {
      result.current.setLayout("READING_LARGE");
      result.current.setDensity("COMPACT");
      result.current.setListSplitPercent(42);
      result.current.persistListSplitPercent();
    });
    expect(writes).toHaveLength(1);
    expect(writes[0]).not.toHaveProperty("density");
    expect(result.current.preference).toMatchObject({ layout: "READING_LARGE", density: "COMPACT", listSplitPercent: 42 });
    await act(async () => { first.resolve(Response.json({ preference: defaultInboxWorkspacePreference() })); });
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual({ layout: "READING_LARGE", density: "COMPACT", listSplitPercent: 42 });
    await act(async () => { get.resolve(Response.json({ preference: defaultInboxWorkspacePreference() })); });
    expect(result.current.preference).toMatchObject(writes[1]);
  });

  it("saves a final reset after a failed slow write when storage is unavailable", async () => {
    const first = Promise.withResolvers<Response>();
    const methods: string[] = [];
    vi.mocked(fetch).mockImplementation(async (_, init) => {
      if (!init?.method) return new Response("{}", { status: 404 });
      methods.push(init.method);
      if (init.method === "PUT") return first.promise;
      return Response.json({ preference: defaultInboxWorkspacePreference() });
    });
    vi.stubGlobal("localStorage", undefined);
    const { result } = renderHook(() => useCommunicationInboxWorkspacePreferences());
    act(() => {
      result.current.setDensity("COMPACT");
      result.current.resetToDefaults();
    });
    await act(async () => { first.resolve(new Response("{}", { status: 500 })); });
    expect(methods).toEqual(["PUT", "DELETE"]);
    expect(result.current.preference).toEqual(defaultInboxWorkspacePreference());
    expect(result.current.persistError).toBeNull();
  });
});
