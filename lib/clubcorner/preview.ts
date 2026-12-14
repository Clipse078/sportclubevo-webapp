import { parseClubcornerMembers, parseClubcornerPlayers } from "./parse-exports";
import { reconcileClubcorner } from "./reconcile";
import { createAssignmentMapper, type TeamTarget, type FunctionTarget } from "./map-assignments";

export function buildClubcornerPreview(input:{
  members:Uint8Array; players:Uint8Array;
  teams:readonly TeamTarget[]; functions:readonly FunctionTarget[];
}) {
  return buildParsedClubcornerPreview({...input,members:parseClubcornerMembers(input.members),players:parseClubcornerPlayers(input.players)});
}

export function buildParsedClubcornerPreview(input:{
  members:ReturnType<typeof parseClubcornerMembers>;players:ReturnType<typeof parseClubcornerPlayers>;
  teams:readonly TeamTarget[];functions:readonly FunctionTarget[];
}) {
  const reconciled=reconcileClubcorner(input.members,input.players);
  const mapAssignments=createAssignmentMapper(input.teams,input.functions);
  const entries=reconciled.members.map(entry=>{
    const mapping=mapAssignments(entry);
    const m=entry.member;
    return { ...entry, ...mapping, hasContact: Boolean(m.email||m.businessEmail||m.guardians.some(g=>g.email)) };
  });
  const summary={
    members:entries.length,
    matchedPlayers:reconciled.matchedPassNumbers,
    unresolvedPlayers:reconciled.unresolved.length,
    unresolvedAssignments:entries.reduce((n,e)=>n+e.unresolved.length,0),
    missingContact:entries.filter(e=>!e.hasContact).length,
    players:entries.filter(e=>e.member.player.active).length,
    trainers:entries.filter(e=>e.member.trainer.active).length,
    staff:entries.filter(e=>e.member.staff.active).length,
    functionaries:entries.filter(e=>e.member.functionary.active).length,
    referees:entries.filter(e=>e.member.referee.active).length,
    miniReferees:entries.filter(e=>e.member.miniReferee.active).length,
    additionalMembers:entries.filter(e=>e.member.membership.active).length,
  };
  return {entries,unresolvedPlayers:reconciled.unresolved,summary,
    requiresReview:summary.unresolvedPlayers>0||summary.unresolvedAssignments>0||summary.missingContact>0,
    // A preview alone never authorizes persistence or communication.
    executionReady:false as const};
}


