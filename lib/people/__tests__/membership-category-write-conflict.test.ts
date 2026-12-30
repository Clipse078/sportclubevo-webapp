import { describe, expect, it } from "vitest";
import { isMembershipAdapterWriteConflict } from "../membership-category-write-conflict";

describe("membership PostgreSQL adapter conflict", () => {
  const adapter = (cause: unknown) => Object.assign(new Error("adapter error", { cause }), { name: "DriverAdapterError" });
  it.each(["40001", "40P01"])("recognises a proven transaction conflict (%s)", originalCode => {
    expect(isMembershipAdapterWriteConflict(adapter({ kind: "TransactionWriteConflict", originalCode }))).toBe(true);
  });
  it.each([
    undefined, null, "TransactionWriteConflict", {},
    { kind: "TransactionWriteConflict", originalCode: "23505" },
    { kind: "ConnectionClosed", originalCode: "40001" },
    { originalCode: "40001" },
  ])("does not swallow unrelated driver errors (%j)", cause => {
    expect(isMembershipAdapterWriteConflict(adapter(cause))).toBe(false);
  });
  it("rejects arbitrary errors and objects, even if they contain conflict-like messages", () => {
    expect(isMembershipAdapterWriteConflict(new Error("TransactionWriteConflict", { cause: { kind: "TransactionWriteConflict", originalCode: "40001" } }))).toBe(false);
    expect(isMembershipAdapterWriteConflict({ name: "DriverAdapterError", cause: { kind: "TransactionWriteConflict", originalCode: "40001" } })).toBe(false);
  });
});
