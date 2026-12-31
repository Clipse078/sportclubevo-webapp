"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvSpieldetailsFetchDiagnostics } from "@/lib/matchcenter/sfv-spieldetails-fetch-diagnostics";
import {
  mergeSpieldetailsDiagnostics,
  mergeSpieldetailsPayload,
} from "@/lib/matchcenter/sfv-spieldetails-payload-merge";

export type SfvSpieldetailsLoadState = "idle" | "loading" | "loaded" | "error";

export type SfvSpieldetailsErrorKind = "http" | "network" | "timeout";

export type SfvSpieldetailsEventsRetryState = "idle" | "loading" | "error";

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

type LoadScope = "all" | "events";

type LoadResult = {
  ok: boolean;
  elapsedMs: number;
  scope: LoadScope;
};

export function useSfvSpieldetails(matchId: string, enabled: boolean, options?: Options) {
  const [loadState, setLoadState] = useState<SfvSpieldetailsLoadState>("idle");
  const [payload, setPayload] = useState<SfvSpieldetailsPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<SfvSpieldetailsErrorKind | null>(null);
  const [diagnostics, setDiagnostics] = useState<SfvSpieldetailsFetchDiagnostics | null>(null);
  const [eventsRetryState, setEventsRetryState] = useState<SfvSpieldetailsEventsRetryState>("idle");
  const [eventsRetryError, setEventsRetryError] = useState<string | null>(null);
  const [lastEventsRetryTimingMs, setLastEventsRetryTimingMs] = useState<number | null>(null);
  const loadedForRef = useRef<string | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);
  const eventsInFlightRef = useRef(false);
  const eventsControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const autoLoad = options?.autoLoad ?? false;
  const fetchTimeoutMs = options?.fetchTimeoutMs ?? parseTimeoutMs();

  const fetchPayload = useCallback(
    async (scope: LoadScope, signal: AbortSignal): Promise<{ body: unknown; status: number }> => {
      const query = scope === "events" ? "?sections=events" : "";
      const res = await fetch(`/api/matchcenter/${encodeURIComponent(matchId)}/sfv-spieldetails${query}`, {
        signal,
      });
      const body = await res.json().catch(() => null);
      return { body, status: res.status };
    },
    [matchId],
  );

  const load = useCallback(
    async (scope: LoadScope = "all"): Promise<LoadResult> => {
      if (!enabled) return { ok: false, elapsedMs: 0, scope };
      if (scope === "events") {
        if (eventsInFlightRef.current) return { ok: false, elapsedMs: 0, scope };
        if (!payload) {
          scope = "all";
        }
      }

      const startedAt = performance.now();
      if (scope === "events") {
        eventsInFlightRef.current = true;
        setEventsRetryState("loading");
        setEventsRetryError(null);
      } else {
        inFlightRef.current?.abort();
        const controller = new AbortController();
        inFlightRef.current = controller;
        setLoadState("loading");
        setErrorMessage(null);
        setErrorKind(null);
        setDiagnostics(null);
      }

      const controller = scope === "events" ? new AbortController() : inFlightRef.current!;
      if (scope === "events") eventsControllerRef.current = controller;
      const timeoutId = window.setTimeout(() => {
        controller.abort();
      }, fetchTimeoutMs);

      try {
        const { body, status } = await fetchPayload(scope, controller.signal);
        const elapsedMs = Math.round(performance.now() - startedAt);
        if (!mountedRef.current) return { ok: false, elapsedMs, scope };
        if (controller.signal.aborted) throw new DOMException("Request aborted", "AbortError");
        if (!status || status < 200 || status >= 300) {
          const message =
            body && typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
              ? body.error
              : "Spieldetails konnten nicht geladen werden.";
          if (scope === "events") {
            setEventsRetryError(message);
            setEventsRetryState("error");
          } else {
            setErrorMessage(message);
            setErrorKind("http");
            setPayload(null);
            setLoadState("error");
          }
          return { ok: false, elapsedMs, scope };
        }

        const nextPayload =
          body && typeof body === "object" && body !== null && "payload" in body
            ? (body.payload as SfvSpieldetailsPayload)
            : null;
        const nextDiagnostics =
          body &&
          typeof body === "object" &&
          body !== null &&
          "meta" in body &&
          body.meta &&
          typeof body.meta === "object" &&
          "diagnostics" in body.meta
            ? (body.meta.diagnostics as SfvSpieldetailsFetchDiagnostics)
            : null;

        if (scope === "events" && payload && nextPayload) {
          const merged = mergeSpieldetailsPayload(payload, nextPayload, ["events"]);
          setPayload(merged);
          setDiagnostics((current) =>
            mergeSpieldetailsDiagnostics(current, nextDiagnostics ?? current!, ["events"]),
          );
          setEventsRetryState("idle");
          setLastEventsRetryTimingMs(elapsedMs);
        } else {
          setPayload(nextPayload);
          setDiagnostics(nextDiagnostics);
          setLoadState("loaded");
          loadedForRef.current = matchId;
          setLastEventsRetryTimingMs(null);
        }
        return { ok: true, elapsedMs, scope };
      } catch {
        const elapsedMs = Math.round(performance.now() - startedAt);
        if (!mountedRef.current) return { ok: false, elapsedMs, scope };
        const aborted = controller.signal.aborted;
        const message = aborted
          ? "Die Anfrage wurde abgebrochen. Bitte erneut versuchen."
          : "Spieldetails konnten nicht geladen werden.";
        const kind = aborted ? "timeout" : "network";
        if (scope === "events") {
          setEventsRetryError(message);
          setEventsRetryState("error");
        } else {
          setErrorMessage(message);
          setErrorKind(kind);
          setPayload(null);
          setLoadState("error");
        }
        return { ok: false, elapsedMs, scope };
      } finally {
        window.clearTimeout(timeoutId);
        if (scope === "events") {
          if (eventsControllerRef.current === controller) eventsControllerRef.current = null;
          eventsInFlightRef.current = false;
        } else if (inFlightRef.current === controller) {
          inFlightRef.current = null;
        }
      }
    },
    [enabled, fetchPayload, fetchTimeoutMs, matchId, payload],
  );

  const retryEvents = useCallback(() => load("events"), [load]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inFlightRef.current?.abort();
      eventsControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      inFlightRef.current?.abort();
      eventsControllerRef.current?.abort();
      eventsInFlightRef.current = false;
      setLoadState("idle");
      setPayload(null);
      setErrorMessage(null);
      setErrorKind(null);
      setDiagnostics(null);
      setEventsRetryState("idle");
      setEventsRetryError(null);
      loadedForRef.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled && autoLoad && loadState === "idle") {
      void load("all");
    }
  }, [autoLoad, enabled, load, loadState]);

  const ensureLoaded = useCallback(() => {
    if (!enabled) return;
    if (loadedForRef.current === matchId && loadState === "loaded") return;
    void load("all");
  }, [enabled, load, loadState, matchId]);

  return {
    loadState,
    payload,
    errorMessage,
    errorKind,
    diagnostics,
    eventsRetryState,
    eventsRetryError,
    lastEventsRetryTimingMs,
    load,
    retryEvents,
    ensureLoaded,
  };
}