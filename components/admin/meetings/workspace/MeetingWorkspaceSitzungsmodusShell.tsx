"use client";

import type { ReactNode } from "react";
import { useMeetingAgendaTimer } from "@/components/admin/meetings/workspace/MeetingAgendaTimerProvider";
import dynamic from "next/dynamic";
import type { MeetingSitzungsmodusFocusExperienceProps } from "@/components/admin/meetings/workspace/MeetingSitzungsmodusFocusExperience";

const MeetingSitzungsmodusFocusExperience = dynamic(
  () => import("./MeetingSitzungsmodusFocusExperience").then(module => module.MeetingSitzungsmodusFocusExperience),
  { loading: () => <p role="status">Sitzungsmodus wird geladen …</p> },
);

type Props = {
  children: ReactNode;
  focusProps: Omit<MeetingSitzungsmodusFocusExperienceProps, "canManage">;
  canManage: boolean;
};

export function MeetingWorkspaceSitzungsmodusShell({ children, focusProps, canManage }: Props) {
  const timer = useMeetingAgendaTimer();
  const showFocus = Boolean(timer?.focusPresentationActive && timer.state.modeActive);

  if (showFocus) {
    return (
      <MeetingSitzungsmodusFocusExperience {...focusProps} canManage={canManage} />
    );
  }

  return <>{children}</>;
}