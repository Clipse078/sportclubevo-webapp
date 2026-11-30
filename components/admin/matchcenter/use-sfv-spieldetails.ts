"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";

export type SfvSpieldetailsLoadState = "idle" | "loading" | "loaded" | "error";

export function useSfvSpieldetails(matchId: string, enabled: boolean) {
  const [loadState, setLoadState] = useState<SfvSpieldetailsLoadState>("idle");
  const [payload, setPayload] = useState<SfvSpieldetailsPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const loadedForRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoadState("loading");
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/matchcenter/${encodeURIComponent(matchId)}/sfv-spieldetails`);
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          body && typeof body.error === "string"
            ? body.error
            : "Spieldetails konnten nicht geladen werden.";
        setErrorMessage(message);
        setPayload(null);
        setLoadState("error");
        return;
      }
      setPayload(body?.payload ?? null);
      setLoadState("loaded");
      loadedForRef.current = matchId;
    } catch {
      setErrorMessage("Spieldetails konnten nicht geladen werden.");
      setPayload(null);
      setLoadState("error");
    }
  }, [enabled, matchId]);

  useEffect(() => {
    if (!enabled) {
      setLoadState("idle");
      setPayload(null);
      setErrorMessage(null);
      loadedForRef.current = null;
    }
  }, [enabled]);

  const ensureLoaded = useCallback(() => {
    if (!enabled) return;
    if (loadedForRef.current === matchId && loadState === "loaded") return;
    void load();
  }, [enabled, load, loadState, matchId]);

  return { loadState, payload, errorMessage, load, ensureLoaded };
}