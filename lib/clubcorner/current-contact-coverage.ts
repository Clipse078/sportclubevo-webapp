import type {Prisma,PrismaClient} from "@prisma/client";
import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot,type PersonImportContactSnapshot} from "../people/import-contacts";
import {normalizedConsentEmail} from "../consent/email-code-core";
import {validateCampaignSelection} from "../consent/campaign-recipient-review";
import {CLUBCORNER_ENTRY_LIMIT} from "./upload-contract";
import {isClubcornerSourceReview,type ClubcornerSourceReview} from "./review-holds";

type ReadyContact={subjectPersonId:string;email:string};
type SnapshotRow={personId:string;snapshotId:string;snapshot:{id:string;personId:string;source:string;externalPersonId:string;fingerprint:string;contactJson:unknown}};
export type ContactCoverageSubject={personId:string;state:"REVIEWED";known:number;covered:number;unverified:number}|{personId:string;state:"NOT_IN_REVIEW"};
export type CurrentContactCoverage={state:"UNAVAILABLE"}|{
 state:"REVIEWED";reviewedAt:string;subjects:ContactCoverageSubject[];
 known:number;covered:number;unverified:number;notInReview:number;
};
type SourceReviewRef={reviewRunId:string;subjectBindingDigest:string};
export type CurrentClubcornerSourceMailbox={state:"CURRENT_SOURCE";review:SourceReviewRef}|
 {state:"UNAVAILABLE"|"NOT_IN_REVIEW"|"NOT_IN_SOURCE"|"STALE_REVIEW"};
const unavailable={state:"UNAVAILABLE"} as const;
const maxVariants=CLUBCORNER_ENTRY_LIMIT+1;

type ContactBinding={personId:string;snapshotId:string;fingerprint:string};
type SubjectBinding=[personId:string,snapshotCount:number,digest:string];
type ContactReviewManifest={version:2;peopleCount:number;snapshotCount:number;subjectBindings:SubjectBinding[]};
const validId=(value:unknown):value is string=>typeof value==="string"&&!!value.trim()&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
const validHash=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const ordered=(a:string,b:string)=>a<b?-1:a>b?1:0;
function groupBindings(refs:readonly ContactBinding[]){
 const groups=new Map<string,ContactBinding[]>(),seen=new Set<string>();
 for(const ref of refs){
  if(!validId(ref.personId)||!validId(ref.snapshotId)||!validHash(ref.fingerprint)||seen.has(ref.snapshotId))return null;
  seen.add(ref.snapshotId);
  const group=groups.get(ref.personId)??[];group.push(ref);
  if(group.length>maxVariants)return null;groups.set(ref.personId,group);
 }
 return groups;
}
function bindingDigest(tenantId:string,source:string,personId:string,refs:readonly ContactBinding[]){
 const pairs=refs.map(ref=>[ref.snapshotId,ref.fingerprint]).sort((a,b)=>ordered(a[0],b[0]));
 return createHash("sha256").update(JSON.stringify(["sce-current-contact-bindings-v2",tenantId,source,personId,pairs])).digest("hex");
}
/** Internal exact review provenance; no additional raw addresses or identity/authority claims. */
export function createCurrentContactReviewManifest(tenantId:string,source:string,peopleCount:number,refs:readonly ContactBinding[]):ContactReviewManifest{
 if(!validId(tenantId)||!/^CLUBCORNER:\d{1,12}:GRAPH$/.test(source)||!Number.isSafeInteger(peopleCount)||peopleCount<1||peopleCount>2000||
  refs.length<peopleCount||refs.length>peopleCount*maxVariants)throw Error("Invalid current contact review bindings");
 const groups=groupBindings(refs);
 if(!groups||groups.size!==peopleCount)throw Error("Invalid current contact review bindings");
 const subjectBindings:SubjectBinding[]=[...groups].sort(([a],[b])=>ordered(a,b)).map(([personId,group])=>[personId,group.length,bindingDigest(tenantId,source,personId,group)]);
 return {version:2,peopleCount,snapshotCount:refs.length,subjectBindings};
}
export function currentContactManifest(summary:unknown):ContactReviewManifest|null{
 if(!summary||typeof summary!=="object"||Array.isArray(summary))return null;
 const value=summary as Record<string,unknown>,manifest=value.contactReview as Record<string,unknown>|null;
 if(!manifest||typeof manifest!=="object"||Array.isArray(manifest)||manifest.version!==2)return null;
 const peopleCount=manifest.peopleCount,snapshotCount=manifest.snapshotCount;
 if(typeof peopleCount!=="number"||!Number.isSafeInteger(peopleCount)||peopleCount<1||peopleCount>2000||
  typeof snapshotCount!=="number"||!Number.isSafeInteger(snapshotCount)||snapshotCount<peopleCount||snapshotCount>peopleCount*maxVariants||
  value.version!==1||value.people!==peopleCount||!isClubcornerSourceReview(value.sourceReview,peopleCount)||
  !Array.isArray(manifest.subjectBindings)||manifest.subjectBindings.length!==peopleCount)return null;
 const subjectBindings:SubjectBinding[]=[],seen=new Set<string>();let total=0;
 for(const binding of manifest.subjectBindings){
  if(!Array.isArray(binding)||binding.length!==3||!validId(binding[0])||seen.has(binding[0])||typeof binding[1]!=="number"||
   !Number.isSafeInteger(binding[1])||binding[1]<1||binding[1]>maxVariants||!validHash(binding[2]))return null;
  seen.add(binding[0]);total+=binding[1];subjectBindings.push([binding[0],binding[1],binding[2]]);
 }
 return total===snapshotCount?{version:2,peopleCount,snapshotCount,subjectBindings}:null;
}

