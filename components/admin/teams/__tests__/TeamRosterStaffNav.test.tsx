// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import TeamRosterStaffNav from "../TeamRosterStaffNav";

afterEach(cleanup);
test("keeps existing routes and marks the actual subsection", () => {
  render(<TeamRosterStaffNav teamId="team-1" active="staff" planningSeasonId="s-1" />);
  expect(screen.getByRole("link", { name: "Spielerkader" }).getAttribute("href")).toBe("/dashboard/teams/team-1/kader");
  expect(screen.getByRole("link", { name: "Staff & Trainerzugänge" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "Kaderplanung" }).getAttribute("href")).toBe("/dashboard/org-units?view=kaderplanung&from=s-1&focusTeam=team-1");
});
test("does not provide the planning link without the authorized season", () => {
  render(<TeamRosterStaffNav teamId="team-1" active="squad" />);
  expect(screen.queryByRole("link", { name: "Kaderplanung" })).toBeNull();
});
