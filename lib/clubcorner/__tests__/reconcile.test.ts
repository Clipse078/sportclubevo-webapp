import { describe, expect, it } from "vitest";
import { reconcileClubcorner } from "../reconcile";
import type { parseClubcornerMembers, parseClubcornerPlayers } from "../parse-exports";
type Member=ReturnType<typeof parseClubcornerMembers>[number];
type Player=ReturnType<typeof parseClubcornerPlayers>[number];
const member=(personId:string):Member=>({personId,firstName:"Test",lastName:"Müller",birthDate:"01.01.2000"} as Member);
const player=(passNumber:string,teamId:string):Player=>({passNumber,teamId,firstName:"test",lastName:"Müller",birthDate:"2000-01-01"} as Player);
describe("identity reconciliation",()=>{
 it("preserves multiple assignments for one pass",()=>{
 const r=reconcileClubcorner([member("1")],[player("a","10"),player("a","20")]);
 expect(r.matchedPassNumbers).toBe(1);expect(r.members[0].playerRows).toHaveLength(2);
 });
 it("rejects ambiguous identities",()=>{
 const r=reconcileClubcorner([member("1"),member("2")],[player("a","10")]);
 expect(r.unresolved[0].reason).toBe("ambiguous");expect(r.matchedPassNumbers).toBe(0);
 });
 it("rejects competing pass numbers",()=>{
 const r=reconcileClubcorner([member("1")],[player("a","10"),player("b","20")]);
 expect(r.unresolved).toHaveLength(2);expect(r.matchedPassNumbers).toBe(0);
 });
 it("rejects invalid dates",()=>{
 const r=reconcileClubcorner([member("1")],[{...player("a","10"),birthDate:"31.02.2000"}]);
 expect(r.unresolved[0].reason).toBe("missing-identity");
 });
});