/** Validate the complete selected snapshot set before using any mailbox. */
function validatedSnapshotMailboxes(source:string,ids:ReadonlySet<string>,rows:readonly SnapshotRow[]){
 if(rows.length>ids.size*maxVariants||!/^CLUBCORNER:\d{1,12}$/.test(source))return null;
 const addresses=new Map<string,Set<string>>(),counts=new Map<string,number>(),owners=new Map<string,string>(),subjectsByExternal=new Map<string,string>(),seen=new Set<string>();
 for(const row of rows){
  const snapshot=row.snapshot;
  if(!ids.has(row.personId)||!snapshot||snapshot.id!==row.snapshotId||snapshot.personId!==row.personId||snapshot.source!==source||
   !snapshot.externalPersonId||seen.has(row.snapshotId))return null;
  seen.add(row.snapshotId);
  const priorOwner=owners.get(row.personId);
  if(priorOwner!==undefined&&priorOwner!==snapshot.externalPersonId)return null;
  const priorSubject=subjectsByExternal.get(snapshot.externalPersonId);
  if(priorSubject!==undefined&&priorSubject!==row.personId)return null;
  owners.set(row.personId,snapshot.externalPersonId);subjectsByExternal.set(snapshot.externalPersonId,row.personId);
  const count=(counts.get(row.personId)??0)+1;if(count>maxVariants)return null;counts.set(row.personId,count);
  try{
   const data=normalizeImportContactSnapshot(snapshot.contactJson);
   if(createHash("sha256").update(JSON.stringify(data)).digest("hex")!==snapshot.fingerprint)return null;
   // The v1 fingerprint normalizes text to NFC. Never let normalization
   // authenticate a raw mailbox with a different consent-delivery identity.
   const raw=snapshot.contactJson as PersonImportContactSnapshot;
   const mailboxChanged=(original:string,archived:string)=>original!==archived&&normalizedConsentEmail(original)!==normalizedConsentEmail(archived);
   if(mailboxChanged(raw.emails.private,data.emails.private)||mailboxChanged(raw.emails.business,data.emails.business)||
    data.guardians.some((guardian,index)=>mailboxChanged(raw.guardians[index].email,guardian.email)))return null;
   const contacts=addresses.get(row.personId)??new Set<string>();
   for(const value of [data.emails.private,data.emails.business,...data.guardians.map(g=>g.email)]){
    if(!value)continue;
    const email=normalizedConsentEmail(value);
    if(!email)return null;
    contacts.add(email);
   }
   addresses.set(row.personId,contacts);
  }catch{return null;}
 }
 return addresses;
}

/** Compare exact current source subject/address pairs with existing READY routes.
 * Only counts and selected subject ids leave this function; never expose an
 * archived address, infer a responder, or treat a verified sibling as authority.
 */
