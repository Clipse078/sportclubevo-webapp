import type { Prisma, PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readPermissionBatchSources } from "@/lib/permissions/services/effective-permission-resolver";

export class PersonAssignmentError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export type PersonAssignmentActor = {
  tenantId: string;
  actorUserId: string;
  effectiveUserId: string;
};

/**
 * Legacy person assignment screens and the organisation workspace share the
 * same stored relation. Re-evaluate tenant-wide people.manage in the exact
 * transaction that validates, checks duplicates and persists the change.
 * This does not grant organisation membership or login permissions.
 */
export async function runPersonAssignmentMutation<T>(
  db: PrismaClient,
  identity: PersonAssignmentActor,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!identity.tenantId || !identity.actorUserId || !identity.effectiveUserId) {
    throw new PersonAssignmentError(403, "Kein Zugriff.");
  }
  return db.$transaction(async tx => {
    const sources = (await readPermissionBatchSources(tx,identity.tenantId,[identity.effectiveUserId])).get(identity.effectiveUserId);
    if (!sources?.active || !sources.tenant.includes(PERMISSIONS.PEOPLE_MANAGE)) {
      throw new PersonAssignmentError(403,"Kein Zugriff. Bitte neu laden.");
    }
    return run(tx);
  }, { isolationLevel: "Serializable" });
}

export function personAssignmentFailure(error: unknown): {status:number; error:string} {
  if (error instanceof PersonAssignmentError) return { status:error.status, error:error.message };
  if (error && typeof error === "object" && "code" in error &&
      (error.code === "P2034" || error.code === "P2025")) {
    return {status:409,error:"Zuordnung wurde zwischenzeitlich geändert. Bitte neu laden."};
  }
  // Do not log raw person-assignment payloads, relational data or database errors.
  return {status:500,error:"Zuordnung konnte nicht gespeichert werden."};
}

/** A displayed revision is optional for legacy callers, but never ignored if supplied. */
export function assertPersonAssignmentVersion(version: unknown, current: Date) {
  if (version === undefined || version === null) return;
  if (typeof version !== "string" || version !== current.toISOString()) {
    throw new PersonAssignmentError(409, "Zuordnung wurde zwischenzeitlich geändert. Bitte neu laden.");
  }
}
