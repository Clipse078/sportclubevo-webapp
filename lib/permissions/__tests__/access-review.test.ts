import { expect, test } from "vitest";
import { compareMembershipAccess } from "../access-review";
import { PERMISSIONS } from "../permissions";

const team = { permission: PERMISSIONS.TRAININGS_VIEW, scope: "team", targetId: "F2" } as const;
const snapshot = { tenantId: "club", membershipBinding: "current", userId: "user", effectiveAt: 100, role: "USER", rights: [team] } as const;
const review = (patch: Partial<Parameters<typeof compareMembershipAccess>[1]>) =>
  compareMembershipAccess(snapshot, { ...snapshot, ...patch });

test("a team move reports both the lost and the new target", () => {
  const moved = { ...team, targetId: "F3" };
  expect(review({ rights: [moved] })).toMatchObject({ added: [moved], removed: [team], changed: true });
});

test("duplicate grants from two sources do not change effective access", () => {
  expect(review({ rights: [team, team] }).changed).toBe(false);
});

test("role promotion is visible even when rights are identical", () => {
  expect(review({ role: "TENANT_ADMIN" })).toMatchObject({
    changed: true, roleChange: { from: "USER", to: "TENANT_ADMIN" },
  });
});

test("reports destructive rights independently of routine management", () => {
  const manage = { ...team, permission: PERMISSIONS.TRAININGS_MANAGE };
  const remove = { ...team, permission: PERMISSIONS.TRAININGS_DELETE };
  expect(review({ rights: [team, manage, remove] }).added).toEqual([manage, remove]);
});

test.each([{ userId: "other" }, { tenantId: "foreign" }, { effectiveAt: 101 }])(
  "rejects unrelated snapshots %o", patch => expect(() => review(patch)).toThrow()
);

test.each(["tenant", "self"] as const)("rejects a foreign %s target", scope => {
  expect(() => review({ rights: [{ ...team, scope, targetId: "other" }] })).toThrow();
});

test("a rejoined user cannot reuse the previous membership snapshot", () => {
  expect(() => review({ membershipBinding: "rejoined" })).toThrow(/same membership/);
});

test("matching empty membership bindings are invalid", () => {
  const empty = { ...snapshot, membershipBinding: " " };
  expect(() => compareMembershipAccess(empty, empty)).toThrow(/same membership/);
});

test("broadening team access to tenant access reports both scopes", () => {
  const club = { ...team, scope: "tenant", targetId: "club" } as const;
  expect(review({ rights: [club] })).toMatchObject({ added: [club], removed: [team] });
});

test("a communication role change does not hide lost reply or newly added dispatch rights", () => {
  const view = { permission: PERMISSIONS.COMMUNICATION_INBOX_VIEW, scope: "tenant", targetId: "club" } as const;
  const reply = { ...view, permission: PERMISSIONS.COMMUNICATION_INBOX_REPLY };
  const dispatch = { ...view, permission: PERMISSIONS.COMMUNICATION_CLUB_SEND };
  const from = { ...snapshot, rights: [view, reply] };
  const to = { ...snapshot, role: "TENANT_ADMIN", rights: [view, dispatch, dispatch] } as const;
  expect(compareMembershipAccess(from, to)).toEqual({
    added: [dispatch], removed: [reply], changed: true, roleChange: { from: "USER", to: "TENANT_ADMIN" },
  });
});

test("a record restriction survives overlap with an identically named unit", () => {
  const record = { permission: PERMISSIONS.SPONSORING_VIEW, scope: "record", targetId: "one" } as const;
  const unit = { ...record, scope: "unit" } as const;
  const other = { ...record, targetId: "two" };
  const from = { ...snapshot, rights: [record, unit] };
  expect(compareMembershipAccess(from, { ...from, rights: [unit, other] })).toMatchObject({
    added: [other], removed: [record], changed: true,
  });
});

test("general people management does not mask removal of private document or consent evidence rights", () => {
  const general = { permission: PERMISSIONS.PEOPLE_MANAGE, scope: "tenant", targetId: "club" } as const;
  const privateDocument = { ...general, permission: PERMISSIONS.PEOPLE_PRIVATE_DOCUMENTS_VIEW };
  const evidence = { ...general, permission: PERMISSIONS.CONSENT_EVIDENCE_VERIFY };
  const from = { ...snapshot, rights: [general, privateDocument, evidence] };
  expect(compareMembershipAccess(from, { ...from, rights: [general] })).toMatchObject({
    added: [], removed: [privateDocument, evidence], changed: true,
  });
});

test("a newly acquired sensitive consent right is visible even with unchanged role and other scopes", () => {
  const decision = { permission: PERMISSIONS.CONSENT_DECISION_RECORD, scope: "tenant", targetId: "club" } as const;
  const approve = { ...decision, permission: PERMISSIONS.CONSENT_TEMPLATE_APPROVE };
  const audit = { ...decision, permission: PERMISSIONS.CONSENT_AUDIT_VIEW };
  const from = { ...snapshot, rights: [team, decision, audit] };
  expect(compareMembershipAccess(from, { ...from, rights: [team, decision, audit, approve] })).toEqual({
    added: [approve], removed: [], changed: true, roleChange: null,
  });
});
