import { createHash } from "node:crypto";

type NamedIdentity = { id: string; name: string; shortName?: string | null; alternativeName?: string | null };
type ExternalIdentity = NamedIdentity & { logoUrl?: string | null };
type ExternalTeamIdentity = ExternalIdentity & { externalClub: { id: string; logoUrl?: string | null } };

/** Minimal source identity shared by the actual match summary and live
 * personal-resource query. The digest is a freshness comparison, not authority. */
type MatchSourceIdentity = {
  id: string;
  tenantId: string | null;
  teamId: string | null;
  teamSeasonId: string | null;
  seasonId: string | null;
  status: string;
  reviewStage: string;
  updatedAt?: Date;
  homeAway: string | null;
  title: string;
  opponentName: string | null;
  startAt: Date;
  endAt: Date | null;
  team: NamedIdentity | null;
  opponentExternalClub: ExternalIdentity | null;
  matchExternalMapping: {
    id?: string; tenantId?: string; updatedAt?: Date;
    provider: string; externalMatchId: number; externalSeasonId: number;
    homeTeamId: string | null; awayTeamId: string | null;
    providerHomeTeamId: number; providerAwayTeamId: number;
    providerHomeTeamName: string | null; providerAwayTeamName: string | null;
    homeTeam: NamedIdentity | null; awayTeam: NamedIdentity | null;
    homeExternalTeam?: ExternalTeamIdentity | null; awayExternalTeam?: ExternalTeamIdentity | null;
  } | null;
};

const nameIdentity = (row: NamedIdentity | null | undefined) =>
  row ? [row.id, row.name, row.shortName ?? null, row.alternativeName ?? null] : null;
const externalIdentity = (row: ExternalIdentity | null | undefined) =>
  row ? [nameIdentity(row), row.logoUrl ?? null] : null;
const externalTeamIdentity = (row: ExternalTeamIdentity | null | undefined) =>
  row ? [externalIdentity(row), row.externalClub.id, row.externalClub.logoUrl ?? null] : null;

/** Use the actual original source row, never manufacture a proof from the
 * newer authorization read. This catches resource/mapping changes between
 * projection and validation. No private payload is included in the token. */
export function personalMatchSourceProof(row: MatchSourceIdentity): string | null {
  const mapping = row.matchExternalMapping;
  if (!row.tenantId || !row.updatedAt || (mapping &&
    (!mapping.id || mapping.tenantId !== row.tenantId || !mapping.updatedAt))) return null;
  return createHash("sha256").update(JSON.stringify([
    "personal-match-v1", row.id, row.tenantId, row.teamId, row.teamSeasonId, row.seasonId,
    row.status, row.reviewStage, row.updatedAt, row.homeAway, row.title, row.opponentName,
    row.startAt, row.endAt, nameIdentity(row.team), externalIdentity(row.opponentExternalClub),
    mapping ? [
      mapping.id, mapping.tenantId, mapping.updatedAt, mapping.provider, mapping.externalMatchId, mapping.externalSeasonId,
      mapping.homeTeamId, mapping.awayTeamId, mapping.providerHomeTeamId, mapping.providerAwayTeamId,
      mapping.providerHomeTeamName, mapping.providerAwayTeamName, nameIdentity(mapping.homeTeam),
      nameIdentity(mapping.awayTeam), externalTeamIdentity(mapping.homeExternalTeam), externalTeamIdentity(mapping.awayExternalTeam),
    ] : null,
  ])).digest("hex");
}
