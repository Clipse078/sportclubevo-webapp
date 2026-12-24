/** Fictional, non-persistent examples for the shared consent preview. */
import type {ConsentAuthorityAnswer} from "./authority-policy";

export type ConsentPreviewAudience = "Mitglied" | "Eltern";
const anchor = { Mitglied: "#mitgliedervorschau", Eltern: "#elternvorschau" } as const;

export function consentPreviewAudience(hash: string): ConsentPreviewAudience | null {
  return hash === anchor.Mitglied ? "Mitglied" : hash === anchor.Eltern ? "Eltern" : null;
}

export function consentPreviewPath(audience: ConsentPreviewAudience): string {
  return "/dashboard/mitglieder?datenschutz=vorlage" + anchor[audience];
}

export function consentPreviewExample(audience: ConsentPreviewAudience) {
  return {
    subjectName: audience === "Mitglied" ? "Alex Beispiel" : "Sam Beispiel",
    responderName: "Alex Beispiel",
    basis: audience === "Mitglied" ? "SELF" as const : "GUARDIAN" as const,
  };
}

/** Only the fictional responder/subject binding changes; both use the same form. */
export function consentPreviewAuthorityOutcome(audience: ConsentPreviewAudience, answer: Pick<ConsentAuthorityAnswer, "basis" | "authorityConfirmed" | "knownObjection" | "intentConfirmed">): "ACCEPTED" | "REVIEW_REQUIRED" {
  return answer.basis === consentPreviewExample(audience).basis &&
    answer.authorityConfirmed && answer.intentConfirmed && answer.knownObjection === "NO"
    ? "ACCEPTED" : "REVIEW_REQUIRED";
}
