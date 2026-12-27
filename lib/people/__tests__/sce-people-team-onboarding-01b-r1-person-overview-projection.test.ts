/**
 * SCE-PEOPLE-TEAM-ONBOARDING-01B-R1 — Person Übersicht deduplication.
 */

import { describe, expect, it } from "vitest";
import {
  buildPersonOverviewAssignmentProjection,
  personAssignmentRepeatsSportingMembership,
} from "@/lib/people/person-overview-assignment-projection";
import { PERSON_FUNCTIONS } from "@/lib/people/functions";

const teamF2 = { id: "team-f2", name: "FC Allschwil Junioren F2" };
const teamF1 = { id: "team-f1", name: "FC Allschwil Junioren F1" };

function assignment(
  id: string,
  functionKey: string,
  team: { id: string; name: string } | null = teamF2,
) {
  return { id, status: "ACTIVE", functionKey, team };
}

describe("buildPersonOverviewAssignmentProjection", () => {
  it("hides trainer PersonAssignment when TrainerTeamMember exists for same team (Human UAT F2)", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [assignment("a-trainer", PERSON_FUNCTIONS.HEAD_COACH)],
      squadMemberships: [],
      trainerMemberships: [{ status: "ACTIVE", teamSeason: { team: teamF2 } }],
    });

    expect(result.incompleteTrainerAssignments).toHaveLength(0);
    expect(result.weitereAssignments.map((a) => a.id)).toEqual([]);
    expect(result.suppressedFromWeitereIds).toContain("a-trainer");
  });

  it("keeps distinct organisational assignment (Teammanager) with trainer membership", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [assignment("a-tm", PERSON_FUNCTIONS.TEAM_MANAGER)],
      squadMemberships: [],
      trainerMemberships: [{ status: "ACTIVE", teamSeason: { team: teamF2 } }],
    });

    expect(result.weitereAssignments.map((a) => a.id)).toEqual(["a-tm"]);
  });

  it("shows incomplete trainer assignment when no TrainerTeamMember", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [assignment("a-trainer", PERSON_FUNCTIONS.HEAD_COACH)],
      squadMemberships: [],
      trainerMemberships: [],
    });

    expect(result.incompleteTrainerAssignments.map((a) => a.id)).toEqual(["a-trainer"]);
    expect(result.weitereAssignments).toHaveLength(0);
  });

  it("TrainerTeamMember only — no assignments", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [],
      squadMemberships: [],
      trainerMemberships: [{ status: "ACTIVE", teamSeason: { team: teamF2 } }],
    });

    expect(result.weitereAssignments).toHaveLength(0);
    expect(result.incompleteTrainerAssignments).toHaveLength(0);
  });

  it("PersonAssignment only — surfaces under incomplete trainer", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [assignment("only-assign", PERSON_FUNCTIONS.HEAD_COACH)],
      squadMemberships: [],
      trainerMemberships: [],
    });

    expect(result.incompleteTrainerAssignments.map((a) => a.id)).toEqual(["only-assign"]);
  });

  it("Player squad + unrelated org assignment retained", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [
        assignment("player-assign", PERSON_FUNCTIONS.PLAYER, teamF2),
        assignment("board", PERSON_FUNCTIONS.BOARD_MEMBER, null),
      ],
      squadMemberships: [{ status: "ACTIVE", teamSeason: { team: teamF2 } }],
      trainerMemberships: [],
    });

    expect(result.weitereAssignments.map((a) => a.id)).toEqual(["board"]);
    expect(result.suppressedFromWeitereIds).toContain("player-assign");
  });

  it("multi-team: suppresses only matching team trainer assignment", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [
        assignment("f2-trainer", PERSON_FUNCTIONS.HEAD_COACH, teamF2),
        assignment("f1-trainer", PERSON_FUNCTIONS.HEAD_COACH, teamF1),
      ],
      squadMemberships: [],
      trainerMemberships: [{ status: "ACTIVE", teamSeason: { team: teamF2 } }],
    });

    expect(result.incompleteTrainerAssignments.map((a) => a.id)).toEqual(["f1-trainer"]);
    expect(result.suppressedFromWeitereIds).toContain("f2-trainer");
  });

  it("inactive trainer membership does not suppress assignment", () => {
    const result = buildPersonOverviewAssignmentProjection({
      assignments: [assignment("a-trainer", PERSON_FUNCTIONS.HEAD_COACH)],
      squadMemberships: [],
      trainerMemberships: [{ status: "INACTIVE", teamSeason: { team: teamF2 } }],
    });

    expect(result.incompleteTrainerAssignments.map((a) => a.id)).toEqual(["a-trainer"]);
  });
});

