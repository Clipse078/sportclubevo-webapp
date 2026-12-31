import TeamDocumentsClientShell from "@/components/admin/teams/documents/TeamDocumentsClientShell";
import type { TeamDocumentListItem } from "@/lib/teams/team-document-list";

type Props = {
  teamId: string;
  documents: TeamDocumentListItem[];
  canManageDocuments: boolean;
  initialDocumentId?: string | null;
};

/**
 * TEAM-COCKPIT-PREMIUM-01J-C — team document workspace entry point.
 */
export default function TeamDocumentsView({
  teamId,
  documents,
  canManageDocuments,
  initialDocumentId,
}: Props) {
  return (
    <TeamDocumentsClientShell
      teamId={teamId}
      initialDocumentId={initialDocumentId}
      documents={documents}
      canManageDocuments={canManageDocuments}
    />
  );
}
