/**
 * @vitest-environment jsdom
 *
 * components/admin/teams/__tests__/TeamsOverviewGrid.test.tsx
 *
 * TEAM-SFV-MAPPING-01 — MINIMAL TEAMS UX regression tests.
 *
 * Verifies that each team row shows enough to be visually distinguishable
 * even when several teams share a generic display name ("FC Allschwil"):
 * category, competition/league, season, and provider mapping/sync status.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TeamsOverviewGrid from "@/components/admin/teams/TeamsOverviewGrid";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({useRouter: () => ({push})}));

type TeamItem = Parameters<typeof TeamsOverviewGrid>[0]["teams"][number];

function makeTeam(overrides: Partial<TeamItem> = {}): TeamItem {
  return {
    id: "team-1",
    name: "FC Allschwil C1",
    slug: "sfv-31927",
    category: "JUNIOREN",
    genderGroup: null,
    ageGroup: "C",
    sortOrder: 0,
    isActive: true,
    websiteVisible: true,
    infoboardVisible: true,
    activeSeason: {
      seasonKey: "2027",
      seasonName: "2027/28",
      displayName: "FC Allschwil C1",
      shortName: "C1",
      status: "ACTIVE",
    },
    competition: { name: "Junioren C Promotion", shortName: "Jun. C Promo" },
    providerMapping: {
      provider: "SFV",
      isActive: true,
      lastSyncedAt: "2027-07-01T00:00:00.000Z",
      source: "SYNC",
    },
    ...overrides,
  };
}

describe("TeamsOverviewGrid — recognition (MINIMAL TEAMS UX)", () => {
  it("shows the competition/league beneath the team name", () => {
    render(<TeamsOverviewGrid teams={[makeTeam()]} />);

    expect(screen.getByText("Junioren C Promotion")).toBeTruthy();
  });

  it("distinguishes two same-named teams via their competition line", () => {
    const teamC1 = makeTeam({
      id: "team-c1",
      name: "FC Allschwil",
      activeSeason: {
        seasonKey: "2027",
        seasonName: "2027/28",
        displayName: "FC Allschwil",
        shortName: null,
        status: "ACTIVE",
      },
      competition: { name: "Junioren C Promotion", shortName: null },
    });
    const teamB1 = makeTeam({
      id: "team-b1",
      name: "FC Allschwil",
      category: "JUNIOREN",
      activeSeason: {
        seasonKey: "2027",
        seasonName: "2027/28",
        displayName: "FC Allschwil",
        shortName: null,
        status: "ACTIVE",
      },
      competition: { name: "Junioren B Promotion B1", shortName: null },
    });

    render(<TeamsOverviewGrid teams={[teamC1, teamB1]} />);

    expect(screen.getAllByText("FC Allschwil")).toHaveLength(2);
    expect(screen.getByText("Junioren C Promotion")).toBeTruthy();
    expect(screen.getByText("Junioren B Promotion B1")).toBeTruthy();
  });

  it("shows an active provider badge for a synced SFV team", () => {
    render(<TeamsOverviewGrid teams={[makeTeam()]} />);

    expect(screen.getByText("SFV")).toBeTruthy();
  });

  it("shows a stale/inactive provider badge when providerIsActive is false", () => {
    render(
      <TeamsOverviewGrid
        teams={[
          makeTeam({
            providerMapping: {
              provider: "SFV",
              isActive: false,
              lastSyncedAt: "2026-06-01T00:00:00.000Z",
              source: "SYNC",
            },
          }),
        ]}
      />,
    );

    expect(screen.getByText("SFV inaktiv")).toBeTruthy();
  });

  it("shows a manual badge for teams with no provider mapping", () => {
    render(<TeamsOverviewGrid teams={[makeTeam({ providerMapping: null })]} />);

    expect(screen.getByText("Manuell")).toBeTruthy();
  });

  it("shows a restrained 'Kein Wettbewerb' fallback when the team has no competition (no warning styling)", () => {
    render(<TeamsOverviewGrid teams={[makeTeam({ competition: null })]} />);

    expect(screen.queryByText("Junioren C Promotion")).toBeNull();
    expect(screen.getByText("Kein Wettbewerb")).toBeTruthy();
  });
});

// ── TEAM-IDENTITY-01 — canonical naming contract ──────────────────────────────

describe("TeamsOverviewGrid — TEAM-IDENTITY-01 canonical naming", () => {
  it("uses the resolved displayName (long name) as the primary title", () => {
    render(
      <TeamsOverviewGrid
        teams={[
          makeTeam({
            name: "Junioren B2",
            displayName: "FC Allschwil Junioren B2",
            compactName: "B2",
          }),
        ]}
      />,
    );

    expect(screen.getByText("FC Allschwil Junioren B2")).toBeTruthy();
  });

  it("shows the compact/short name as a secondary badge when it differs from the long name", () => {
    render(
      <TeamsOverviewGrid
        teams={[
          makeTeam({
            name: "FC Allschwil Junioren B2",
            displayName: "FC Allschwil Junioren B2",
            compactName: "B2",
          }),
        ]}
      />,
    );

    expect(screen.getByTitle("Kurzname")).toHaveTextContent("B2");
  });

  it("does not duplicate the short name badge when it equals the long name", () => {
    render(
      <TeamsOverviewGrid
        teams={[
          makeTeam({
            name: "Aktive",
            displayName: "Aktive",
            compactName: "Aktive",
          }),
        ]}
      />,
    );

    expect(screen.queryByTitle("Kurzname")).toBeNull();
  });

  it("falls back to Team.name when no resolved displayName is supplied (back-compat)", () => {
    render(
      <TeamsOverviewGrid
        teams={[
          makeTeam({
            name: "FC Allschwil C1",
            displayName: undefined,
            compactName: undefined,
            activeSeason: null,
          }),
        ]}
      />,
    );

    expect(screen.getByText("FC Allschwil C1")).toBeTruthy();
  });

  it("does not prominently render an externalTeamId anywhere in the row", () => {
    render(<TeamsOverviewGrid teams={[makeTeam()]} />);

    expect(screen.queryByText(/externalTeamId/i)).toBeNull();
    expect(screen.queryByText(/31927/)).toBeNull();
  });
});

it("combines team and competition terms and clears an empty search", () => {
  render(<TeamsOverviewGrid teams={[makeTeam({name:"FC Test", compactName:"U14", competition:{name:"Promotion",shortName:null}})]} />);
  const field = screen.getByRole("searchbox");
  fireEvent.change(field, {target:{value:"promotion u14"}});
  expect(screen.getByTestId("team-directory-row-team-1")).toBeVisible();
  fireEvent.change(field, {target:{value:"unbekannt"}});
  fireEvent.click(screen.getByText("Suche zurücksetzen"));
  expect(field).toHaveValue("");
});

it("combines category, publication, squad and search without treating an unassigned team as empty", () => {
  render(<TeamsOverviewGrid selectedSeasonName="Test" teams={[
    makeTeam({squadCount:0, websiteVisible:false, infoboardVisible:false}),
    makeTeam({id:"other", squadCount:12, category:"SENIOREN", websiteVisible:true}),
    makeTeam({id:"missing", activeSeason:null, squadCount:null}),
  ]} />);
  const choose = (name:string,value:string) => fireEvent.change(screen.getByLabelText(name),{target:{value}});
  choose("Teamstatus","unassigned");
  expect(screen.getByTestId("team-directory-row-missing")).toBeVisible();
  choose("Teamstatus","empty");
  choose("Kategorie","JUNIOREN");
  choose("Sichtbarkeit","internal");
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"C1"}});
  expect(screen.getByText("1 von 3 Teams")).toBeVisible();
  expect(screen.getByText(/Kader 0/)).toBeVisible();
  choose("Sichtbarkeit","web");
  expect(screen.getByText("Keine passenden Teams gefunden.")).toBeVisible();
  fireEvent.click(screen.getByText("Filter zurücksetzen"));
  expect(screen.getByText("3 von 3 Teams")).toBeVisible();
});

it("keeps similar seasons distinct and totals assigned places instead of people", () => {
  render(<TeamsOverviewGrid teams={[makeTeam({squadCount:18}),makeTeam({id:"t2",squadCount:12})]}
    selectedSeasonKey="2026-27" seasons={[
      {key:"2026-27",name:"Saison 2026/27",isActive:true},
      {key:"2026/27",name:"Season 2026/27",isActive:false}
    ]} />);
  expect(screen.getByText("Kaderplätze")).toHaveTextContent("30 Kaderplätze");
  fireEvent.change(screen.getByLabelText("Saison"), {target:{value:"2026/27"}});
  expect(push).toHaveBeenCalledWith("/dashboard/teams?season=2026%2F27");
});

it("finds accent-free queries and clears just the requested filter", () => {
  render(<TeamsOverviewGrid teams={[
    makeTeam({ name: "Étoile Zürich", category: "JUNIOREN", websiteVisible: true }),
    makeTeam({ id: "seniors", name: "Zürich Senioren", category: "SENIOREN", websiteVisible: false }),
  ]} />);
  const search = screen.getByRole("searchbox", { name: "Teams suchen" });
  fireEvent.change(search, { target: { value: "zurich" } });
  expect(screen.getByText("2 von 2 Teams")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Kategorie"), { target: { value: "JUNIOREN" } });
  fireEvent.change(screen.getByLabelText("Sichtbarkeit"), { target: { value: "web" } });
  fireEvent.click(screen.getByRole("button", { name: "Filter Junioren entfernen" }));
  expect(search).toHaveFocus();
  expect(search).toHaveValue("zurich");
  expect(screen.getByLabelText("Sichtbarkeit")).toHaveValue("web");
  expect(screen.getByText("1 von 2 Teams")).toBeVisible();
  expect(screen.getByTestId("team-directory-row-team-1")).toBeVisible();
});

describe("season organisation analysis",()=>{
  const teams=[makeTeam({id:"a",name:"Active juniors",websiteVisible:true}),makeTeam({id:"b",name:"Active seniors",category:"SENIOREN",websiteVisible:false})];
  const analytics={ok:true as const,teams:[{teamId:"a",unitId:"jun",roster:12,staff:2,trainerAccess:1,website:true,infoboard:true},
    {teamId:"b",unitId:null,roster:4,staff:1,trainerAccess:0,website:false,infoboard:true}],
    groups:[{id:"jun",name:"Juniorenabteilung",teams:1,roster:12,staff:2}],unassigned:{teams:1,roster:4,staff:1},
    totals:{teams:2,roster:16,staff:3,trainerAccess:1,website:1,infoboard:2}};
  it("filters by actual organisation assignment; shows real roster and staff quantities",()=>{
    render(<TeamsOverviewGrid teams={teams} analytics={analytics} selectedSeasonName="2027/28"/>);
    expect(screen.getByText("Staff 2")).toBeTruthy();
    const group=screen.getByRole("button",{name:/Juniorenabteilung/});
    fireEvent.click(group);
    expect(group.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("team-directory-row-a")).toBeTruthy();
    expect(screen.queryByTestId("team-directory-row-b")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:/Haupteinheit prüfen/}));
    expect(screen.queryByTestId("team-directory-row-a")).toBeNull();
    expect(screen.getByTestId("team-directory-row-b")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Alle"}));
    expect(screen.getByTestId("team-directory-row-a")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:/Website sichtbar/}));
    expect(screen.queryByTestId("team-directory-row-b")).toBeNull();
  });
  it("does not show organisation analytics for users who have no analytics payload",()=>{
    render(<TeamsOverviewGrid teams={teams}/>);
    expect(screen.queryByRole("complementary",{name:"Saisonanalyse"})).toBeNull();
    expect(screen.queryByText("Staff 2")).toBeNull();
  });
});

it("distinguishes inactive and archived seasonal placements from active and unassigned teams", () => {
  const base = makeTeam();
  render(<TeamsOverviewGrid selectedSeasonName="Test" teams={[
    base,
    makeTeam({id:"inactive",activeSeason:{...base.activeSeason!,status:"INACTIVE"},websiteVisible:false,infoboardVisible:false}),
    makeTeam({id:"archived",activeSeason:{...base.activeSeason!,status:"ARCHIVED"},websiteVisible:false,infoboardVisible:false}),
    makeTeam({id:"closed",isActive:false,websiteVisible:false,infoboardVisible:false}),
    makeTeam({id:"missing",activeSeason:null,websiteVisible:false,infoboardVisible:false}),
  ]}/>);
  expect(screen.getByTestId("team-directory-row-inactive")).toHaveTextContent("Inaktiv");
  expect(screen.getByTestId("team-directory-row-missing")).toHaveTextContent("Nicht zugeordnet");
  expect(screen.getByTestId("team-directory-row-archived")).toHaveTextContent("Archiviert");
  const choose = (value:string) => fireEvent.change(screen.getByLabelText("Teamstatus"),{target:{value}});
  choose("active");
  expect(screen.getByText("1 von 5 Teams")).toBeVisible();
  choose("inactive");
  expect(screen.getByTestId("team-directory-row-inactive")).toBeVisible();
  expect(screen.getByText("1 von 5 Teams")).toBeVisible();
  choose("archived");
  expect(screen.getByText("2 von 5 Teams")).toBeVisible();
  choose("unassigned");
  expect(screen.getByTestId("team-directory-row-missing")).toBeVisible();
  choose("");
  fireEvent.change(screen.getByLabelText("Sichtbarkeit"),{target:{value:"internal"}});
  expect(screen.getByText("Keine passenden Teams gefunden.")).toBeVisible();
});

it("makes the current-cockpit destination explicit when viewing another season", () => {
  render(<TeamsOverviewGrid teams={[makeTeam()]} selectedSeasonKey="previous" seasons={[
    {key:"previous",name:"2025/26",isActive:false},{key:"current",name:"2026/27",isActive:true}
  ]}/>);
  expect(screen.getByText(/Team-Cockpit öffnet die aktuelle Saison/)).toBeVisible();
  expect(screen.getByTestId("team-directory-row-team-1")).toHaveAttribute("href","/dashboard/teams/team-1");
});
