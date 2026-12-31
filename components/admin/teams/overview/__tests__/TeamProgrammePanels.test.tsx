// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it,vi } from "vitest";
import { createTeamCockpitResultFixture } from "@/lib/teams/team-cockpit-match-fixtures";
import { TeamProgrammeCapabilities,TeamProgrammeSportingPanels } from "../TeamProgrammePanels";
vi.mock("@/components/sporting-activity/SceMatchCard",()=>({SceMatchCard:()=> <div data-testid="canonical-result-card"/>}));
it("renders bounded real result cards and no settings link for the reader",()=>{
  const caps=renderToStaticMarkup(<TeamProgrammeCapabilities teamId="team" showMatches standingsEnabled={false} hasMapping canManage={false}/>);
  expect(caps).toContain("Für diese Saison deaktiviert");
  expect(caps).not.toContain("Sportangebot verwalten");
  const result=createTeamCockpitResultFixture();
  const html=renderToStaticMarkup(<TeamProgrammeSportingPanels teamId="team" showMatches showStandings={false} data={{competition:null,nextMatches:[],results:[result],standings:null}} unavailable={false} formatConfig={{locale:"de-CH",timezone:"Europe/Zurich"}}/>);
  expect(html).toContain("canonical-result-card");
  expect(html).toContain("/dashboard/teams/team/resultate");
  expect(html).not.toContain("/dashboard/teams/team/rangliste");
});
it("distinguishes tournament-only, no mapping and unavailable results without exposing forbidden controls",()=>{
  const html=renderToStaticMarkup(<TeamProgrammeSportingPanels teamId="team" showMatches={false} showStandings={false} data={null} unavailable={false} formatConfig={{}}/>);
  expect(html).toContain("Kein Spielbetrieb");
  expect(html).not.toContain("/resultate");
  const caps=renderToStaticMarkup(<TeamProgrammeCapabilities teamId="team" showMatches standingsEnabled hasMapping={false} canManage/>);
  expect(caps).toContain("Keine Liga-Zuordnung");
  expect(caps).toContain("/dashboard/teams/team/administration");
  expect(renderToStaticMarkup(<TeamProgrammeSportingPanels teamId="team" showMatches showStandings data={null} unavailable formatConfig={{}}/>)).toContain("Resultate derzeit nicht verfügbar");
});
