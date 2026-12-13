// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { squadChange } from "../squad-change";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

describe("squad changes", () => {
  const edit = {
    action: "edit", version: "2026-01-01T00:00:00.000Z", status: "ABSENT",
    shirtNumber: 8, positionLabel: "  Sturm ",
  };
  it("accepts a blank number and trims the position", () => {
    expect(squadChange.parse({ ...edit, shirtNumber: null })).toMatchObject({ shirtNumber: null, positionLabel: "Sturm" });
  });
  it.each([0, -1, 1.5, 100])("rejects shirt number %s", shirtNumber => {
    expect(squadChange.safeParse({ ...edit, shirtNumber }).success).toBe(false);
  });
  it("prevents reassignment, publishing and archival in an edit", () => {
    for (const extra of [{ personId: "p" }, { isWebsiteVisible: true }, { status: "ARCHIVED" }, { version: "" }]) {
      expect(squadChange.safeParse({ ...edit, ...extra }).success).toBe(false);
    }
  });
  it("keeps transfer remarks optional, trimmed and out of season copies", () => {
    const move = { action: "transfer", version: edit.version, shirtNumber: null, targetId: "b" };
    expect(squadChange.parse({ ...move, remarks: "  Maximal 60 Minuten  " })).toMatchObject({ remarks: "Maximal 60 Minuten" });
    expect(squadChange.parse({ ...move, remarks: "60 min", showInMatchPlan: true })).toMatchObject({ showInMatchPlan: true });
    expect(squadChange.safeParse({ ...move, showInMatchPlan: "true" }).success).toBe(false);
    expect(squadChange.safeParse({ ...move, action: "copy", showInMatchPlan: true }).success).toBe(false);
    expect(squadChange.parse({ ...move, remarks: "   " })).toMatchObject({ remarks: "" });
    expect(squadChange.safeParse({ ...move, remarks: "a".repeat(501) }).success).toBe(false);
    expect(squadChange.safeParse({ ...move, action: "copy", remarks: "private" }).success).toBe(false);
    expect(squadChange.safeParse({ ...edit, remarks: "" }).success).toBe(true);
  });
  it.each(["transfer", "copy"])("requires a destination and version for %s", action => {
    const move = { action, version: edit.version, shirtNumber: null };
    expect(squadChange.safeParse(move).success).toBe(false);
    expect(squadChange.safeParse({ ...move, targetId: "next" }).success).toBe(true);
  });
});
