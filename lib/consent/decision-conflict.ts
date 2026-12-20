import type {Prisma} from "@prisma/client";
import {CONSENT_CATEGORIES,isConsentCategory,type ConsentCategory} from "./categories";

/** A verified decision cannot be accepted by retrying the same answers and request key. */
export class ConsentDecisionConflictError extends Error {}

/**
 * A different representative's most recent refusal or withdrawal remains an objection.
 * A newer decision from a third actor cannot dispose of it. Restrict the lookup to
 * the exact tenant, subject and selected purposes, but retain objections across wording
 * versions (withdrawal does not expire on template retirement).
 *
 * The per-subject sequence is unique and the decision/evidence composite FK binds
 * the actor to the exact original wording. Read only a boolean, not history or PII.
 * Caller runs this both before and after writing/replaying in the subject transaction.
 */
export async function hasOtherRepresentativeConsentObjection(
 tx:Pick<Prisma.TransactionClient,"$queryRaw">,tenantId:string,personId:string,category:ConsentCategory|readonly ConsentCategory[],actorPersonId:string,
):Promise<boolean>{
 const requested=typeof category==="string"?[category]:category;
 if(!Array.isArray(requested)||requested.length>CONSENT_CATEGORIES.length||requested.some(value=>!isConsentCategory(value)))return true;
 if(requested.length===0)return false;
 const categories=CONSENT_CATEGORIES.filter(value=>requested.includes(value));
 const rows=await tx.$queryRaw<{conflict:boolean}[]>`
  SELECT EXISTS (
   SELECT 1 FROM (
    SELECT DISTINCT ON (d."category",a."actorPersonId") d."decision"
    FROM "PersonConsentDecision" d
    JOIN "PersonConsentAuthorityEvidence" a ON
     a."id" = d."authorityEvidenceId" AND a."tenantId" = d."tenantId" AND
     a."subjectPersonId" = d."personId" AND a."templateVersionId" = d."templateVersionId" AND
     a."wordingHash" = d."wordingHash"
    WHERE d."tenantId" = ${tenantId} AND d."personId" = ${personId} AND
     d."category" IN (SELECT jsonb_array_elements_text(${JSON.stringify(categories)}::jsonb))
     AND a."actorPersonId" <> ${actorPersonId}
    ORDER BY d."category", a."actorPersonId", d."sequence" DESC
   ) latest WHERE latest."decision" IN ('DENIED','WITHDRAWN')
  ) AS "conflict"
 `;
 // The database returns exactly one non-null boolean. Fail closed if it does not.
 return rows.length!==1||rows[0].conflict!==false;
}
