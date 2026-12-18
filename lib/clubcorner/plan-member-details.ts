import type { parseClubcornerMembers } from "./parse-exports";
type Member = ReturnType<typeof parseClubcornerMembers>[number];
export type MembershipKind = "ACTIVE_MEMBER" | "PASSIVE_MEMBER" | "HONORARY_MEMBER" | "OTHER";
type MembershipStatus = "ACTIVE" | "INACTIVE" | "ENDED";
export type ExistingMembership = { id:string; membershipType:MembershipKind; status:MembershipStatus; startsAt:string };
export type ExistingGuardianLink = { guardianPersonId:string; relationshipType:string; isPrimary:boolean };
export type DetailReview = { area:"membership"|"guardian"; source:string; reason:string };
const norm=(s:string)=>s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export function normalizeClubcornerMembershipDate(value:string):string|null {
 const iso=value.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,(_,d,m,y)=>y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0"));
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
 const parsed=new Date(iso+"T00:00:00Z");
 return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===iso?iso:null;
}

/** Pure review plan. Does not create guardian people, infer membership from sport
 * roles, end missing memberships, grant access, or alter existing relations.
 * All supplied existing IDs must have been loaded for the active tenant/subject.
 */
export function planClubcornerMemberDetails(member:Member,options:{
 today:string;
 subjectPersonId:string|null;
 membershipTypes:readonly {source:string;target:MembershipKind}[];
 existingMemberships:readonly ExistingMembership[];
 guardianResolutions:readonly {slot:number;guardianPersonId:string}[];
 tenantGuardianPersonIds:readonly string[];
 existingGuardianLinks:readonly ExistingGuardianLink[];
}) {
 if(normalizeClubcornerMembershipDate(options.today)!==options.today)throw Error("Invalid planning date");
 const issues:DetailReview[]=[];
 const memberships:{action:"create"|"link";existingId?:string;sourceType:string;membershipType:MembershipKind;status:"ACTIVE"|"INACTIVE";startsAt:string}[]=[];
 const guardians:{action:"create"|"link";guardianPersonId:string;relationshipType:"LEGAL_GUARDIAN";isPrimary:boolean;sourceSlot:number}[]=[];
 const source=member.membership;
 if(source.active||source.type.trim()||source.since.trim()) {
  const types=[...new Set(options.membershipTypes.filter(t=>norm(t.source)===norm(source.type)).map(t=>t.target))];
  const startsAt=normalizeClubcornerMembershipDate(source.since);
  const fail=(reason:string)=>issues.push({area:"membership",source:source.type,reason});
  if(types.length!==1||!["ACTIVE_MEMBER","PASSIVE_MEMBER","HONORARY_MEMBER","OTHER"].includes(types[0]))fail(types.length>1?"ambiguous-membership-type":"unmapped-membership-type");
  if(!startsAt||startsAt<"1800-01-01"||startsAt>options.today)fail("missing-or-invalid-membership-start");
  if(types.length===1&&startsAt&&startsAt>="1800-01-01"&&startsAt<=options.today&&![...issues].some(i=>i.area==="membership")) {
   const status=source.active?"ACTIVE" as const:"INACTIVE" as const;
   const existing=options.existingMemberships.filter(m=>m.membershipType===types[0]);
   if(existing.length===1&&existing[0].startsAt===startsAt&&existing[0].status===status)memberships.push({action:"link",existingId:existing[0].id,sourceType:source.type,membershipType:types[0],status,startsAt});
   else if(existing.length)fail("existing-membership-needs-review");
   else memberships.push({action:"create",sourceType:source.type,membershipType:types[0],status,startsAt});
  }
 }
 const available=new Set(options.tenantGuardianPersonIds);
 const targets=new Set<string>();
 for(const guardian of member.guardians) {
  // New parsers preserve the original export slot even when slot 1 is blank.
  const slot=guardian.sourceSlot;
  const fail=(reason:string)=>issues.push({area:"guardian",source:String(slot),reason});
  const resolutions=options.guardianResolutions.filter(r=>r.slot===slot);
  if(resolutions.length!==1){fail(resolutions.length?"ambiguous-guardian-resolution":"guardian-person-review-required");continue;}
  const id=resolutions[0].guardianPersonId;
  if(!available.has(id)||id===options.subjectPersonId){fail("invalid-guardian-person");continue;}
  if(targets.has(id)){fail("duplicate-guardian-target");continue;}
  targets.add(id);
  const existing=options.existingGuardianLinks.filter(g=>g.guardianPersonId===id);
  if(existing.length>1||existing.some(g=>g.relationshipType!=="LEGAL_GUARDIAN")){fail("existing-guardian-link-needs-review");continue;}
  if(!existing.length&&slot===1&&options.existingGuardianLinks.some(g=>g.isPrimary)){fail("existing-primary-guardian-needs-review");continue;}
  guardians.push({action:existing.length?"link":"create",guardianPersonId:id,relationshipType:"LEGAL_GUARDIAN",isPrimary:existing[0]?.isPrimary??slot===1,sourceSlot:slot});
 }
 return {memberships,guardians,issues,requiresReview:issues.length>0,executionReady:false as const};
}


