"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import ImpersonationBanner from "@/components/admin/layout/ImpersonationBanner";

export type ImpersonationChromeState = {
  isImpersonating: boolean;
  effectiveDisplayName: string;
  actorDisplayName: string;
};

type Props = {
  initialState: ImpersonationChromeState;
};

class RetryLater extends Error {
  constructor(readonly delay: number) { super("Session refresh deferred"); }
}

async function fetchImpersonationChromeState(): Promise<ImpersonationChromeState> {
  const response = await fetch("/api/auth/impersonation-context", {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (response.status === 401) {
    return { isImpersonating: false, effectiveDisplayName: "", actorDisplayName: "" };
  }
  if (response.status === 429) {
    const value = response.headers.get("Retry-After")?.trim();
    const wait = !value ? NaN : /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
    throw new RetryLater(Number.isFinite(wait) ? Math.max(1000, wait) : 30000);
  }
  if (!response.ok) throw new Error("Session refresh unavailable");
  const data = (await response.json()) as {
    isImpersonating?: boolean;
    effectiveDisplayName?: string;
    actorDisplayName?: string;
  };
  if (typeof data.isImpersonating !== "boolean") throw new Error("Invalid session response");
  if (!data.isImpersonating) {
    return { isImpersonating: false, effectiveDisplayName: "", actorDisplayName: "" };
  }
  return {
    isImpersonating: true,
    effectiveDisplayName: data.effectiveDisplayName ?? "",
    actorDisplayName: data.actorDisplayName ?? "Administrator",
  };
}

/**
 * Canonical impersonation safety chrome — revalidates on every authenticated route
 * change so unauthorized redirects cannot hide exit controls while the session
 * remains impersonating.
 */
export default function ImpersonationSafetyChrome({ initialState }: Props) {
  const pathname = usePathname();
  const [state, setState] = useState(initialState);
  const current = useRef(initialState);
  const previousPath = useRef(pathname);
  const nextCheck = useRef(0);
  const retryAt = useRef(0);
  // Only share ordinary requests inside this mounted shell and server snapshot.
  const pending = useRef<{
    snapshot: ImpersonationChromeState;
    request: Promise<ImpersonationChromeState>;
    expires: number;
  } | null>(null);

  useEffect(() => {
    current.current = initialState;
    setState(initialState);
  }, [initialState]);

  useEffect(() => {
    let disposed = false;
    let scheduled: number | undefined;
    let inFlight = false;

    function schedule(immediate = false) {
      if (disposed || inFlight) return;
      window.clearTimeout(scheduled);
      const delay = Math.max(retryAt.current, immediate || current.current.isImpersonating ? 0 : nextCheck.current) - Date.now();
      if (delay > 0) {
        scheduled = window.setTimeout(refresh, Math.min(delay, 2147483647));
      } else {
        void refresh();
      }
    }

    async function refresh() {
      if (disposed || inFlight) return;
      inFlight = true;
      const ordinary = !current.current.isImpersonating;
      const shared = ordinary && pending.current?.snapshot === initialState && pending.current.expires > Date.now()
        ? pending.current.request
        : null;
      const request = shared ?? fetchImpersonationChromeState();
      if (ordinary && !shared) {
        pending.current = { snapshot: initialState, request, expires: Date.now() + 3000 };
      }
      try {
        const next = await request;
        if (disposed) return;
        current.current = next;
        setState(next);
        nextCheck.current = Date.now() + 3000;
        retryAt.current = 0;
        // A route changed after this request began. Recheck the final page once.
        if (shared && !next.isImpersonating) scheduled = window.setTimeout(refresh, 3000);
      } catch (error) {
        if (disposed) return;
        // A throttle or transient error is never evidence that impersonation ended.
        retryAt.current = Date.now() + (error instanceof RetryLater ? error.delay : 10000);
        scheduled = window.setTimeout(refresh, Math.min(retryAt.current - Date.now(), 2147483647));
      } finally {
        if (pending.current?.request === request) pending.current = null;
        inFlight = false;
      }
    }

    // The server supplied a fresh snapshot on initial render. Subsequent route
    // changes share a trailing refresh during bursts of ordinary navigation.
    if (previousPath.current !== pathname || current.current.isImpersonating || retryAt.current > 0) {
      schedule();
    }
    previousPath.current = pathname;
    const onFocus = () => schedule(true);
    window.addEventListener("focus", onFocus);
    return () => {
      disposed = true;
      window.clearTimeout(scheduled);
      window.removeEventListener("focus", onFocus);
    };
  }, [pathname, initialState]);

  if (!state.isImpersonating) {
    return null;
  }

  return (
    <ImpersonationBanner
      effectiveDisplayName={state.effectiveDisplayName}
      actorDisplayName={state.actorDisplayName}
    />
  );
}
