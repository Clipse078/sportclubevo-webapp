"use client";

import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { MeetingLiveData } from "@/lib/meetings/queries";
import MeetingProtocolApprovalSection from "@/components/admin/meetings/approval/MeetingProtocolApprovalSection";
import MeetingGovernanceBanner from "@/components/admin/meetings/MeetingGovernanceBanner";
import type { MeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";

type Props = {
  meeting: MeetingLiveData;
  slug: string;
  canManage: boolean;
  actorPersonId: string | null;
  approvalWorkspaceData: MeetingApprovalWorkspaceData;
  fmtCfg: TenantFormatConfig;
};


export default function MeetingWorkspaceDetailsSection({
  meeting, canManage, actorPersonId, approvalWorkspaceData,
}: Props) {
  return (
    <div className="space-y-4" data-testid="meeting-section-sitzungsdetails">
      {meeting.description && <div className="space-y-1">
        <h3 className="text-sm font-semibold">Beschreibung</h3>
        <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{meeting.description}</p>
      </div>}
      <MeetingGovernanceBanner meeting={meeting} />
      <MeetingProtocolApprovalSection meeting={meeting} canManage={canManage} actorPersonId={actorPersonId} approvalData={approvalWorkspaceData} />
    </div>
  );
}
