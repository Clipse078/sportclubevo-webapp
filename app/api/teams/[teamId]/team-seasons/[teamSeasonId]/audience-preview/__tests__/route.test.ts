import { beforeEach, expect, it, vi } from "vitest";

const preview = vi.hoisted(() => vi.fn());
vi.mock("@/lib/org/audience-preview", () => ({ previewTeamSettingsAudience: preview }));

import { GET } from "../route";

const endpoint = "https://example.invalid/api/teams/team/team-seasons/season/audience-preview";
const context = { params: Promise.resolve({ teamId: "team", teamSeasonId: "season" }) };

beforeEach(() => vi.resetAllMocks());

it("uses address parameters and a single expected primary unit only", async () => {
  preview.mockResolvedValueOnce({ kind: "ok", counts: { total: 4, viaGuardian: 2 } });
  const response = await GET(new Request(endpoint + "?primaryOrgUnitId=unit&tenantId=untrusted"), context);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ total: 4, viaGuardian: 2 });
  expect(preview).toHaveBeenCalledExactlyOnceWith({ teamId: "team", teamSeasonId: "season", primaryOrgUnitId: "unit" });
});

it.each(["", "?primaryOrgUnitId=u&primaryOrgUnitId=v", "?primaryOrgUnitId=%20u", "?primaryOrgUnitId=u%00v"])(
  "rejects misformed placement requests before calling the preview (%s)", async (query) => {
    const response = await GET(new Request(endpoint + query), context);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(preview).not.toHaveBeenCalled();
  },
);

it.each([["denied", 403], ["unavailable", 404]])("keeps %s responses private", async (kind, status) => {
  preview.mockResolvedValueOnce({ kind });
  const response = await GET(new Request(endpoint + "?primaryOrgUnitId=unit"), context);
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("gives a retryable error without disclosing internal error details", async () => {
  preview.mockRejectedValueOnce(new Error("internal fixture"));
  const response = await GET(new Request(endpoint + "?primaryOrgUnitId=unit"), context);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Vorschau momentan nicht verfügbar." });
});
