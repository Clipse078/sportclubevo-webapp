import {parseClubcornerMembers,parseClubcornerPlayers} from "./parse-exports";
import {reconcileClubcorner} from "./reconcile";
import {guardianDraftId} from "./plan-new-guardians";

/** Local to this file pair. Never send an address back in the preview payload.
 * Only a directory guardian's own slot can supply an address. A different
 * registration address for that slot needs an explicit decision.
 */
export function guardianContactSuggestions(members: Uint8Array, players: Uint8Array) {
  const emails = new Map<string,string>();
  const names = new Map<string,string>();
  const records = reconcileClubcorner(parseClubcornerMembers(members), parseClubcornerPlayers(players));
  for (const {member, playerRows} of records.members) {
    for (const guardian of member.guardians) {
      const id = guardianDraftId({personId:member.personId,slot:guardian.sourceSlot});
      const name = guardian.name.trim();
      // A shared mailbox cannot disambiguate different guardians in the same slot.
      if(name && playerRows.some(row=>row.guardians.some(other=>
        other.sourceSlot===guardian.sourceSlot && other.name && other.name.trim().toLowerCase()!==name.toLowerCase()
      ))) continue;
      if(name && name.length<=200) names.set(id,name);
      const email = guardian.email.trim();
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const conflict = playerRows.some(row => row.guardians.some(other =>
        other.sourceSlot === guardian.sourceSlot && other.email &&
        other.email.trim().toLowerCase() !== email.toLowerCase()
      ));
      if (!conflict) emails.set(id, email);
    }
  }
  return {emails,names};
}
