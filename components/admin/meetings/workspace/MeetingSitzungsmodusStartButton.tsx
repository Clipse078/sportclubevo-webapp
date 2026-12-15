"use client";

import { Clock3 } from "lucide-react";
import { useMeetingAgendaTimer } from "./MeetingAgendaTimerProvider";
import { isSitzungsmodusResumable } from "@/lib/meetings/sitzungsmodus/meeting-guided-sitzungsmodus";

export function MeetingSitzungsmodusStartButton() {
  const timer = useMeetingAgendaTimer();
  if (!timer || timer.state.modeActive) return null;
  const label = isSitzungsmodusResumable(timer.state)
    ? "Sitzungsmodus fortsetzen"
    : "Sitzungsmodus starten";
  return (
    <button
      type="button"
      className="fca-button-secondary inline-flex items-center gap-2 text-sm"
      onClick={timer.startMode}
      data-testid="meeting-sitzungsmodus-start"
    >
      <Clock3 className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
}
