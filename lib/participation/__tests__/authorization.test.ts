/**
 * TEAM-COCKPIT-03A — participation authorization tests
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    person: { findFirst: vi.fn() },
  },
}));

import { prisma } from "@/lib/db/prisma";
import {
  assertActorCanRespondForPerson,
  getAuthorizedPersonIdsForUser,
} from "../authorization";
import { ParticipationUnauthorizedError } from "../errors";

const TENANT_A = "tenant-a";
const ACTOR_USER = "user-01";
const PLAYER_PERSON = "person-player";
const PARENT_PERSON = "person-parent";
const OTHER_PERSON = "person-other";

function actor(id: string, childPersonIds: string[] = []) {
  return {
    id, tenant: { communicationSafeguardingPolicy: null },
    guardianRelationshipsAsGuardian: childPersonIds.map(childPersonId => ({
      childPersonId, childPerson: { dateOfBirth: null },
    })),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TEAM-COCKPIT-03A — participation authorization", () => {
  it("allows player to respond for self", async () => {
    vi.mocked(prisma.person.findFirst).mockResolvedValue(actor(PLAYER_PERSON));

    const result = await assertActorCanRespondForPerson(TENANT_A, ACTOR_USER, PLAYER_PERSON);
    expect(result.source).toBe("PLAYER");
  });

  it("allows parent to respond for child via guardian relationship", async () => {
    vi.mocked(prisma.person.findFirst).mockResolvedValue(actor(PARENT_PERSON, [PLAYER_PERSON]));

    const result = await assertActorCanRespondForPerson(TENANT_A, ACTOR_USER, PLAYER_PERSON);
    expect(result.source).toBe("PARENT");
  });

  it("rejects unauthorized actor attempting to respond for another player", async () => {
    vi.mocked(prisma.person.findFirst).mockResolvedValue(actor(OTHER_PERSON));

    await expect(
      assertActorCanRespondForPerson(TENANT_A, ACTOR_USER, PLAYER_PERSON),
    ).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
  });

  it("returns authorized person ids for self and guardian children", async () => {
    vi.mocked(prisma.person.findFirst).mockResolvedValue(actor(PARENT_PERSON, [PLAYER_PERSON]));

    const ids = await getAuthorizedPersonIdsForUser(TENANT_A, ACTOR_USER);
    expect(ids).toEqual(expect.arrayContaining([PARENT_PERSON, PLAYER_PERSON]));
  });
});
