import { expect, test } from "vitest";
import { PERMISSIONS as P, type PermissionKey } from "../permissions";
import { editableKeys, type Review } from "../access-matrix";
import { separateKeys, platformOnly } from "../access-catalog";
import { rolePrerequisiteState, workflowRolePrerequisites as W, rosterAudienceExtraKeys, operatorRoleKey, consentAuditKeys, sponsorDocumentRoleKey } from "../workflow-role-prerequisites";

const snapshot = (keys: PermissionKey[], inherited: PermissionKey[] | undefined, individual: PermissionKey[] = []) =>
  ({ installed: [...editableKeys, ...separateKeys], inherited, individual,
    current: keys.filter(k => editableKeys.includes(k)), separate: keys.filter(k => separateKeys.includes(k)) } satisfies Pick<Review, "installed" | "inherited" | "individual" | "current" | "separate">);

test("ordinary effective grants are not sufficient without a current unscoped role", () => {
  expect(rolePrerequisiteState(snapshot([P.TEAMS_VIEW], [], [P.TEAMS_VIEW]), P.TEAMS_VIEW)).toBe("roleRequired");
  expect(rolePrerequisiteState(snapshot([P.TEAMS_VIEW], [P.TEAMS_VIEW]), P.TEAMS_VIEW)).toBe("met");
  expect(rolePrerequisiteState(snapshot([], [P.TEAMS_VIEW], [P.TEAMS_VIEW]), P.TEAMS_VIEW)).toBe("denied");
  expect(rolePrerequisiteState(snapshot([], []), P.TEAMS_VIEW)).toBe("missing");
  expect(rolePrerequisiteState(snapshot([P.TEAMS_VIEW], undefined), P.TEAMS_VIEW)).toBe("unknown");
  expect(rolePrerequisiteState({...snapshot([P.TEAMS_VIEW], [P.TEAMS_VIEW]), installed: []}, P.TEAMS_VIEW)).toBe("notInstalled");
});

test("the prerequisites reuse the existing exact role keys — no new permission or object authorization", () => {
  expect(W.rosterRead.keys).toEqual([P.ORG_VIEW, P.TEAMS_VIEW, P.PEOPLE_VIEW]);
  expect(W.rosterManage.keys).toEqual([...W.rosterRead.keys, P.TEAMS_MANAGE]);
  expect(W.staff.keys).toEqual([P.ORG_MANAGE, P.PEOPLE_VIEW, P.PEOPLE_MANAGE]);
  expect(W.websiteModifyTeams.keys).toEqual([...W.websiteReview.keys, P.TEAMS_MANAGE]);
  expect(W.rosterAudience.keys).toEqual([...W.audience.keys, ...rosterAudienceExtraKeys]);
  expect(W.consent.keys).toEqual([operatorRoleKey, ...consentAuditKeys]);
  expect(W.sponsor.keys).toEqual([sponsorDocumentRoleKey]);
  expect(W.discipline.keys).toEqual([operatorRoleKey]);
  for (const workflow of Object.values(W)) {
    expect(new Set(workflow.keys).size).toBe(workflow.keys.length);
    for (const key of workflow.keys) {
      expect([...editableKeys, ...separateKeys]).toContain(key);
      expect(platformOnly).not.toContain(key);
    }
  }
});
