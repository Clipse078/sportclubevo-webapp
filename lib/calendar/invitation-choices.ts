export const replyLabels = {
  YES: "Zusagen",
  MAYBE: "Vielleicht",
  NO: "Absagen",
  PROPOSE: "Andere Zeit vorschlagen",
} as const;
export type InvitationChoice = keyof typeof replyLabels;

export function invitationDestination(choice: unknown, receipt: unknown) {
  if (typeof choice !== "string" || !Object.hasOwn(replyLabels,choice) ||
      typeof receipt !== "string" || !/^invite_[a-f0-9]{64}$/.test(receipt)) return null;
  return "/dashboard/mein-programm?" + new URLSearchParams({antwort:choice, einladung:receipt});
}
