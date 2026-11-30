import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSportingActivityDetailHrefFromResourceKey } from "@/lib/sporting-activity-detail/href";

/**
 * Root cause of reported Resultate 404: SceMatchCard `linkToDetail` sends users to the
 * generic consume route `/dashboard/activity/event/[eventId]`, which is a different
 * surface from Spieldetails and can 404 when match detail assembly fails eligibility.
 */
describe("Resultate activity/event 404 guard", () => {
  it("documents consume href shape for MATCH resource keys", () => {
    const href = buildSportingActivityDetailHrefFromResourceKey("event:match-ev-1");
    expect(href).toBe("/dashboard/activity/event/match-ev-1");
  });

  it("keeps Resultate rows from linking the card to consume detail", () => {
    const repoRoot = process.cwd();
    const matchcenterRow = readFileSync(
      join(repoRoot, "components/admin/matchcenter/SpieleManagementResultRow.tsx"),
      "utf8",
    );
    const teamRow = readFileSync(
      join(repoRoot, "components/admin/teams/results/TeamResultRow.tsx"),
      "utf8",
    );
    expect(matchcenterRow).toContain("linkToDetail={false}");
    expect(matchcenterRow).toContain("ResultateDetailsAction");
    expect(teamRow).toContain("linkToDetail={false}");
    expect(teamRow).toContain("ResultateDetailsAction");
  });
});