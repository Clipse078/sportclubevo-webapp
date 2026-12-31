import TeamDocumentsView from "@/components/admin/teams/documents/TeamDocumentsView";
import { getTeamDocumentListItems } from "@/lib/teams/team-document-list";
import { requireTeamDocumentAccess } from "@/lib/teams/team-document-auth";

type Props = {
  params: Promise<{ teamId: string }>;
  searchParams?: Promise<{ documentId?: string }>;
};

export default async function TeamDokumentePage({ params, searchParams }: Props) {
  const { teamId } = await params;
  const access = await requireTeamDocumentAccess(teamId);
  const documents = await getTeamDocumentListItems(access.tenantId, teamId);
  const requestedId = (await searchParams)?.documentId;
  const initialDocumentId = documents.find(document => document.id === requestedId)?.id ?? null;

  return (
    <TeamDocumentsView
      key={initialDocumentId ?? teamId}
      teamId={teamId}
      initialDocumentId={initialDocumentId}
      documents={documents}
      canManageDocuments={access.canManageDocuments}
    />
  );
}
