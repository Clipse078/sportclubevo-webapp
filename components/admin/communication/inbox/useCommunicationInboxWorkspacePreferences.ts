"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clampListSplitPercent,
  clearInboxWorkspacePrefCache,
  defaultInboxWorkspacePreference,
  defaultListSplitPercentForLayout,
  readInboxWorkspacePrefCache,
  writeInboxWorkspacePrefCache,
  type InboxWorkspaceDensity,
  type InboxWorkspaceLayout,
  type InboxWorkspacePreferenceSnapshot,
} from "@/lib/communication/inbox/inbox-workspace-preferences";

type UseCommunicationInboxWorkspacePreferencesResult = {
  preference: InboxWorkspacePreferenceSnapshot;
  persistError: string | null;
  setLayout: (layout: InboxWorkspaceLayout, options?: { resetSplit?: boolean }) => void;
  setDensity: (density: InboxWorkspaceDensity) => void;
  setListSplitPercent: (percent: number, options?: { persist?: boolean }) => void;
  resetToDefaults: () => void;
  persistListSplitPercent: () => void;
};

export function useCommunicationInboxWorkspacePreferences(): UseCommunicationInboxWorkspacePreferencesResult {

  const [preference, setPreference] = useState<InboxWorkspacePreferenceSnapshot>(
    () => readInboxWorkspacePrefCache() ?? defaultInboxWorkspacePreference(),
  );
  const [persistError, setPersistError] = useState<string | null>(null);
  const preferenceRef = useRef(preference);

  const persistInFlightRef = useRef(false);
  const changes = useRef<Partial<InboxWorkspacePreferenceSnapshot>>({});
  const queued = useRef<{ method: "PUT" | "DELETE"; snapshot: InboxWorkspacePreferenceSnapshot } | null>(null);
  // Only a local edit supersedes hydration. Cached values are provisional.
  const userPreferenceTouchedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/communication/inbox/workspace-preferences");
        if (!res.ok) return;
        const data = (await res.json()) as { preference?: InboxWorkspacePreferenceSnapshot };
        if (cancelled || !data.preference) return;
        if (userPreferenceTouchedRef.current) return;
        preferenceRef.current = data.preference;
        setPreference(data.preference);
        writeInboxWorkspacePrefCache(data.preference);
      } catch {
        // Server preference load is best-effort; defaults/cache remain.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (method: "PUT" | "DELETE", patch: Partial<InboxWorkspacePreferenceSnapshot> = {}) => {
    // Serialize writes. During a slow save, retain only the latest combined
    // choice so a resize or reset cannot be lost to an earlier response.
    changes.current = method === "DELETE" ? { ...preferenceRef.current } : { ...changes.current, ...patch };
    queued.current = { method, snapshot: preferenceRef.current };
    if (persistInFlightRef.current) return;
    persistInFlightRef.current = true;
    try {
      while (queued.current) {
        const pending = queued.current;
        queued.current = null;
        const { layout, density, listSplitPercent } = changes.current;
        try {
          const res = await fetch("/api/communication/inbox/workspace-preferences", {
            method: pending.method,
            headers: { "Content-Type": "application/json" },
            body: pending.method === "PUT" ? JSON.stringify({ layout, density, listSplitPercent }) : undefined,
          });
          if (!res.ok) throw new Error("Preference save failed");
          const { preference: saved } = await res.json() as { preference?: InboxWorkspacePreferenceSnapshot };
          if (!saved) throw new Error("Missing preference");
          if (queued.current) continue;
          changes.current = {};
          if (pending.snapshot !== preferenceRef.current) continue;
          setPersistError(null);
          preferenceRef.current = saved;
          setPreference(saved);
          if (pending.method === "PUT") writeInboxWorkspacePrefCache(saved);
        } catch {
          if (!queued.current) setPersistError("Ansicht konnte nicht gespeichert werden.");
        }
      }
    } finally {
      persistInFlightRef.current = false;
    }
  }, []);

  const setLayout = useCallback(
    (layout: InboxWorkspaceLayout, options?: { resetSplit?: boolean }) => {
      const layoutChanged = layout !== preferenceRef.current.layout;
      const listSplitPercent =
        options?.resetSplit || layoutChanged
          ? defaultListSplitPercentForLayout(layout)
          : preferenceRef.current.listSplitPercent;
      const next: InboxWorkspacePreferenceSnapshot = {
        ...preferenceRef.current,
        layout,
        listSplitPercent,
        hasStoredPreference: true,
      };
      userPreferenceTouchedRef.current = true;
      preferenceRef.current = next;
      setPreference(next);
      writeInboxWorkspacePrefCache(next);
      void persist("PUT", { layout, listSplitPercent });
    },
    [persist],
  );

  const setDensity = useCallback(
    (density: InboxWorkspaceDensity) => {
      const next = { ...preferenceRef.current, density, hasStoredPreference: true };
      userPreferenceTouchedRef.current = true;
      preferenceRef.current = next;
      setPreference(next);
      writeInboxWorkspacePrefCache(next);
      void persist("PUT", { density });
    },
    [persist],
  );

  const setListSplitPercent = useCallback(
    (listSplitPercent: number, options?: { persist?: boolean }) => {
      const clamped = clampListSplitPercent(Math.round(listSplitPercent));
      if (clamped === preferenceRef.current.listSplitPercent && !options?.persist) return;
      const next = { ...preferenceRef.current, listSplitPercent: clamped, hasStoredPreference: true };
      userPreferenceTouchedRef.current = true;
      preferenceRef.current = next;
      setPreference(next);
      if (options?.persist) {
        writeInboxWorkspacePrefCache(next);
        void persist("PUT", { listSplitPercent: clamped });
      }
    },
    [persist],
  );

  const persistListSplitPercent = useCallback(() => {
    void persist("PUT", { listSplitPercent: preferenceRef.current.listSplitPercent });
  }, [persist]);

  const resetToDefaults = useCallback(() => {
    const defaults = defaultInboxWorkspacePreference();
    userPreferenceTouchedRef.current = true;
    preferenceRef.current = defaults;
    setPreference(defaults);
    clearInboxWorkspacePrefCache();
    void persist("DELETE");
  }, [persist]);

  return {
    preference,
    persistError,
    setLayout,
    setDensity,
    setListSplitPercent,
    resetToDefaults,
    persistListSplitPercent,
  };
}
