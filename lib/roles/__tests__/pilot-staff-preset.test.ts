import { describe, expect, it } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { PILOT_STAFF_PERMISSION_KEYS, previewPilotStaffPreset } from "@/lib/roles/pilot-staff-preset";

describe("pilot Club Staff preset", () => {
  const allKeys = Object.values(P);
  it("includes the everyday club workflows and no duplicate keys", () => {
    const draft = previewPilotStaffPreset(allKeys, allKeys);
    expect(new Set(draft.selectedKeys).size).toBe(draft.selectedKeys.length);
    expect(draft.selectedKeys).toEqual(PILOT_STAFF_PERMISSION_KEYS);
    expect(draft.unavailableKeys).toEqual([]);
    expect(draft.selectedKeys).toEqual(expect.arrayContaining([
      P.PEOPLE_MANAGE, P.TEAMS_MANAGE, P.TRAININGS_MANAGE, P.EVENTS_MANAGE,
      P.REGISTRATIONS_EDIT, P.SPONSORING_MANAGE, P.TASKS_CREATE, P.WORKSPACE_VIEW,
      P.TENANT_DOCUMENTATION_EDIT, P.COMMUNICATION_CLUB_VIEW,
    ]));
    expect(draft.groups.reduce((sum, group) => sum + group.availableCount, 0)).toBe(draft.selectedKeys.length);
  });
  it("never opts into administrative, finance, consent, send, publication or destructive rights", () => {
    const draft = previewPilotStaffPreset(allKeys, allKeys);
    const forbidden = draft.selectedKeys.filter(key =>
      /^(users|roles|tenants|billing|finance|consent)\./.test(key) ||
      /^people\.(health|finance|private_documents|contact|development|assessments|audit)\./.test(key) ||
      /\.delete$|\.send$|\.approve$|\.publish(?:_|$)|\.distribute$|break_glass|governance\.manage|^communication\.inbox\./.test(key));
    expect(forbidden).toEqual([]);
    expect(draft.selectedKeys).not.toContain(P.TENANT_DOCUMENTATION_MANAGE);
  });
  it("selects only keys in the current delegatable catalog and actor grants", () => {
    const catalog = [P.TEAMS_VIEW, P.TEAMS_MANAGE, P.EVENTS_VIEW, P.SPONSORING_VIEW].map(key => key);
    const actor = [P.TEAMS_VIEW, P.TEAMS_MANAGE, P.SPONSORING_MANAGE, P.USERS_MANAGE];
    const draft = previewPilotStaffPreset(catalog, actor);
    expect(draft.selectedKeys).toEqual([P.TEAMS_VIEW, P.TEAMS_MANAGE]);
    expect(draft.unavailableKeys).toContain(P.SPONSORING_VIEW);
  });
  it("does not create unreachable edit rights when the view key is absent", () => {
    const onlyManage = [P.PEOPLE_MANAGE, P.WORKSPACE_MANAGE, P.TASKS_MANAGE, P.SPONSORING_MANAGE];
    expect(previewPilotStaffPreset(onlyManage, onlyManage).selectedKeys).toEqual([]);
  });
  it("returns an empty safe draft for no delegation and ignores unknown new keys", () => {
    expect(previewPilotStaffPreset(allKeys, []).selectedKeys).toEqual([]);
    expect(previewPilotStaffPreset(["new.admin"], ["new.admin"]).selectedKeys).toEqual([]);
  });
  it("recomputes the selection on changed actor authority without mutating inputs", () => {
    const catalog = Object.freeze([P.TEAMS_VIEW, P.TEAMS_MANAGE]);
    const actor = Object.freeze([P.TEAMS_VIEW, P.TEAMS_MANAGE]);
    expect(previewPilotStaffPreset(catalog, actor).selectedKeys).toHaveLength(2);
    expect(previewPilotStaffPreset(catalog, [P.TEAMS_VIEW]).selectedKeys).toEqual([P.TEAMS_VIEW]);
    expect(actor).toHaveLength(2);
  });
});
