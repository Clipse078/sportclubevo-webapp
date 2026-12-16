import { expect, it, vi } from "vitest";
import { listInitiativeBacklog } from "../initiative-backlog";
import { buildVisibilityWhere } from "@/lib/visibility/visibility-filter";
import type { ActorContext } from "@/lib/visibility/actor-context";

const findMany = vi.hoisted(() => vi.fn(async () => []));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { initiative: { findMany } } }));

it("combines text, target, tenant and visibility predicates without overwriting either OR", async () => {
  const actor = { tenantId:"club", userId:"reader", permissionKeys:["initiatives.view"] } as unknown as ActorContext;
  await listInitiativeBacklog(actor, { search:"  Kurs ", targetId:"g1" });
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
    tenantId: "club",
    targetLinks: { some: { targetId: "g1" } },
    OR: ["title", "summary", "expectedOutcome"].map(key => ({ [key]: { contains: "Kurs", mode: "insensitive" } })),
    AND: [buildVisibilityWhere(actor)],
  }}));
});
