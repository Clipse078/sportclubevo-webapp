import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";

export type SfvSpieldetailsSectionDiagnostic = {
  section: "players" | "bench" | "events";
  elapsedMs: number;
  errorCode: string | null;
  upstreamHttpStatus: number | null;
  upstreamSubresource: string | null;
  upstreamCorrelationId: string | null;
};

export type SfvSpieldetailsFetchDiagnostics = {
  accessMs: number;
  sfvParallelMs: number;
  /** Wall time inside the route handler minus DB access and SFV parallel fetches. */
  handlerOverheadMs: number;
  sections: SfvSpieldetailsSectionDiagnostic[];
  primaryFailureCode: string | null;
  operatorHint: string | null;
};

const OPERATOR_HINTS: Record<string, string> = {
  CONFIGURATION_MISSING:
    "SFV application credentials are not configured in this environment (set SFV integration env vars on the deployment).",
  CONFIGURATION_INVALID:
    "SFV application credentials are invalid in this environment — check SFV integration configuration.",
  SFV_UNAUTHORIZED:
    "SFV rejected the application token (401). Verify ClubCorner applicationKey/applicationPass for this deployment.",
  SFV_FORBIDDEN:
    "SFV denied access to this match-day resource (403). Verify SFV entitlements for the configured club.",
  SFV_TIMEOUT: "SFV did not respond within the server deadline — retry or check SFV availability.",
  SFV_UNAVAILABLE: "SFV returned an upstream error — retry later.",
};

export function operatorHintForSfvCode(code: string | null): string | null {
  if (!code) return null;
  return OPERATOR_HINTS[code] ?? null;
}

export function primaryFailureCodeFromSectionErrors(
  payload: SfvSpieldetailsPayload,
): string | null {
  const codes = payload.sectionErrors.map((entry) => entry.code).filter(Boolean);
  if (codes.length === 0) return null;
  const priority = [
    "CONFIGURATION_MISSING",
    "CONFIGURATION_INVALID",
    "SFV_UNAUTHORIZED",
    "SFV_FORBIDDEN",
    "SFV_TIMEOUT",
    "SFV_UNAVAILABLE",
  ];
  for (const code of priority) {
    if (codes.includes(code)) return code;
  }
  return codes[0] ?? null;
}

export function isRetryableSpieldetailsFailureCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return code === "SFV_TIMEOUT" || code === "SFV_UNAVAILABLE" || code === "SFV_RATE_LIMITED";
}

export function userFacingSfvFailureSummary(
  payload: SfvSpieldetailsPayload,
  diagnostics: SfvSpieldetailsFetchDiagnostics | null,
): string {
  const code = diagnostics?.primaryFailureCode ?? primaryFailureCodeFromSectionErrors(payload);
  if (code === "CONFIGURATION_MISSING" || code === "CONFIGURATION_INVALID") {
    return "SFV ist in dieser Umgebung noch nicht eingerichtet. Ein Administrator muss die SFV-Anbindung auf dem Server konfigurieren.";
  }
  if (code === "SFV_UNAUTHORIZED") {
    return "SFV-Anbindung ist in dieser Umgebung nicht autorisiert. Spieldaten von SFV können nicht geladen werden.";
  }
  if (code === "SFV_FORBIDDEN") {
    return "SFV verweigert den Zugriff auf die Spieltagsdaten für dieses Spiel.";
  }
  if (code === "SFV_TIMEOUT") {
    return "SFV hat nicht rechtzeitig geantwortet.";
  }
  return "SFV-Spieldetails sind für dieses Spiel derzeit nicht abrufbar.";
}