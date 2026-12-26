import { expect, test } from "vitest";
import { applyPermissionOverrides, overridesRecordFromRows, type PermissionOverrideRow } from "../apply-permission-overrides";

const deadline = Date.parse("2026-12-27T08:00:00Z");
const allow = { permissionKey: "teams.view", effect: "ALLOW", expiresAt: new Date(deadline) } as const;
const deny = { ...allow, effect: "DENY" } as const;
const resolve = (rows: PermissionOverrideRow[], at = deadline, baseline: string[] = []) =>
  applyPermissionOverrides(new Set(baseline), rows, at).has(allow.permissionKey);

test("expiry is exclusive and re-evaluated without recreating the session", () => {
  const rows = [allow];
  expect(resolve(rows, deadline - 1)).toBe(true);
  expect(resolve(rows)).toBe(false);
  expect(resolve(rows, deadline + 1)).toBe(false);
});

test("legacy grants remain and independent roles survive expiry", () => {
  expect(resolve([{ permissionKey: allow.permissionKey, effect: "ALLOW" }])).toBe(true);
  expect(resolve([{ ...allow, expiresAt: null }])).toBe(true);
  expect(resolve([allow], deadline, [allow.permissionKey])).toBe(true);
  expect(resolve([allow, { ...allow, expiresAt: new Date(deadline + 1) }])).toBe(true);
});

test("no order of grants can undo an explicit denial", () => {
  for (const rows of [[allow, deny], [deny, allow]]) {
    expect(resolve(rows, deadline - 1, [allow.permissionKey])).toBe(false);
    expect(resolve(rows, deadline, [allow.permissionKey])).toBe(false);
  }
});

test("invalid dates or an invalid clock cannot activate temporary grants", () => {
  expect(resolve([{ ...allow, expiresAt: new Date(NaN) }])).toBe(false);
  expect(resolve([allow], NaN)).toBe(false);
  expect(resolve([allow], -Infinity)).toBe(false);
});

test("legacy conversion cannot drop an expiry date or reverse an explicit denial", () => {
  expect(() => overridesRecordFromRows([allow])).toThrow(/temporary/);
  const permanent = { ...allow, expiresAt: null };
  expect(overridesRecordFromRows([{ ...permanent, effect: "DENY" }, permanent]))
    .toEqual({ "teams.view": "DENY" });
});
