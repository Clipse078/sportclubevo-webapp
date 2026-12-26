import "server-only";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { CONSENT_CATEGORY_LABELS, isConsentCategory } from "@/lib/consent/categories";
import { readConsentAuthorityReviewHolds } from "@/lib/consent/authority-review-holds";
import { lookupPeople } from "./lookup-people";
import { operator } from "./access";
import { historicalSource, decisionLabel } from "./consent-log";

const required=[
  PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_AUDIT_VIEW,
  PERMISSIONS.CONSENT_AUDIT_VIEW, PERMISSIONS.CONSENT_MEDIA_VIEW,
];
// Require live tenant-wide roles in addition to the route's admin and session gates.
export async function canAudit(t:string,user:string){
  const permissions=await getRequestEffectivePermissions(user,t);
  if(!required.every(key=>permissions.tenant.includes(key)))return false;
  return Boolean(await prisma.person.findFirst({
    where:{tenantId:t,userId:user,isActive:true,tenant:{status:"ACTIVE"},
      user:{isActive:true,tenantMemberships:{some:{tenantId:t,isActive:true}},
        AND:required.map(key=>({userRoles:{some:{tenantId:t,orgUnitId:null,role:{
          tenantId:t,scope:"TENANT" as const,isArchived:false,isTemplate:false,
          rolePermissions:{some:{permission:{key}}}
        }}}}))
      }
    },select:{id:true}
  }));
}

async function auditStillAllowed(tenant:string,actor:string){
  const {t,user}=await operator();
  return tenant===t && actor===user && await canAudit(t,user);
}

export async function findConsentSubjects(tenant:string,actor:string,term:string){
  "use server";
  if(!await auditStillAllowed(tenant,actor))return [];
  const rows=await lookupPeople(tenant,term);
  return rows.length && await auditStillAllowed(tenant,actor)?rows:[];
}

export type LogResult={
  name:string;limited:boolean;hold:boolean;
  nextBefore?:number;
  latest?:{decision:string;sequence:number};
  entries:Array<{category:string;decision:string;sequence:number;time:string;source:string}>;
}|null;

export async function reviewConsent(tenant:string,actor:string,value:string,purpose="",before=0):Promise<LogResult>{
  "use server";
  const {t,user}=await operator();
  if(t!==tenant || actor!==user || typeof value!=="string" || !/^person:[\w-]{1,110}$/.test(value) ||
    !Number.isSafeInteger(before)||before<0||before>2147483647||(before>0&&!purpose)||
    (purpose!=="" && !isConsentCategory(purpose)) || !await canAudit(t,user))return null;
  const personId=value.slice(7);
  const subject=await prisma.person.findFirst({where:{tenantId:t,id:personId,isActive:true},
    select:{firstName:true,lastName:true}});
  if(!subject)return null;
  // A newer withdrawal for one purpose must stay discoverable even if
  // many unrelated decisions have filled the recent history.
  // Sequence is unique only within one tenant, subject and purpose. Older
  // pages always refresh the latest decision to keep withdrawals visible.
  const [holds,rows,newest]=await Promise.all([
    readConsentAuthorityReviewHolds(prisma,t,[personId]),
    prisma.personConsentDecision.findMany({
    where:{tenantId:t,personId,...(purpose?{category:purpose}:{}),...(before?{sequence:{lt:before}}:{})},
    orderBy:purpose?[{sequence:"desc"}]:[{createdAt:"desc"},{sequence:"desc"},{id:"desc"}],take:51,
    select:{
      category:true,decision:true,sequence:true,createdAt:true,templateVersionId:true,wordingHash:true,
      authority:{select:{tenantId:true,actorPersonId:true,subjectPersonId:true,verifiedAt:true,
        templateVersionId:true,wordingHash:true,validUntil:true,actor:{select:{isActive:true,tenantId:true}}}}
    }
    }),
    before?prisma.personConsentDecision.findMany({
      where:{tenantId:t,personId,category:purpose},orderBy:{sequence:"desc"},take:1,
      select:{decision:true,sequence:true}
    }):[]
  ]);
  if(before&&!newest[0])return null;
  const hold=holds.get(personId)!==false;
  const actors=Array.from(new Set(rows.map(r=>r.authority.actorPersonId).filter(id=>id!==personId)));
  const links=actors.length?await prisma.guardianRelationship.findMany({
    where:{tenantId:t,childPersonId:personId,guardianPersonId:{in:actors},
      guardianPerson:{tenantId:t,isActive:true}},select:{guardianPersonId:true,createdAt:true,relationshipType:true}
  }):[];
  const linked=new Map(links.filter(l=>l.relationshipType!=="OTHER")
    .map(l=>[l.guardianPersonId,l.createdAt] as const));
  if(!await auditStillAllowed(tenant,actor))return null;
  const now=new Date();
  return {name:[subject.firstName,subject.lastName].join(" "),limited:rows.length>50,hold,
    ...(purpose&&rows.length>50?{nextBefore:rows[49].sequence}:{}),
    ...(newest[0]?{latest:{decision:decisionLabel(newest[0].decision),sequence:newest[0].sequence}}:{}),
    entries:rows.slice(0,50).map(row=>({
      category:isConsentCategory(row.category)?CONSENT_CATEGORY_LABELS[row.category]:"Weiterer Zweck",
      decision:decisionLabel(row.decision),sequence:row.sequence,
      time:row.createdAt.toLocaleString("de-CH",{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})+" UTC",
      source:hold?"Nachweis prüfen":historicalSource(row,t,personId,linked,now)
    }))};
}
