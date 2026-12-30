"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type CollaborationListItem = {
  resourceType: "FOLDER" | "DOCUMENT";
  resourceId: string;
  lifecycle: string;
  name: string;
  parentFolderName: string | null;
  createdAt?: string;
  accessedAt?: string;
};

export type WorkspaceCollaborationScope = { tenantId: string; actorUserId: string };
type FavoriteKey = `${"FOLDER" | "DOCUMENT"}:${string}`;
function favoriteKey(resourceType: "FOLDER" | "DOCUMENT", resourceId: string): FavoriteKey {
  return `${resourceType}:${resourceId}`;
}

function scopeHeaders(tenantId?: string, actorUserId?: string): Record<string, string> {
  return tenantId && actorUserId ? {
    "x-sce-workspace-tenant": tenantId, "x-sce-workspace-actor": actorUserId,
  } : {};
}

function useCollaborationList(kind: "favorites" | "recent", scope?: WorkspaceCollaborationScope, enabled = true) {
  const tenantId = scope?.tenantId;
  const actorUserId = scope?.actorUserId;
  const [items, setItems] = useState<CollaborationListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const active = useRef(true);
  const ready = useRef(false);
  const epoch = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    ready.current = false;
    // A refresh is an access revalidation: never leave former private names
    // on screen while the next authorized snapshot is pending.
    setItems([]);
    setLoading(true);
    setError(null);
    const current = () => active.current && controllerRef.current === controller && !controller.signal.aborted;
    try {
      const res = await fetch("/api/workspace/" + kind, {
        cache: "no-store", headers: scopeHeaders(tenantId, actorUserId), signal: controller.signal,
      });
      if (!current()) return;
      if (!res.ok) throw Error("load_failed");
      const data = await res.json() as Record<string, unknown>;
      if (!current()) return;
      const next = data?.[kind];
      if (!Array.isArray(next)) throw Error("load_failed");
      setItems(next as CollaborationListItem[]);
      ready.current = true;
    } catch {
      if (!current()) return;
      ready.current = false;
      setError("load_failed");
      setItems([]);
    } finally {
      if (current()) setLoading(false);
    }
  }, [kind, tenantId, actorUserId, enabled]);

  useEffect(() => {
    active.current = true;
    epoch.current++;
    if (enabled) void reload();
    else { setItems([]); setLoading(false); setError(null); }
    return () => {
      active.current = false;
      ready.current = false;
      controllerRef.current?.abort();
    };
  }, [reload, enabled]);
  return { items, loading, error, reload, ready, active, epoch };
}

export function useWorkspaceFavorites(scope?: WorkspaceCollaborationScope) {
  const tenantId = scope?.tenantId;
  const actorUserId = scope?.actorUserId;
  const { items, loading, error, reload, ready, active, epoch } = useCollaborationList("favorites", scope);
  const pendingRef = useRef(new Set<FavoriteKey>());
  const [pendingKeys, setPendingKeys] = useState<Set<FavoriteKey>>(new Set());
  useEffect(() => { pendingRef.current.clear(); setPendingKeys(new Set()); }, [tenantId, actorUserId]);
  const favoriteSet = useMemo(() => new Set(items.map(item => favoriteKey(item.resourceType, item.resourceId))), [items]);
  const toggleFavorite = useCallback(async (resourceType: "FOLDER" | "DOCUMENT", resourceId: string) => {
    const key = favoriteKey(resourceType, resourceId);
    // A second click before React commits disabled state must not toggle twice.
    if (!active.current || !ready.current || pendingRef.current.has(key)) return;
    const operationEpoch = epoch.current;
    const current = () => active.current && epoch.current === operationEpoch;
    pendingRef.current.add(key);
    setPendingKeys(new Set(pendingRef.current));
    try {
      await fetch("/api/workspace/favorites", {
        method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", ...scopeHeaders(tenantId, actorUserId) },
        body: JSON.stringify({ resourceType, resourceId }),
      });
      // Reconcile even a denied/failed response; never infer the final
      // canonical favorite status from a write request.
      if (current()) await reload();
    } catch {
      if (current()) await reload();
    } finally {
      if (current()) {
        pendingRef.current.delete(key);
        setPendingKeys(new Set(pendingRef.current));
      }
    }
  }, [active, ready, reload, epoch, tenantId, actorUserId]);

  return {
    favorites: items, loading, error, reload, toggleFavorite,
    isFavorite: (resourceType: "FOLDER" | "DOCUMENT", resourceId: string) => favoriteSet.has(favoriteKey(resourceType, resourceId)),
    isPending: (resourceType: "FOLDER" | "DOCUMENT", resourceId: string) =>
      loading || Boolean(error) || pendingKeys.has(favoriteKey(resourceType, resourceId)),
  };
}

export function useWorkspaceRecentList(scope?: WorkspaceCollaborationScope, enabled = true) {
  const { items, loading, error, reload } = useCollaborationList("recent", scope, enabled);
  return { recent: items, loading, error, reload };
}

export function useWorkspaceRecentRecorder(input: {
  folderId: string | null;
  documentId: string | null;
  scope?: WorkspaceCollaborationScope | null;
}) {
  const tenantId = input.scope?.tenantId;
  const actorUserId = input.scope?.actorUserId;
  useEffect(() => {
    if (!input.folderId && !input.documentId) return;
    const controller = new AbortController();
    void fetch("/api/workspace/recent", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", ...scopeHeaders(tenantId, actorUserId) },
      signal: controller.signal,
      body: JSON.stringify({
        resourceType: input.documentId ? "DOCUMENT" : "FOLDER",
        resourceId: input.documentId ?? input.folderId,
      }),
    }).catch(() => { /* Non-blocking discovery history. */ });
    return () => controller.abort();
  }, [input.documentId, input.folderId, tenantId, actorUserId]);
}
