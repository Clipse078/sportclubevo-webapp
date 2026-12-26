"use client";

import { useEffect, useRef, useState } from "react";
import type { PermissionOverrideEffect } from "@/lib/permissions/apply-permission-overrides";

type Selection = Record<string, PermissionOverrideEffect>;
type Review = { target: string; revision: string; draft: Selection; saving: boolean; error?: string };

function parseReview(data: unknown, target: string): Review {
  if (!data || typeof data !== "object" || !("revision" in data) ||
      typeof data.revision !== "string" || !/^[a-f0-9]{64}$/.test(data.revision) ||
      !("overrides" in data) || !Array.isArray(data.overrides)) throw new Error();
  const draft: Selection = Object.create(null);
  for (const row of data.overrides) {
    if (!row || typeof row.permissionKey !== "string" || !row.permissionKey.trim() ||
        row.permissionKey in draft || (row.effect !== "ALLOW" && row.effect !== "DENY")) throw new Error();
    draft[row.permissionKey] = row.effect;
  }
  return { target, revision: data.revision, draft, saving: false };
}

// Shared by the inline view and the drawer. Never treat a failed read as
// permission to reset an empty draft, or apply late results to another account.
export function useOverrideReview(userId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Review>();
  const active = useRef<AbortController | null>(null);
  const writing = useRef<AbortController | null>(null);
  const url = userId ? "/api/admin/users/" + encodeURIComponent(userId) + "/permission-overrides" : "";
  const target = JSON.stringify([url, attempt]);
  // Drop the prior selection even if the same member is reopened before a reply.
  if (state && state.target !== target) setState(undefined);
  const review = state?.target === target ? state : undefined;

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    void fetch(url, { signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) throw new Error();
        const next = parseReview(await res.json(), target);
        if (!signal.aborted) setState(next);
      })
      .catch(() => {
        if (!signal.aborted) setState({ target, revision: "", draft: {}, saving: false,
          error: "Berechtigungen konnten nicht geladen werden." });
      });
    return () => {
      controller.abort();
      active.current = null;
      writing.current = null;
    };
  }, [url, target]);

  async function save(next: Selection) {
    const request = active.current;
    if (!request || writing.current || !review?.revision || review.saving || review.error) return;
    writing.current = request;
    setState({ ...review, saving: true });
    try {
      const res = await fetch(url, {
        method: "PUT", headers: { "Content-Type": "application/json" }, signal: request.signal,
        body: JSON.stringify({
          revision: review.revision,
          overrides: Object.entries(next).map(([permissionKey, effect]) => ({ permissionKey, effect })),
        }),
      });
      const data = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok || data?.success !== true || typeof data.revision !== "string" || !/^[a-f0-9]{64}$/.test(data.revision)) {
        setState({ ...review, error: res.status === 409
          ? "Die Rechte haben sich geändert. Bitte neu laden und prüfen."
          : "Änderung nicht bestätigt. Bitte Zugriff und Auswahl prüfen." });
        return;
      }
      setState({ target, revision: data.revision, draft: next, saving: false });
    } catch {
      if (!request.signal.aborted) setState({ ...review, error: "Änderung nicht bestätigt. Bitte neu laden." });
    } finally {
      if (writing.current === request) writing.current = null;
    }
  }

  return {
    draft: review?.draft ?? {}, saving: !!review?.saving,
    ready: !!review?.revision && !review.error && !review.saving,
    error: review?.error, retry: () => setAttempt(value => value + 1), save,
  };
}