export function summarizeCurrentContactCoverage(scope:{source:string;reviewedAt:string;personIds:readonly string[]},rows:readonly SnapshotRow[],ready:readonly ReadyContact[]):CurrentContactCoverage{
 const ids=new Set(validateCampaignSelection(scope.personIds));
 const addresses=validatedSnapshotMailboxes(scope.source,ids,rows);
 if(!addresses)return unavailable;
 const readyByPerson=new Map<string,Set<string>>();
 for(const route of ready){
  // Delivery preserves the exact mailbox local part; do not NFC-fold an
  // already reviewed route into a different archived destination.
  const email=normalizedConsentEmail(route.email);
  if(!ids.has(route.subjectPersonId)||!email)return unavailable;
  const contacts=readyByPerson.get(route.subjectPersonId)??new Set<string>();
  contacts.add(email);readyByPerson.set(route.subjectPersonId,contacts);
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

export type CurrentReviewReader=Pick<Prisma.TransactionClient,"clubcornerImportRun"|"clubcornerContactReviewSnapshot">;
/** Must run inside one repeatable-read or serializable transaction. */
async function readSelectedCurrentReview(tx:CurrentReviewReader,tenantId:string,ids:string[]){
  const run=await tx.clubcornerImportRun.findFirst({where:{tenantId,AND:[{source:{startsWith:"CLUBCORNER:"}},{source:{endsWith:":GRAPH"}}]},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,source:true,createdAt:true,summaryJson:true}});
  if(!run||!validId(run.id)||!/^CLUBCORNER:\d{1,12}:GRAPH$/.test(run.source))return null;
  const manifest=currentContactManifest(run.summaryJson);
  if(!manifest)return null;
  const where={tenantId,importRunId:run.id};
  const [count,rows]=await Promise.all([
   tx.clubcornerContactReviewSnapshot.count({where}),
   tx.clubcornerContactReviewSnapshot.findMany({where:{...where,personId:{in:ids}},take:ids.length*maxVariants+1,select:{personId:true,snapshotId:true,snapshot:{select:{id:true,personId:true,source:true,externalPersonId:true,fingerprint:true,contactJson:true}}}})
  ]);
  if(count!==manifest.snapshotCount||rows.length>count||rows.length>ids.length*maxVariants)return null;
  const selected=new Set(ids);
  // currentContactManifest has already validated the sourceReview shape and counts.
  // A locally recorded hold is incompatible with using that exact external
  // identity's snapshots as reviewed routing evidence, even if all digests match.
  // Holds on unrelated identities do not affect this selected-subject check.
  const heldIds=new Set((run.summaryJson as unknown as {sourceReview:ClubcornerSourceReview}).sourceReview.heldPeople.map(person=>person.personId));
  if(rows.some(row=>!selected.has(row.personId)||!row.snapshot||heldIds.has(row.snapshot.externalPersonId)))return null;
  const groups=groupBindings(rows.map(row=>({personId:row.personId,snapshotId:row.snapshotId,fingerprint:row.snapshot.fingerprint})));
  if(!groups)return null;
  const expected=new Map(manifest.subjectBindings.map(([personId,amount,digest])=>[personId,{amount,digest}]));
  for(const personId of ids){
   const group=groups.get(personId),binding=expected.get(personId);
   if(!group&&!binding)continue; // a genuinely held/not-reviewed subject
   if(!group||!binding||group.length!==binding.amount||
    bindingDigest(tenantId,run.source,personId,group)!==binding.digest)return null;
  }
  return {run,rows,expected};
}

/** Internal read-only worker. Caller must freshly authorize tenant, contact view
 * and invitation review. Never used by preparation, issuing links or sending.
 * The most recent completed graph must itself carry the current-review proof;
 * no fallback to older runs, to unlinked archives or to a different tenant.
 */
export async function readCurrentClubcornerContactCoverage(db:Pick<PrismaClient,"$transaction">,tenantId:string,personIds:string[],ready:ReadyContact[]):Promise<CurrentContactCoverage>{
 const ids=validateCampaignSelection(personIds);
 if(!validId(tenantId))return unavailable;
 return db.$transaction(async tx=>{
  const current=await readSelectedCurrentReview(tx,tenantId,ids);
  if(!current)return unavailable;
  return summarizeCurrentContactCoverage({source:current.run.source.slice(0,-6),reviewedAt:current.run.createdAt.toISOString(),personIds:ids},current.rows,ready);
 },{isolationLevel:"RepeatableRead"});
}

/** Internal source membership check for an additional mailbox, NOT a grant of
 * responder identity, authority, active-person status or permission to send.
 * Call only after tenant/contact authorization, inside the caller's same
 * repeatable-read or serializable transaction. A future route must separately
 * bind the exact mailbox (using the existing keyed recipient binding), verified
 * responder and approved wording. The review reference alone is not a mailbox
 * token: always rerun this check for the requested address on every use.
 * No raw address, source identity, snapshot content or authority leaves here.
 */
export async function checkCurrentClubcornerSourceMailbox(tx:CurrentReviewReader,scope:{tenantId:string;subjectPersonId:string;email:string;expectedReview?:SourceReviewRef}):Promise<CurrentClubcornerSourceMailbox>{
 const {tenantId,subjectPersonId,expectedReview}=scope;
 const email=normalizedConsentEmail(scope.email);
 if(!validId(tenantId)||!validId(subjectPersonId)||!email||expectedReview!==undefined&&(!expectedReview||!validId(expectedReview.reviewRunId)||!validHash(expectedReview.subjectBindingDigest)))return unavailable;
 const current=await readSelectedCurrentReview(tx,tenantId,[subjectPersonId]);
 if(!current)return unavailable;
 const addresses=validatedSnapshotMailboxes(current.run.source.slice(0,-6),new Set([subjectPersonId]),current.rows);
 if(!addresses)return unavailable;
 const binding=current.expected.get(subjectPersonId),known=addresses.get(subjectPersonId);
 if(!binding||!known)return {state:"NOT_IN_REVIEW"};
 const review={reviewRunId:current.run.id,subjectBindingDigest:binding.digest};
 if(expectedReview&&(expectedReview.reviewRunId!==review.reviewRunId||expectedReview.subjectBindingDigest!==review.subjectBindingDigest))return {state:"STALE_REVIEW"};
 return known.has(email)?{state:"CURRENT_SOURCE",review}:{state:"NOT_IN_SOURCE"};
}
