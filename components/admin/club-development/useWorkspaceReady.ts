"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const browserReady = () => true;
const serverReady = () => false;

/** A server-rendered trigger cannot open its local form before hydration. */
export function useWorkspaceReady() {
  return useSyncExternalStore(subscribe, browserReady, serverReady);
}
