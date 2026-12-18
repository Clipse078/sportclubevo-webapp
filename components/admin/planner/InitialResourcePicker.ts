"use client";

import { createContext } from "react";

export const InitialResourcePicker = createContext<string | null>(null);

export type ResourceSwap = { startAt: string; endAt: string; resourceId: string; from: string; to: string; field: "pitch" | "dressing" | "home-room" | "away-room" };
export const TimelineSwap = createContext<ResourceSwap | null>(null);
