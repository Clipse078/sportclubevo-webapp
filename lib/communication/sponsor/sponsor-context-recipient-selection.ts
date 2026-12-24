import { collectKnownEmailCandidates, normalizeCommunicationRecipientEmail, type KnownEmailCandidate } from "@/lib/communication/known-email-candidates";
import type { SponsorContextEmailSource } from "@/lib/communication/sponsor/sponsor-context-email-candidates";
import { containsReplyRoute } from "../record-route-privacy";

export const SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS = 25;
type Candidate = KnownEmailCandidate<SponsorContextEmailSource>;
type SelectionFailure = "INCOMPLETE_EVIDENCE" | "EMPTY_SELECTION" | "TOO_MANY" | "INVALID_ADDRESS" | "UNKNOWN_ADDRESS" | "CONTACT_OPTED_OUT" | "LINKED_PERSON_REQUIRES_CANONICAL_POLICY";
export type SponsorContextSelectionResult = { kind: "SELECTED"; recipients: Candidate[] } | { kind: "REJECTED"; reason: SelectionFailure };

/**
 * Pure evidence validation for the initial recipient-specific sponsor composer.
 * This is NOT authorization or a send route. The future server adapter must
 * re-resolve the full set from active tenant-owned data in a single consistent
 * read and preserve actor, sponsor and mailbox authorization plus canonical
 * preference/safeguarding policy. Never trust a client's completeness flag,
 * candidate sources, person link or opt-out state.
 *
 * Deduplicate addresses across all source rows, but retain every source for
 * policy and audit. If one duplicate source opts out or links a Person, another
 * company/billing source must not bypass that choice. Linked Persons require
 * the existing canonical recipient-resolution and safeguarding pipeline.
 */
export function validateSponsorContextRecipientSelection(input: {
  selectedEmails: readonly string[];
  completeServerCandidateEvidence: boolean;
  candidates: readonly Candidate[];
}): SponsorContextSelectionResult {
  const reject = (reason: SelectionFailure): SponsorContextSelectionResult => ({kind:"REJECTED",reason});
  if (!input.completeServerCandidateEvidence) return reject("INCOMPLETE_EVIDENCE");
  if (input.selectedEmails.length === 0) return reject("EMPTY_SELECTION");
  if (input.selectedEmails.length > SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS) return reject("TOO_MANY");

  const known = new Map(collectKnownEmailCandidates(
    input.candidates.flatMap(candidate => candidate.sources.map(source=>({email:candidate.email,source}))),
  ).map(candidate => [candidate.email,candidate]));
  const selected = new Map<string,Candidate>();
  for (const raw of input.selectedEmails) {
    if (typeof raw !== "string" || /[\x00-\x1f\x7f]/.test(raw)) return reject("INVALID_ADDRESS");
    const address = normalizeCommunicationRecipientEmail(raw);
    if (!address || containsReplyRoute(address)) return reject("INVALID_ADDRESS");
    const candidate = known.get(address);
    if (!candidate || !candidate.sources.length) return reject("UNKNOWN_ADDRESS");
    if (candidate.sources.some(source => source.kind === "CONTACT" && source.commercialEmailOptOut)) return reject("CONTACT_OPTED_OUT");
    if (candidate.sources.some(source => source.kind === "CONTACT" && source.linkedPerson)) return reject("LINKED_PERSON_REQUIRES_CANONICAL_POLICY");
    // Returned source list contains all origins, not only the source selected by the user.
    selected.set(address,candidate);
  }
  return {kind:"SELECTED",recipients:[...selected.values()]};
}

