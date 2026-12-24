import { z } from "zod";

/** Keep the established registration email validation/normalization for all contexts. */
const recipientEmailSchema = z.string().trim().max(320).email();

export function normalizeCommunicationRecipientEmail(email: string | null | undefined): string | null {
  const parsed = recipientEmailSchema.safeParse(email);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

export type KnownEmailCandidate<Source> = {
  email: string;
  sources: Source[];
};

/**
 * Resolve addresses only; not a send authorization or delivery eligibility check.
 * Retain every origin for display, policy evaluation and immutable send snapshots.
 */
export function collectKnownEmailCandidates<Source>(
  entries: readonly { email: string | null | undefined; source: Source }[],
): KnownEmailCandidate<Source>[] {
  const byAddress = new Map<string, KnownEmailCandidate<Source>>();
  for (const entry of entries) {
    const email = normalizeCommunicationRecipientEmail(entry.email);
    if (!email) continue;
    const existing = byAddress.get(email);
    if (existing) existing.sources.push(entry.source);
    else byAddress.set(email, { email, sources: [entry.source] });
  }
  return [...byAddress.values()];
}
