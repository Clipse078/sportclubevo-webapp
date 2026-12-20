import type {PrismaClient} from "@prisma/client";
import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot} from "../people/import-contacts";
import {normalizedConsentEmail} from "../consent/email-code-core";
import {validateCampaignSelection} from "../consent/campaign-recipient-review";
import {CLUBCORNER_ENTRY_LIMIT} from "./upload-contract";
import {isClubcornerSourceReview} from "./review-holds";

type ReadyContact={subjectPersonId:string;email:string};
type SnapshotRow={personId:string;snapshotId:string;snapshot:{id:string;personId:string;source:string;externalPersonId:string;fingerprint:string;contactJson:unknown}};
export type ContactCoverageSubject={personId:string;state:"REVIEWED";known:number;covered:number;unverified:number}|{personId:string;state:"NOT_IN_REVIEW"};
export type CurrentContactCoverage={state:"UNAVAILABLE"}|{
 state:"REVIEWED";reviewedAt:string;subjects:ContactCoverageSubject[];
 known:number;covered:number;unverified:number;notInReview:number;
};
const unavailable:CurrentContactCoverage={state:"UNAVAILABLE"};
const maxVariants=CLUBCORNER_ENTRY_LIMIT+1;

export function currentContactManifest(summary:unknown):{peopleCount:number;snapshotCount:number}|null{
 if(!summary||typeof summary!=="object"||Array.isArray(summary))return null;
 const value=summary as Record<string,unknown>,manifest=value.contactReview as Record<string,unknown>|null;
 if(!manifest||typeof manifest!=="object"||Array.isArray(manifest)||manifest.version!==1)return null;
 const peopleCount=manifest.peopleCount,snapshotCount=manifest.snapshotCount;
 if(typeof peopleCount!=="number"||!Number.isSafeInteger(peopleCount)||peopleCount<1||peopleCount>2000||
  typeof snapshotCount!=="number"||!Number.isSafeInteger(snapshotCount)||snapshotCount<peopleCount||snapshotCount>peopleCount*maxVariants||
  value.version!==1||value.people!==peopleCount||!isClubcornerSourceReview(value.sourceReview,peopleCount))return null;
 return {peopleCount,snapshotCount};
}

/** Compare exact current source subject/address pairs with existing READY routes.
 * Only counts and selected subject ids leave this function; never expose an
 * archived address, infer a responder, or treat a verified sibling as authority.
 */
export function summarizeCurrentContactCoverage(scope:{source:string;reviewedAt:string;personIds:readonly string[]},rows:readonly SnapshotRow[],ready:readonly ReadyContact[]):CurrentContactCoverage{
 const ids=new Set(validateCampaignSelection(scope.personIds));
 if(rows.length>ids.size*maxVariants||!/^CLUBCORNER:\d{1,12}$/.test(scope.source))return unavailable;
 const addresses=new Map<string,Set<string>>(),counts=new Map<string,number>(),owners=new Map<string,string>(),subjectsByExternal=new Map<string,string>(),seen=new Set<string>(),readyByPerson=new Map<string,Set<string>>();
 for(const route of ready){
  const email=normalizedConsentEmail(route.email.normalize("NFC"));
  if(!ids.has(route.subjectPersonId)||!email)return unavailable;
  const contacts=readyByPerson.get(route.subjectPersonId)??new Set<string>();
  contacts.add(email);readyByPerson.set(route.subjectPersonId,contacts);
 }
 for(const row of rows){
  const snapshot=row.snapshot;
  if(!ids.has(row.personId)||!snapshot||snapshot.id!==row.snapshotId||snapshot.personId!==row.personId||snapshot.source!==scope.source||
   !snapshot.externalPersonId||seen.has(row.snapshotId))return unavailable;
  seen.add(row.snapshotId);
  const priorOwner=owners.get(row.personId);
  if(priorOwner!==undefined&&priorOwner!==snapshot.externalPersonId)return unavailable;
  const priorSubject=subjectsByExternal.get(snapshot.externalPersonId);
  if(priorSubject!==undefined&&priorSubject!==row.personId)return unavailable;
  owners.set(row.personId,snapshot.externalPersonId);subjectsByExternal.set(snapshot.externalPersonId,row.personId);
  const count=(counts.get(row.personId)??0)+1;if(count>maxVariants)return unavailable;counts.set(row.personId,count);
  try{
   const data=normalizeImportContactSnapshot(snapshot.contactJson);
   if(createHash("sha256").update(JSON.stringify(data)).digest("hex")!==snapshot.fingerprint)return unavailable;
   const contacts=addresses.get(row.personId)??new Set<string>();
   for(const value of [data.emails.private,data.emails.business,...data.guardians.map(g=>g.email)]){
    if(!value)continue;
    const email=normalizedConsentEmail(value);
    if(!email)return unavailable;
    contacts.add(email);
   }
   addresses.set(row.personId,contacts);
  }catch{return unavailable;}
 }
 let known=0,covered=0,unverified=0,notInReview=0;
 const subjects:ContactCoverageSubject[]=scope.personIds.map(personId=>{
  const contacts=addresses.get(personId);
  if(!contacts){notInReview++;return {personId,state:"NOT_IN_REVIEW"};}
  const verified=readyByPerson.get(personId),matched=[...contacts].filter(email=>verified?.has(email)).length;
  known+=contacts.size;covered+=matched;unverified+=contacts.size-matched;
  return {personId,state:"REVIEWED",known:contacts.size,covered:matched,unverified:contacts.size-matched};
 });
 return {state:"REVIEWED",reviewedAt:scope.reviewedAt,subjects,known,covered,unverified,notInReview};
}

/** Internal read-only worker. Caller must freshly authorize tenant, contact view
 * and invitation review. Never used by preparation, issuing links or sending.
 * The most recent completed graph must itself carry the current-review proof;
 * no fallback to older runs, to unlinked archives or to a different tenant.
 */
export async function readCurrentClubcornerContactCoverage(db:Pick<PrismaClient,"$transaction">,tenantId:string,personIds:string[],ready:ReadyContact[]):Promise<CurrentContactCoverage>{
 const ids=validateCampaignSelection(personIds);
 if(!tenantId.trim())return unavailable;
 return db.$transaction(async tx=>{
  const run=await tx.clubcornerImportRun.findFirst({where:{tenantId,AND:[{source:{startsWith:"CLUBCORNER:"}},{source:{endsWith:":GRAPH"}}]},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,source:true,createdAt:true,summaryJson:true}});
  if(!run||!/^CLUBCORNER:\d{1,12}:GRAPH$/.test(run.source))return unavailable;
  const manifest=currentContactManifest(run.summaryJson);
  if(!manifest)return unavailable;
  const where={tenantId,importRunId:run.id};
  const [count,rows]=await Promise.all([
   tx.clubcornerContactReviewSnapshot.count({where}),
   tx.clubcornerContactReviewSnapshot.findMany({where:{...where,personId:{in:ids}},take:ids.length*maxVariants+1,select:{personId:true,snapshotId:true,snapshot:{select:{id:true,personId:true,source:true,externalPersonId:true,fingerprint:true,contactJson:true}}}})
  ]);
  if(count!==manifest.snapshotCount||rows.length>count||new Set(rows.map(r=>r.personId)).size>manifest.peopleCount)return unavailable;
  return summarizeCurrentContactCoverage({source:run.source.slice(0,-6),reviewedAt:run.createdAt.toISOString(),personIds:ids},rows,ready);
 },{isolationLevel:"RepeatableRead"});
}
