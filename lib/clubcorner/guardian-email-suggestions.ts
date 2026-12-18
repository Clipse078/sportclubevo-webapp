import {parseClubcornerMembers,parseClubcornerPlayers} from "./parse-exports";
import {reconcileClubcorner} from "./reconcile";
import {guardianDraftId} from "./plan-new-guardians";

/** Local to this file pair. Never send an address back in the preview payload.
 * Only a directory guardian's own slot can supply an address. A different
 * registration address for that slot needs an explicit decision.
 */
export function guardianEmailSuggestions(members: Uint8Array, players: Uint8Array) {
  const result = new Map<string,string>();
  const records = reconcileClubcorner(parseClubcornerMembers(members), parseClubcornerPlayers(players));
  for (const {member, playerRows} of records.members) {
    for (const guardian of member.guardians) {
      const email = guardian.email.trim();
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const conflict = playerRows.some(row => row.guardians.some(other =>
        other.sourceSlot === guardian.sourceSlot && other.email &&
        other.email.trim().toLowerCase() !== email.toLowerCase()
      ));
      if (!conflict) result.set(guardianDraftId({personId:member.personId,slot:guardian.sourceSlot}), email);
    }
  }
  return result;
}
