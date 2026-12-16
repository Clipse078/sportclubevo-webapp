import { describe, expect, it } from "vitest";
import type { WaitingListEntryItem } from "../waiting-list-queries";
import { packRegistrations, unpackRegistrations, packWaitingEntries, unpackWaitingEntries } from "../registration-rows";
import type { RegistrationListItem } from "../queries";

const makeRows = (count: number) => Array.from({ length: count }, (_, i) => ({
  id: String(i), firstName: "Test", lastName: "Person " + i,
  email: "qa" + i + "@example.invalid", phone: null, message: i ? null : "Test <&>",
  payloadJson: i === 720 ? { nested: { remarks: "Training" }, flags: [false, 0] } : null,
  birthYear: 2016, birthDate: null, source: "QA", type: "PROBETRAINING",
  status: i === 709 ? "CONTACTED" : "NEW",
  personMatch: { status: "NONE", candidates: [] }, personId: null,
  assignedToUser: i === 20 ? { id: "qa", firstName: "Test" } : null,
  assignedToUserId: i === 20 ? "qa" : null, targetGroupId: null, targetGroup: null,
  duplicateIgnoredAt: null, duplicateIgnoredBy: null, duplicateIgnoredById: null,
  duplicateReference: null, archivedAt: null,
  tenant: { id: "qa", key: "qa", name: "Test Club" },
  submittedAt: new Date(i * 60000).toISOString(),
})) as unknown as RegistrationListItem[];

describe("registration page transfer", () => {
  it("round trips 1,000 records, including sparse fields, while cutting decoded JSON by at least half", () => {
    const rows = makeRows(1000);
    const wire = JSON.stringify(packRegistrations(rows));
    expect(wire.length).toBeLessThan(JSON.stringify(rows).length / 2);
    expect(unpackRegistrations(JSON.parse(wire))).toStrictEqual(rows);
  });

  it("keeps small and heterogeneous projections intact", () => {
    for (const count of [0, 1, 30]) {
      const rows = makeRows(count);
      expect(unpackRegistrations(packRegistrations(rows))).toBe(rows);
    }
    const rows = makeRows(31);
    Reflect.deleteProperty(rows[0], "assignedToUser");
    expect(packRegistrations(rows)).toBe(rows);
  });
});

it("keeps 1,000 waiting-list entries aligned with their own application, remarks and coordinator", () => {
  const rows = makeRows(1000).map((registration, index) => ({
    registration, registrationId: registration.id, id: "wait-" + index, tenantId: "test",
    scopeType: "TEAM_SEASON", teamSeasonId: "season", personId: null, person: null,
    targetGroupId: null, orgUnitId: null, orgUnit: null, targetGroup: null,
    status: index % 3 ? "WAITING" : "CONTACTED", priority: "NORMAL",
    addedAt: registration.submittedAt, updatedAt: registration.submittedAt, createdAt: registration.submittedAt,
    reason: null, internalNote: index === 999 ? "test" : null,
    responsibleUser: registration.assignedToUser, responsibleUserId: registration.assignedToUser?.id ?? null,
    resolvedAt: null, lastContactedAt: null, offeredAt: null, addedByUserId: null, resolvedByUserId: null,
    teamSeason: { id: "season", team: { name: index === 55 ? "U18" : "U17" }, season: { name: "Test" } },
  })) as unknown as WaitingListEntryItem[];
  const wire = JSON.stringify(packWaitingEntries(rows));
  expect(wire.length).toBeLessThan(JSON.stringify(rows).length / 2);
  expect(unpackWaitingEntries(JSON.parse(wire))).toStrictEqual(rows);
  expect(wire.match(/"U17"/g)).toHaveLength(1);
  expect(wire.match(/"U18"/g)).toHaveLength(1);
  const small = rows.slice(0, 30);
  expect(unpackWaitingEntries(packWaitingEntries(small))).toBe(small);
});

it("only indexes repeated relations within one response and preserves nulls and distinct data", () => {
  const rows = makeRows(75);
  rows[0].tenant.name = "Other name";
  const wire = JSON.stringify(packRegistrations(rows));
  expect(wire.match(/"Test Club"/g)).toHaveLength(1);
  expect(unpackRegistrations(JSON.parse(wire))).toStrictEqual(rows);
  expect(JSON.stringify(packRegistrations(makeRows(75)))).not.toContain("Other name");
});
