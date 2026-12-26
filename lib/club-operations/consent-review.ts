import {clubAuditTime} from "../club-audit-time";
import "server-only";
import { noTenantDenial, tenantRoleGrant } from "../live-tenant-grant";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { CONSENT_CATEGORIES, CONSENT_CATEGORY_LABELS, isConsentCategory } from "@/lib/consent/categories";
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
        ...noTenantDenial(t,required),
        AND:required.map(key=>({userRoles:{some:tenantRoleGrant(t,key)}}))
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
  byPurpose?:Array<{purpose:typeof CONSENT_CATEGORIES[number];decision:string;sequence:number}>;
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
    select:{firstName:true,lastName:true,tenant:{select:{timezone:true}}}});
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
  // One index lookup per configured purpose in one round trip, independent of
  // the length of the history. A recent burst in one purpose cannot obscure a
  // withdrawal in another. Never use this historical view as permission.
  const overview=purpose||!rows.length ? [] : await prisma.$queryRaw<
    Array<{category:string;decision:string;sequence:number}>
  >`
    SELECT p.category, d.decision, d.sequence
    FROM jsonb_array_elements_text(${JSON.stringify(CONSENT_CATEGORIES)}::jsonb) WITH ORDINALITY AS p(category,position)
    CROSS JOIN LATERAL (
      SELECT decision,sequence FROM "PersonConsentDecision"
      WHERE "tenantId"=${t} AND "personId"=${personId} AND category=p.category
      ORDER BY sequence DESC LIMIT 1
    ) d
    ORDER BY CASE d.decision WHEN 'WITHDRAWN' THEN 0 WHEN 'DENIED' THEN 1 ELSE 2 END,p.position`;
  const hold=holds.get(personId)!==false;
  const actors=Array.from(new Set(rows.map(r=>r.authority.actorPersonId).filter(id=>id!==personId)));
  const links=actors.length?await prisma.guardianRelationship.findMany({
    where:{tenantId:t,childPersonId:personId,guardianPersonId:{in:actors},
      childPerson:{tenantId:t,isActive:true},guardianPerson:{tenantId:t,isActive:true}},select:{guardianPersonId:true,createdAt:true,relationshipType:true}
  }):[];
  const linked=new Map(links.filter(l=>l.relationshipType!=="OTHER")
    .map(l=>[l.guardianPersonId,l.createdAt] as const));
  if(!await auditStillAllowed(tenant,actor))return null;
  if(!await prisma.person.findFirst({where:{tenantId:t,id:personId,isActive:true},select:{id:true}}))return null;
  const clock=clubAuditTime(subject.tenant.timezone);
  const now=new Date();
  return {name:[subject.firstName,subject.lastName].join(" "),limited:rows.length>50,hold,
    ...(overview.length?{byPurpose:overview.flatMap(r=>isConsentCategory(r.category)
      ? [{purpose:r.category,decision:decisionLabel(r.decision),sequence:r.sequence}] : [])}:{}),
    ...(purpose&&rows.length>50?{nextBefore:rows[49].sequence}:{}),
    ...(newest[0]?{latest:{decision:decisionLabel(newest[0].decision),sequence:newest[0].sequence}}:{}),
    entries:rows.slice(0,50).map(row=>({
      category:isConsentCategory(row.category)?CONSENT_CATEGORY_LABELS[row.category]:"Weiterer Zweck",
      decision:decisionLabel(row.decision),sequence:row.sequence,
      time:clock.format(row.createdAt),
      source:hold?"Nachweis prüfen":historicalSource(row,t,personId,linked,now)
    }))};
}
