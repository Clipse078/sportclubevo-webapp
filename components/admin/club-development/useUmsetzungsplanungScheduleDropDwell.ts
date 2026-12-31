"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { UMSETZUNGSPLANUNG_SCHEDULE_DROP_DWELL_MS } from "@/lib/club-development/umsetzungsplanung-schedule-drop";

export function useUmsetzungsplanungScheduleDropDwell(
  active: boolean,
  onDwellComplete: () => void,
  dwellMs: number = UMSETZUNGSPLANUNG_SCHEDULE_DROP_DWELL_MS,
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeDwell = useEffectEvent(onDwellComplete);

  useEffect(() => {
    if (!active) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      completeDwell();
    }, dwellMs);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [active, dwellMs]);
}