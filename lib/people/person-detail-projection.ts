import type { PersonDetail } from "./queries";

/**
 * RSC client props must obey the server authorization, not just hide fields
 * in the corresponding tab. Master-data contact fields retain their existing
 * base permission contract; legacy guardian fields follow the same sensitive
 * access rule as the canonical guardian relationships.
 */
type ProtectedFields = Pick<PersonDetail,
  "guardianFirstName" | "guardianLastName" | "guardianEmail" | "guardianPhone" | "userId" | "user"
>;

export function personDetailForViewer<T extends ProtectedFields>(
  person: T,
  rights: { canViewGuardian: boolean; canViewAccount: boolean },
): Omit<T, keyof ProtectedFields> & ProtectedFields {
  const { guardianFirstName, guardianLastName, guardianEmail, guardianPhone, userId, user, ...masterData } = person;
  return {
    ...masterData,
    guardianFirstName: rights.canViewGuardian ? guardianFirstName : null,
    guardianLastName: rights.canViewGuardian ? guardianLastName : null,
    guardianEmail: rights.canViewGuardian ? guardianEmail : null,
    guardianPhone: rights.canViewGuardian ? guardianPhone : null,
    userId: rights.canViewAccount ? userId : null,
    user: rights.canViewAccount ? user : null,
  };
}
