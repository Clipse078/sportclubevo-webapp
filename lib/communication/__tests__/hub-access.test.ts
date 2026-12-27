import { describe, expect, it } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { COMMUNICATION_HUB_ROUTE_PERMISSIONS, resolveLiveCommunicationHubCapabilityAccess } from "../hub-access";
import { PERSONAL_SIGNATURE_ROUTE_PERMISSIONS } from "../personal-signature/route-access";

describe("communication workspace route and live policy", () => {
  const access = (tenant: string[], denied: string[] = [], legacyDomainAdmin = false) =>
    resolveLiveCommunicationHubCapabilityAccess({ tenant, denied: new Set(denied), legacyDomainAdmin });

  it("makes the hub reachable for independently authorised destination users without extending signature access", () => {
    for (const key of [P.COMMUNICATION_CLUB_VIEW, P.COMMUNICATION_CLUB_SEND,
      P.COMMUNICATION_TEMPLATES_VIEW, P.COMMUNICATION_TEMPLATES_MANAGE,
      P.COMMUNICATION_ZIELGRUPPEN_VIEW, P.COMMUNICATION_ZIELGRUPPEN_MANAGE]) {
      expect(COMMUNICATION_HUB_ROUTE_PERMISSIONS).toContain(key);
      expect(PERSONAL_SIGNATURE_ROUTE_PERMISSIONS).not.toContain(key);
    }
    expect(access([P.COMMUNICATION_TEMPLATES_VIEW])).toMatchObject({
      vorlagen: true, inbox: false, mitteilungen: false, mitteilungenSend: false, zielgruppen: false,
    });
  });

  it("does not present domain links to a generic membership administrator who lacks the actual domain gate", () => {
    expect(access([P.USERS_MANAGE_MEMBERSHIPS])).toMatchObject({
      inbox: true, emailSender: true, zielgruppen: true,
      mitteilungen: false, kampagnen: false, mitteilungenSend: false, kampagnenSend: false, vorlagen: false,
    });
  });

  it("preserves the existing legacy role fallback, except explicit denials", () => {
    expect(access([P.USERS_MANAGE_MEMBERSHIPS], [], true)).toMatchObject({
      mitteilungen: true, kampagnen: true, mitteilungenSend: true, kampagnenSend: true, vorlagen: true,
    });
    expect(access([P.USERS_MANAGE_MEMBERSHIPS], [P.COMMUNICATION_CLUB_VIEW, P.COMMUNICATION_TEMPLATES_VIEW], true)).toMatchObject({
      mitteilungen: false, kampagnen: false, mitteilungenSend: false, vorlagen: false,
    });
    expect(access([P.USERS_MANAGE_MEMBERSHIPS], [P.COMMUNICATION_CLUB_SEND], true)).toMatchObject({
      mitteilungen: true, mitteilungenSend: false, kampagnenSend: false,
    });
  });
  it("never advertises a destination outside its route gate", () => {
    expect(access([], [], true)).toEqual(access([]));
    expect(access([P.COMMUNICATION_ZIELGRUPPEN_MANAGE])).toMatchObject({
      zielgruppen: true, mitteilungen: false, kampagnen: false, vorlagen: false,
    });
  });
});
