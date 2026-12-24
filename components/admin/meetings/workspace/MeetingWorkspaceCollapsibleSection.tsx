"use client";

import {useCallback,type CSSProperties,type ReactNode} from "react";
import {meetingWorkspaceSectionDomId,type MeetingWorkspaceTabId} from "@/lib/nav/meeting-workspace-tab-config";
import {useMeetingWorkspaceSections} from "./MeetingWorkspaceSectionsContext";

type Props = {sectionId:MeetingWorkspaceTabId;title:string;children:ReactNode;lazy?:boolean};

// Keep activated forms mounted so switching areas preserves drafts and dirty guards.
export default function MeetingWorkspaceCollapsibleSection({sectionId,title,children,lazy=false}:Props) {
  const {highlightedSection,registerSectionHeading,registerSectionPanel,sectionScrollMarginPx,hasActivatedLazySection}=useMeetingWorkspaceSections();
  const domId=meetingWorkspaceSectionDomId(sectionId);
  const active=highlightedSection===sectionId;
  const setHeadingRef = useCallback(
    (el: HTMLHeadingElement | null) => {
      registerSectionHeading(sectionId, el);
    },
    [registerSectionHeading, sectionId],
  );

  const setPanelRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerSectionPanel(sectionId, el);
    },
    [registerSectionPanel, sectionId],
  );

  return (
    <section id={domId} hidden={!active} aria-labelledby={domId+"-heading"}
      className="min-w-0 scroll-mt-[var(--meeting-workspace-scroll-margin)]"
      style={{"--meeting-workspace-scroll-margin":sectionScrollMarginPx+"px"} as CSSProperties}
      data-testid={"meeting-workspace-section-"+sectionId} data-expanded={active}>
      <h2 ref={setHeadingRef} id={domId+"-heading"} tabIndex={-1} className="h-px overflow-hidden text-transparent">{title}</h2>
      <div ref={setPanelRef} className="min-w-0" data-testid={"meeting-workspace-panel-"+sectionId}>
        {(!lazy||active||hasActivatedLazySection(sectionId))&&children}
      </div>
    </section>
  );
}
