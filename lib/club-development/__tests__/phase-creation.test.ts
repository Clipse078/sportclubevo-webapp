import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDevelopmentSprint } from "../sprints/sprint-service";

const db = vi.hoisted(() => ({
  person: { findFirst: vi.fn() },
  developmentSprint: { findFirst: vi.fn(), create: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));

describe("Phase creation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.developmentSprint.findFirst.mockResolvedValue(null);
  });

  it("uses the active club person's name for a linked owner", async () => {
    db.person.findFirst.mockResolvedValue({ displayName: null, firstName: "Lina", lastName: "Muster" });
    await createDevelopmentSprint("club", "actor", { title: "April", ownerPersonId: "p1", owner: "Other" });
    expect(db.person.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "p1", tenantId: "club", isActive: true },
    }));
    expect(db.developmentSprint.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ owner: "Lina Muster", ownerPersonId: "p1" }),
    });
  });

  it("rejects unavailable owners without creating a phase", async () => {
    db.person.findFirst.mockResolvedValue(null);
    await expect(createDevelopmentSprint("club", "actor", {
      title: "April", ownerPersonId: "outside",
    })).rejects.toThrow(/Person/);
    expect(db.developmentSprint.create).not.toHaveBeenCalled();
  });

  it("keeps an external name without a person link", async () => {
    await createDevelopmentSprint("club", "actor", { title: "April", owner: "  Gast  " });
    expect(db.person.findFirst).not.toHaveBeenCalled();
    expect(db.developmentSprint.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ owner: "Gast", ownerPersonId: null }),
    });
  });

  it.each([new Date("2027-03-31"), new Date("invalid")])("rejects invalid end %s", async endsAt => {
    await expect(createDevelopmentSprint("club", "actor", {
      title: "April", startsAt: new Date("2027-04-01"), endsAt,
    })).rejects.toThrow(/Zeitraum/);
    expect(db.developmentSprint.create).not.toHaveBeenCalled();
  });
});
