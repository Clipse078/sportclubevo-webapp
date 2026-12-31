export type AdmissionReview = {
  entryId: string;
  personId: string;
  personName: string;
  player: boolean;
  destination: { teamId: string; teamSeasonId: string; teamName: string; seasonName: string; orgUnitName: string | null } | null;
  birthYear: number | null;
  allowedBirthYears: number[];
  guardianCount: number | null;
  category: { id: string; name: string; source: "team" | "organisation" } | null;
  tariffLinks: number | null;
  revision: string;
};
