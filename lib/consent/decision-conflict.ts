import type {Prisma} from "@prisma/client";

/** A verified decision cannot be accepted by retrying the same answers and request key. */
export class ConsentDecisionConflictError extends Error {}

/**
 * A different representative's most recent refusal or withdrawal remains an objection.
 * A newer decision from a third actor cannot dispose of it. Restrict the lookup to
 * the exact tenant, subject and purpose, but retain objections across wording
 * versions (withdrawal does not expire on template retirement).
 *
 * The per-subject sequence is unique and the decision/evidence composite FK binds
 * the actor to the exact original wording. Read only a boolean, not history or PII.
 * Caller runs this both before and after writing/replaying in the subject transaction.
 */
export async function hasOtherRepresentativeConsentObjection(
 tx:Pick<Prisma.TransactionClient,"$queryRaw">,tenantId:string,personId:string,category:string,actorPersonId:string,
):Promise<boolean>{
 const rows=await tx.$queryRaw<{conflict:boolean}[]>`
  SELECT EXISTS (
   SELECT 1 FROM (
    SELECT DISTINCT ON (a."actorPersonId") d."decision"
    FROM "PersonConsentDecision" d
    JOIN "PersonConsentAuthorityEvidence" a ON
     a."id" = d."authorityEvidenceId" AND a."tenantId" = d."tenantId" AND
     a."subjectPersonId" = d."personId" AND a."templateVersionId" = d."templateVersionId" AND
     a."wordingHash" = d."wordingHash"
    WHERE d."tenantId" = ${tenantId} AND d."personId" = ${personId} AND
     d."category" = ${category} AND a."actorPersonId" <> ${actorPersonId}
    ORDER BY a."actorPersonId", d."sequence" DESC
   ) latest WHERE latest."decision" IN ('DENIED','WITHDRAWN')
  ) AS "conflict"
 `;
 // The database returns exactly one non-null boolean. Fail closed if it does not.
 return rows.length!==1||rows[0].conflict!==false;
}
