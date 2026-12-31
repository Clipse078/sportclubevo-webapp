// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LEGACY_MEMBERSHIP_CLASSES } from "@/lib/people/membership-category-policy";
import MembershipCategoryManager from "../MembershipCategoryManager";
import { MembershipCategoryReview } from "../MembershipCategoryReview";

const result = {
  day: "2026-12-27",
  rows: LEGACY_MEMBERSHIP_CLASSES.map(({ value }, index) => ({
    legacyType: value, current: index === 0 ? 3 : 0, unclassified: index === 0 ? 2 : 0, archived: index === 0 ? 1 : 0,
  })),
};

afterEach(() => vi.unstubAllGlobals());

it("loads the aggregate only after intent and distinguishes legacy from retired categories", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ review: result }));
  vi.stubGlobal("fetch", fetch);
  render(<MembershipCategoryReview />);
  expect(fetch).not.toHaveBeenCalled();
  const load = screen.getByRole("button", { name: "Bestand prüfen" });
  fireEvent.click(load);
  fireEvent.click(load);
  expect(await screen.findByRole("status")).toHaveTextContent("27.12.26");
  expect(screen.getByText("Aktivmitglied")).toBeInTheDocument();
  expect(screen.getByText("ohne eigenen Typ", { exact: false, selector: "span" })).toHaveTextContent("2 ohne eigenen Typ");
  expect(screen.getByText("mit archiviertem Typ", { exact: false, selector: "span" })).toHaveTextContent("1 mit archiviertem Typ");
  expect(screen.queryByText("Passivmitglied")).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/membership-categories?review=legacy", { cache: "no-store" });
});

it("shows an error on incomplete data and real empty content only after a valid retry", async () => {
  const empty = { ...result, rows: result.rows.map(row => ({ ...row, current: 0, unclassified: 0, archived: 0 })) };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ review: { ...empty, rows: [] } }))
    .mockResolvedValueOnce(Response.json({ review: empty }));
  vi.stubGlobal("fetch", fetch);
  render(<MembershipCategoryReview />);
  fireEvent.click(screen.getByRole("button", { name: "Bestand prüfen" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.queryByText("Keine aktiven Mitgliedschaften vorhanden.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(await screen.findByText("Keine aktiven Mitgliedschaften vorhanden.")).toBeVisible();
});

it("does not expose the read when the catalogue is only readable", () => {
  render(<MembershipCategoryManager initialCategories={[]} canManage={false} />);
  expect(screen.queryByRole("button", { name: "Bestand prüfen" })).not.toBeInTheDocument();
});

it("separates review reasons, ignores archived candidates and never writes", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({review:result}));
  vi.stubGlobal("fetch",fetch);
  render(<MembershipCategoryReview categories={[
    {legacyType:"ACTIVE_MEMBER", name:"Aktiv A", archivedAt:null},
    {legacyType:"ACTIVE_MEMBER", name:"Aktiv B", archivedAt:null},
    {legacyType:"ACTIVE_MEMBER", name:"Alt", archivedAt:"2025-06-01"},
    {legacyType:"OTHER", name:"Anderer Typ", archivedAt:null},
  ]}/>);
  fireEvent.click(screen.getByRole("button",{name:"Bestand prüfen"}));
  expect(await screen.findByText("Zu prüfen · 3")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Ohne Typ · 2"}));
  expect(screen.getByText("Zu prüfen · 2")).toBeVisible();
  fireEvent.click(screen.getByText("2 mögliche Typen vergleichen"));
  expect(screen.getByText("Aktiv A")).toBeInTheDocument();
  expect(screen.getByText("Aktiv B")).toBeInTheDocument();
  expect(screen.queryByText("Alt")).toBeNull();
  expect(screen.queryByText("Anderer Typ")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Typ archiviert · 1"}));
  expect(screen.getByText("Zu prüfen · 1")).toBeVisible();
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/membership-categories?review=legacy",{cache:"no-store"});
});