describe("personAssignmentRepeatsSportingMembership", () => {
  it("matches trainer keys only for sporting subset", () => {
    const playerIds = new Set([teamF2.id]);
    const trainerIds = new Set([teamF2.id]);

    expect(
      personAssignmentRepeatsSportingMembership(
        assignment("x", PERSON_FUNCTIONS.HEAD_COACH),
        playerIds,
        trainerIds,
      ),
    ).toBe(true);

    expect(
      personAssignmentRepeatsSportingMembership(
        assignment("x", PERSON_FUNCTIONS.TEAM_MANAGER),
        playerIds,
        trainerIds,
      ),
    ).toBe(false);
  });
});

describe("season-specific roster truth",()=>{
  const current = {id:"fictional-now",name:"2026/27"};
  const past = {id:"fictional-past",name:"2025/26"};
  const future = {id:"fictional-future",name:"2027/28"};
  const membership = (season:{id:string;name:string}, status="ACTIVE") => ({status, teamSeason:{team:teamF2,season}});
  it("does not let last season's same-team membership suppress current incomplete assignment",()=>{
    const result = buildPersonOverviewAssignmentProjection({
      currentSeasonId:current.id,
      assignments:[
        {...assignment("now-player",PERSON_FUNCTIONS.PLAYER),season:current},
        {...assignment("now-trainer",PERSON_FUNCTIONS.HEAD_COACH),season:current},
        {...assignment("past",PERSON_FUNCTIONS.PLAYER),season:past},
        {...assignment("future",PERSON_FUNCTIONS.HEAD_COACH),season:future},
      ],
      squadMemberships:[membership(past)], trainerMemberships:[membership(past),membership(future)],
    });
    expect(result.incompletePlayerAssignments.map(r=>r.id)).toEqual(["now-player"]);
    expect(result.incompleteTrainerAssignments.map(r=>r.id)).toEqual(["now-trainer"]);
    expect(result.weitereAssignments).toEqual([]);
  });
  it("does not hide a seasonal assignment from a different season even without a selected season",()=>{
    const result=buildPersonOverviewAssignmentProjection({
      assignments:[{...assignment("now",PERSON_FUNCTIONS.PLAYER),season:current}],
      squadMemberships:[membership(past)],trainerMemberships:[],
    });
    expect(result.incompletePlayerAssignments.map(r=>r.id)).toEqual(["now"]);
  });
  it("matches seasonless legacy functions only against current membership when season selected",()=>{
    const input={currentSeasonId:current.id,assignments:[assignment("player",PERSON_FUNCTIONS.PLAYER)],trainerMemberships:[]};
    expect(buildPersonOverviewAssignmentProjection({...input,squadMemberships:[membership(past)]}).incompletePlayerAssignments).toHaveLength(1);
    expect(buildPersonOverviewAssignmentProjection({...input,squadMemberships:[membership(current,"INJURED")]}).incompletePlayerAssignments).toHaveLength(0);
    expect(buildPersonOverviewAssignmentProjection({...input,squadMemberships:[membership(current,"ARCHIVED")]}).incompletePlayerAssignments).toHaveLength(1);
  });
});
