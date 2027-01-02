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

test("reserves the two mobile section slots and the separate planning row before font swap", () => {
  render(<TeamRosterStaffNav teamId="team-1" active="squad" planningSeasonId="s-1" />);
  expect(screen.getByRole("navigation",{name:"Kader & Staff"}).className).toContain("grid-cols-2");
  for (const name of ["Spielerkader","Staff & Trainerzugänge"]) {
    const link=screen.getByRole("link",{name});
    expect(link.className).toContain("h-14");expect(link.className).toContain("min-w-0");
  }
  expect(screen.getByRole("link",{name:"Kaderplanung"}).className).toContain("col-span-2");
  expect(screen.getByRole("link",{name:"Spielerkader"}).getAttribute("aria-current")).toBe("page");
});
