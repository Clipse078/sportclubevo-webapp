"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Y,
  applyYjsUpdateToDoc,
  TENANT_DOC_YJS_FRAGMENT,
  TENANT_DOC_YJS_REMOTE_ORIGIN,
} from "@/lib/tenant-documentation/tenant-doc-yjs-client";

export type CollaborationPresence = {
  userId: string;
  clientId: string;
  displayName: string;
  color: string;
  cursorJson: unknown;
  disconnected: boolean;
};

export type SaveStatus = "saving" | "saved" | "disconnected";

const POLL_MS = 1_500;

function toBase64(bytes: Uint8Array): string {
  if (typeof window === "undefined") return "";
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function useTenantDocCollaboration(input: {
  pageId: string;
  clientId: string;
  displayName: string;
  canEdit: boolean;
  enabled: boolean;
  getContentJson?: () => unknown;
}) {
  const ydoc = useMemo(() => new Y.Doc(), []);
  const [presences, setPresences] = useState<CollaborationPresence[]>([]);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [revision, setRevision] = useState<string>("0");
  const [draftHydrated, setDraftHydrated] = useState(false);
  const dirtyRef = useRef(false);
  const changeGeneration = useRef(0);
  const syncingRef = useRef(false);
  const lastSyncedStateVectorRef = useRef<Uint8Array | null>(null);

  const pushLocalUpdate = useCallback(() => {
    if (!input.enabled || !input.canEdit) return;
    dirtyRef.current = true;
    changeGeneration.current += 1;
    setSaveStatus("saving");
  }, [input.canEdit, input.enabled]);

  const { canEdit, clientId, displayName, enabled, getContentJson, pageId } = input;
  const sync = useCallback(
    async (markDisconnected?: boolean) => {
      if (!enabled) return;
      if (syncingRef.current) return;
      syncingRef.current = true;

      try {
        const sentGeneration = changeGeneration.current;
        const sentVector = Y.encodeStateVector(ydoc);
        const update =
          dirtyRef.current && canEdit
            ? toBase64(
                lastSyncedStateVectorRef.current
                  ? Y.encodeStateAsUpdate(ydoc, lastSyncedStateVectorRef.current)
                  : Y.encodeStateAsUpdate(ydoc),
              )
            : undefined;
        const stateVector = toBase64(sentVector);

        const response = await fetch(
          `/api/tenant-documentation/pages/${pageId}/collaboration`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clientId: clientId,
              displayName: displayName,
              updateBase64: update,
              stateVectorBase64: stateVector,
              contentJson: dirtyRef.current ? getContentJson?.() : undefined,
              snapshotProtocol: "yjs-v1",
              markDisconnected: markDisconnected === true,
            }),
          },
        );

        if (!response.ok) {
          setSaveStatus("disconnected");
          return;
        }

        const payload = (await response.json()) as {
          updateBase64: string;
          presences: CollaborationPresence[];
          revision: string;
          saveStatus: string;
        };

        if (payload.updateBase64) {
          applyYjsUpdateToDoc(ydoc, payload.updateBase64);
        }
        // Edits made while a request is in flight were not acknowledged. Never
        // advance the delta baseline past those local edits.
        const changedDuringSync = changeGeneration.current !== sentGeneration;
        lastSyncedStateVectorRef.current = changedDuringSync ? sentVector : Y.encodeStateVector(ydoc);
        setDraftHydrated(true);

        setPresences(payload.presences);
        setRevision(payload.revision);
        dirtyRef.current = changedDuringSync;
        setSaveStatus(
          markDisconnected || payload.saveStatus === "DISCONNECTED"
            ? "disconnected"
            : changedDuringSync ? "saving" : "saved",
        );
      } catch {
        setSaveStatus("disconnected");
      } finally {
        syncingRef.current = false;
      }
    },
    [
      canEdit,
      clientId,
      displayName,
      enabled,
      getContentJson,
      pageId,
      ydoc,
    ],
  );

  useEffect(() => {
    if (!input.enabled) return undefined;
    void sync();

    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === TENANT_DOC_YJS_REMOTE_ORIGIN) return;
      pushLocalUpdate();
    };
    ydoc.on("update", onUpdate);

    const timer = window.setInterval(() => {
      void sync();
    }, POLL_MS);

  const disconnect = () => {
      void sync(true);
    };
    window.addEventListener("beforeunload", disconnect);

    return () => {
      ydoc.off("update", onUpdate);
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", disconnect);
      void sync(true);
    };
  }, [input.enabled, pushLocalUpdate, sync, ydoc]);

  return {
    ydoc,
    fragmentName: TENANT_DOC_YJS_FRAGMENT,
    presences,
    saveStatus,
    revision,
    draftHydrated,
    markDirty: pushLocalUpdate,
  };
}