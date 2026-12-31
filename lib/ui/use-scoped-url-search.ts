"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SearchState = {
  scope: string;
  server: string;
  draft: string;
  pending: boolean;
  sent: readonly string[];
};

function initialState(scope: string, server: string): SearchState {
  return { scope, server, draft: server, pending: false, sent: [] };
}

export function reconcileScopedSearch(state: SearchState, scope: string, server: string): SearchState {
  if (state.scope !== scope) return initialState(scope, server);
  if (state.server === server) return state;
  const acknowledged = state.sent.lastIndexOf(server.trim());
  if (acknowledged === -1) return initialState(scope, server);
  const sent = state.sent.slice(acknowledged + 1);
  return {
    ...state, server, sent,
    draft: state.pending || sent.length ? state.draft : server,
  };
}

/** A debounced URL write is valid only for its original scope. A delayed
 * acknowledgment must not overwrite a newer typed or already-sent search. */
export function useScopedUrlSearch(
  scope: string,
  server: string,
  delayMs: number,
  onCommit: (value: string) => void,
) {
  const [state, setState] = useState(() => initialState(scope, server));
  if (state.scope !== scope || state.server !== server) {
    setState(reconcileScopedSearch(state, scope, server));
  }

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const cancel = useCallback((next?: string) => {
    cancelTimer();
    setState(current => ({
      ...current, pending: false, sent: [], draft: next ?? current.draft,
    }));
  }, [cancelTimer]);

  useEffect(() => {
    const onPopState = () => {
      cancelTimer();
      setState(current => initialState(current.scope, current.server));
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      cancelTimer();
      window.removeEventListener("popstate", onPopState);
    };
  }, [cancelTimer]);

  const schedule = useCallback((value: string) => {
    cancelTimer();
    setState(current => ({ ...current, draft: value, pending: true }));
  }, [cancelTimer]);

  const commit = useCallback((value: string) => {
    cancelTimer();
    const trimmed = value.trim();
    const lastRequest = state.sent.at(-1) ?? state.server.trim();
    const send = trimmed !== lastRequest;
    setState(current => ({
      ...current,
      draft: value,
      pending: false,
      sent: send ? [...current.sent, trimmed] : current.sent,
    }));
    if (send) onCommit(trimmed);
  }, [cancelTimer, onCommit, state.sent, state.server]);

  useEffect(() => {
    if (!state.pending) return;
    timer.current = setTimeout(() => commit(state.draft), delayMs);
    return cancelTimer;
  }, [state.scope, state.pending, state.draft, delayMs, commit, cancelTimer]);

  return { draft: state.draft, schedule, commit, cancel };
}
