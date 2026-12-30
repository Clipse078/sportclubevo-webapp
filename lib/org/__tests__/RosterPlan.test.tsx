// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { RosterPlan } from "../RosterPlan";
import type { PlanningRow } from "../roster-planning";

vi.mock("@/components/shared/PersonAvatar", () => ({ PersonAvatar: () => null }));
afterEach(cleanup);

const row = (id: string, current: string[], upcoming: string[], primary: string | null): PlanningRow => ({
  id, name: id, imageUrl: null, current, upcoming, blockedGroups: [], currentPrimary: primary,
});

test("separates legitimate secondary teams from unresolved primary assignments in the review filter", () => {
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a", "b"], [], "a"), row("Fiktiv B", ["a", "b"], [], null),
      row("Fiktiv C", [], ["n"], null)]} />);
  expect(screen.getByText("Hauptteam", { exact: true }).parentElement?.textContent).toBe("Hauptteam · Rot");
  expect(screen.getByText(/Zusatzteam · Blau/)).toBeDefined();
  expect(screen.getByText("Hauptteam prüfen")).toBeDefined();
  expect(screen.queryByRole("combobox", { name: "Zielteam für Fiktiv C" })).toBeNull();
  fireEvent.click(screen.getByRole("switch", { name: /Prüfen · 1/ }));
  expect(screen.queryByText("Fiktiv A")).toBeNull();
  expect(screen.getByText("Fiktiv B")).toBeDefined();
  expect(screen.queryByText("Fiktiv C")).toBeNull();
});

test("allows an independent new draft even when a different existing assignment needs review", () => {
  const save = vi.fn(async () => ({ ok: true as const, revision: 1 }));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a"], [], "a"), row("Fiktiv B", ["a", "b"], [], null)]}
    saveDraftAction={save} />);
  const select = screen.getByRole("combobox", { name: "Zielteam für Fiktiv A" });
  fireEvent.change(select, { target: { value: "n" } });
  expect(within(select).getByRole("option", { name: "Neu" })).toBeDefined();
  const button = screen.getByRole("button", { name: "Entwurf speichern" }) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  expect(save).toHaveBeenCalledWith(0, [{ personId: "Fiktiv A", teamSeasonId: "n" }]);
});

test("focuses a team without losing the other teams' existing draft proposals", () => {
  const save = vi.fn(async () => ({ ok: true as const, revision: 3 }));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28" initialTeamId="a"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a"], [], "a"), row("Fiktiv B", ["b"], [], "b")]}
    draft={{ revision: 2, proposals: [{ personId: "Fiktiv B", teamSeasonId: "n" }] }}
    saveDraftAction={save} />);
  expect(screen.getByText("Fiktiv A")).toBeDefined();
  expect(screen.queryByText("Fiktiv B")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Zielteam für Fiktiv A" }), { target: { value: "n" } });
  fireEvent.click(screen.getByRole("button", { name: "Entwurf speichern" }));
  expect(save).toHaveBeenCalledWith(2, [
    { personId: "Fiktiv B", teamSeasonId: "n" }, { personId: "Fiktiv A", teamSeasonId: "n" },
  ]);
  fireEvent.change(screen.getByRole("combobox", { name: "Ausgangsteam filtern" }), { target: { value: "b" } });
  expect(screen.getByText("Fiktiv B")).toBeDefined();
  expect(screen.queryByText("Fiktiv A")).toBeNull();
});
