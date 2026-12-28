"use server";

import { revalidatePath } from "next/cache";
import { requireOwnAccountMembership } from "@/lib/auth/require-own-account-membership";
import { submitParticipationPersonalAction } from "@/lib/personal-actions/submit-participation-response";
import type { SubmitParticipationPersonalActionInput } from "@/lib/personal-actions/submit-participation-response";

export type PersonalParticipationActionResult =
  | { ok: true }
  | { ok: false; message: string };

export async function respondToPersonalParticipationAction(
  input: SubmitParticipationPersonalActionInput,
): Promise<PersonalParticipationActionResult> {
  const own = await requireOwnAccountMembership();
  if (!own.ok) {
    return { ok: false, message: own.status === 401 ? "Nicht angemeldet." : "Keine Berechtigung." };
  }
  const { scope } = own;
  const result = await submitParticipationPersonalAction(scope.tenantId, scope.userId, input, scope);

  if (result.ok) {
    revalidatePath("/dashboard/aufgaben");
    revalidatePath("/dashboard");
    return { ok: true };
  }

  return result;
}
