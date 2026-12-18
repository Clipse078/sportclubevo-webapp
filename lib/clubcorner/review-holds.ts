import {createHash} from "node:crypto";
/** A held reference must round-trip through the read-only history projection. */
export const validClubcornerHoldText=(v:unknown):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=200&&!/[\u0000-\u001f\u007f]/.test(v);
export type ClubcornerSourceReview={
 version:1;membersSha256:string;playersSha256:string;sourcePeople:number;
 heldPeople:{personId:string;reasons:string[]}[];
 heldPlayers:{passNumber:string;reason:string}[];
};
/** Server-derived manifest. Never accepts client-supplied identities or reasons. */
export function buildClubcornerSourceReview(files:{members:Uint8Array;players:Uint8Array},rows:readonly {personId:string;reasons:readonly string[]}[],players:readonly {passNumber:string;reason:string}[]):ClubcornerSourceReview{
 const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
 return {version:1,membersSha256:hash(files.members),playersSha256:hash(files.players),sourcePeople:rows.length,
 heldPeople:rows.filter(r=>r.reasons.length).map(r=>({personId:r.personId,reasons:[...new Set(r.reasons)].sort()})).sort((a,b)=>a.personId.localeCompare(b.personId)),
 heldPlayers:players.map(p=>({...p})).sort((a,b)=>a.passNumber.localeCompare(b.passNumber))};
}
/** Replays know the committed count but no longer have the included source IDs. */
export function isClubcornerSourceReview(raw:unknown,includedCount:number,includedIds?:ReadonlySet<string>):raw is ClubcornerSourceReview{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;
 const value=raw as ClubcornerSourceReview;
 if(!value||value.version!==1||!Number.isInteger(value.sourcePeople)||value.sourcePeople<1||value.sourcePeople>2000||![value.membersSha256,value.playersSha256].every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v))||!Array.isArray(value.heldPeople)||!Array.isArray(value.heldPlayers)||value.heldPeople.length>2000||value.heldPlayers.length>12000)return false;
 const heldIds=new Set<string>(),passes=new Set<string>();
 const text=validClubcornerHoldText;
 for(const row of value.heldPeople){
  if(!row||!text(row.personId)||includedIds?.has(row.personId)||heldIds.has(row.personId)||!Array.isArray(row.reasons)||!row.reasons.length||row.reasons.length>40||!row.reasons.every(text))return false;
  heldIds.add(row.personId);
 }
 for(const row of value.heldPlayers){if(!row||!text(row.passNumber)||!text(row.reason)||passes.has(row.passNumber))return false;passes.add(row.passNumber);}
 return includedCount+heldIds.size===value.sourcePeople;
}
/** Bound immutable provenance is included in the transaction fingerprint and audit. */
export function validateClubcornerSourceReview(value:ClubcornerSourceReview|undefined,includedIds:readonly string[]):ClubcornerSourceReview|undefined{
 if(value===undefined)return;
 const ids=new Set(includedIds);
 if(ids.size!==includedIds.length||!isClubcornerSourceReview(value,ids.size,ids))throw Error("Invalid Clubcorner hold review");
 return value;
}
