import type { SponsorContractStatus } from "@prisma/client";

const LABELS: Record<SponsorContractStatus, string> = {
  DRAFT: "Entwurf",
  ACTIVE: "Aktiv",
  PAUSED: "Pausiert",
  TERMINATED: "Beendet",
};

export function presentSponsorContractStatus(status: SponsorContractStatus): string {
  return LABELS[status] ?? status;
}

export const SPONSOR_CONTRACT_STATUS_OPTIONS: SponsorContractStatus[] = [
  "DRAFT",
  "ACTIVE",
  "PAUSED",
  "TERMINATED",
];