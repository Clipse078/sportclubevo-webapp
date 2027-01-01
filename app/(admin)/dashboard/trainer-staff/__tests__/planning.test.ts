import { describe, it, expect } from "vitest";
import { validDay, expiryLabel } from "../planning";

describe("Staff planning", () => {
  it("rejects rolled over dates", () => {
    expect(validDay("2027-02-29")).toBe(false);
    expect(validDay("2028-02-29")).toBe(true);
  });
  it("uses an inclusive sixty day window", () => {
    const check = (day:string) => expiryLabel(new Date(day),"2027-01-01");
    expect(check("2026-12-31")).toBe("Abgelaufen");
    expect(check("2027-01-01")).toBe("Heute fällig");
    expect(check("2027-03-02")).toBe("Läuft bald ab");
    expect(check("2027-03-03")).toBe("Gültig bis");
    expect(expiryLabel(null,"2027-01-01")).toBe("Ohne Ablaufdatum");
  });
});
