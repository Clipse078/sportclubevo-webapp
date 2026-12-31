"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";

import {
  useWorkspaceFavorites,
  useWorkspaceRecentList,
  type WorkspaceCollaborationScope,
} from "./useWorkspaceCollaboration";

type FavoritesContextValue = ReturnType<typeof useWorkspaceFavorites>;
type RecentContextValue = ReturnType<typeof useWorkspaceRecentList>;

const FavoritesContext = createContext<FavoritesContextValue | null>(null);
const RecentContext = createContext<RecentContextValue | null>(null);
const ScopeContext = createContext<WorkspaceCollaborationScope | null>(null);

export function WorkspaceCollaborationProvider({ children, scope, activeTab = "browse" }: {
  children: ReactNode; scope?: WorkspaceCollaborationScope; activeTab?: "browse" | "favorites" | "recent";
}) {
  const favorites = useWorkspaceFavorites(scope);
  const recent = useWorkspaceRecentList(scope, activeTab === "recent");
  const reloadFavorites = favorites.reload;
  const reloadRecent = recent.reload;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: BroadcastChannel | undefined;
    const refresh = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      void reloadFavorites();
      void reloadRecent();
    };
    const schedule = () => {
      if (document.visibilityState !== "visible" || timer !== undefined) return;
      timer = setTimeout(refresh, 100);
    };
    try {
      channel = new BroadcastChannel("sce-access-refresh-v1");
      channel.onmessage = event => { if (event.data === "changed") refresh(); };
    } catch { /* focus/visibility revalidation remains available */ }
    window.addEventListener("focus", schedule);
    window.addEventListener("online", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener("focus", schedule);
      window.removeEventListener("online", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [reloadFavorites, reloadRecent]);

  return (
    <ScopeContext.Provider value={scope ?? null}>
      <FavoritesContext.Provider value={favorites}>
        <RecentContext.Provider value={recent}>{children}</RecentContext.Provider>
      </FavoritesContext.Provider>
    </ScopeContext.Provider>
  );
}

export function useOptionalWorkspaceCollaborationScope() {
  return useContext(ScopeContext);
}

export function useWorkspaceFavoritesContext(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error("useWorkspaceFavoritesContext requires WorkspaceCollaborationProvider");
  }
  return ctx;
}

export function useOptionalWorkspaceFavoritesContext(): FavoritesContextValue | null {
  return useContext(FavoritesContext);
}

export function useWorkspaceRecentContext(): RecentContextValue {
  const ctx = useContext(RecentContext);
  if (!ctx) {
    throw new Error("useWorkspaceRecentContext requires WorkspaceCollaborationProvider");
  }
  return ctx;
}
