import { describe, expect, it } from "vitest";
import { packRegistrations, unpackRegistrations } from "../registration-rows";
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
