import { describe, expect, it } from "vitest";
import { effectiveSportOffer, recommendedStandings, sportOfferPreset, sportProfileLabel } from "../sport-offer-profile";

describe("sport offer defaults and effective capabilities", () => {
  it.each(["BASKETBALL","VOLLEYBALL","HOCKEY","HANDBALL","TENNIS","MULTISPORT","OTHER",null,"legacy"])("uses a neutral league recommendation without an assumed SFV provider (%s)", sport => {
    expect(sportOfferPreset(sport,"league")).toEqual({ participationType:"COMPETITION", tournamentOnly:false, standingsEnabled:false });
  });
  it("suggests football league standings, never training or tournaments", () => {
    expect(recommendedStandings("FOOTBALL","COMPETITION",false)).toBe(true);
    expect(sportOfferPreset("FOOTBALL","training")).toEqual({participationType:"TRAINING", tournamentOnly:false, standingsEnabled:false});
    expect(sportOfferPreset("FOOTBALL","tournament")).toEqual({participationType:"COMPETITION", tournamentOnly:true, standingsEnabled:false});
    expect(sportProfileLabel("BASKETBALL")).toBe("Basketball");
    expect(sportProfileLabel(null)).toBe("Sportneutral");
  });
  it.each([
    [{hasSeason:false, hasLeagueProvider:true},"no-season",false,false],
    [{hasSeason:true, hasLeagueProvider:true,tournamentOnly:true},"tournament",false,false],
    [{hasSeason:true, hasLeagueProvider:true,standingsEnabled:false},"disabled",true,false],
    [{hasSeason:true, hasLeagueProvider:false,standingsEnabled:true},"no-provider",true,false],
    [{hasSeason:true, hasLeagueProvider:true,standingsEnabled:true},"available",true,true],
  ] as const)("resolves canonical cause and capability for %o", (input, standingsReason, showMatches, showStandings) => {
    expect(effectiveSportOffer(input)).toEqual({standingsReason,showMatches,showStandings});
  });
});
