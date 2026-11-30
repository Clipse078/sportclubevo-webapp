"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsFetchDiagnostics } from "@/lib/matchcenter/sfv-spieldetails-fetch-diagnostics";

export type SfvSpieldetailsLoadState = "idle" | "loading" | "loaded" | "error";

export type SfvSpieldetailsErrorKind = "http" | "network" | "timeout";

/** Safety net only — server sections are bounded separately. */
const DEFAULT_FETCH_TIMEOUT_MS = 40_000;

function parseTimeoutMs(): number {
  const raw = process.env.NEXT_PUBLIC_SCE_SPIELDETAILS_FETCH_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_FETCH_TIMEOUT_MS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 5_000 ? parsed : DEFAULT_FETCH_TIMEOUT_MS;
}

type Options = {
  autoLoad?: boolean;
  fetchTimeoutMs?: number;
};

export function useSfvSpieldetails(matchId: string, enabled: boolean, options?: Options) {
  const [loadState, setLoadState] = useState<SfvSpieldetailsLoadState>("idle");
  const [payload, setPayload] = useState<SfvSpieldetailsPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<SfvSpieldetailsErrorKind | null>(null);
  const [diagnostics, setDiagnostics] = useState<SfvSpieldetailsFetchDiagnostics | null>(null);
  const loadedForRef = useRef<string | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);
  const autoLoad = options?.autoLoad ?? false;
  const fetchTimeoutMs = options?.fetchTimeoutMs ?? parseTimeoutMs();

  const load = useCallback(async () => {
    if (!enabled) return;
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    setLoadState("loading");
    setErrorMessage(null);
    setErrorKind(null);
    setDiagnostics(null);

    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, fetchTimeoutMs);

    try {
      const res = await fetch(`/api/matchcenter/${encodeURIComponent(matchId)}/sfv-spieldetails`, {
        signal: controller.signal,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          body && typeof body.error === "string"
            ? body.error
            : "Spieldetails konnten nicht geladen werden.";
        setErrorMessage(message);
        setErrorKind("http");
        setPayload(null);
        setLoadState("error");
        return;
      }
      setPayload(body?.payload ?? null);
      setDiagnostics(body?.meta?.diagnostics ?? null);
      setLoadState("loaded");
      loadedForRef.current = matchId;
    } catch (error) {
      if (controller.signal.aborted) {
        setErrorMessage("Die Anfrage wurde abgebrochen. Bitte erneut versuchen.");
        setErrorKind("timeout");
      } else {
        setErrorMessage("Spieldetails konnten nicht geladen werden.");
        setErrorKind("network");
      }
      setPayload(null);
      setLoadState("error");
    } finally {
      window.clearTimeout(timeoutId);
      if (inFlightRef.current === controller) {
        inFlightRef.current = null;
      }
    }
  }, [enabled, fetchTimeoutMs, matchId]);

  useEffect(() => {
    if (!enabled) {
      inFlightRef.current?.abort();
      setLoadState("idle");
      setPayload(null);
      setErrorMessage(null);
      setErrorKind(null);
      setDiagnostics(null);
      loadedForRef.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled && autoLoad && loadState === "idle") {
      void load();
    }
  }, [autoLoad, enabled, load, loadState]);

  const ensureLoaded = useCallback(() => {
    if (!enabled) return;
    if (loadedForRef.current === matchId && loadState === "loaded") return;
    void load();
  }, [enabled, load, loadState, matchId]);

  return { loadState, payload, errorMessage, errorKind, diagnostics, load, ensureLoaded };
}