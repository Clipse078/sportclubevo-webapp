import type { TeamAudiencePreset } from "./team-audience-presets";

export type TeamWorkspaceKind = "ANNOUNCEMENT" | "ALERT";
export type TeamWorkspaceDraftInput = {
  id?: string;
  revision?: string;
  kind: TeamWorkspaceKind;
  subject: string;
  bodyText: string;
  audiencePreset: TeamAudiencePreset;
  acknowledgementRequired: boolean;
};
export type TeamWorkspaceDraft = Omit<TeamWorkspaceDraftInput, "id" | "revision"> & {
  id: string;
  revision: string;
};
export type TeamWorkspaceAudiencePreview = { accounts: number; viaGuardian: number };
export type TeamWorkspaceDocument = { id: string; title: string };
export type TeamCommunicationWorkspaceData = {
  teamName: string;
  seasonName: string | null;
  draftOnly: boolean;
  drafts: TeamWorkspaceDraft[];
  documents: TeamWorkspaceDocument[] | null;
  canManageDocuments: boolean;
};
