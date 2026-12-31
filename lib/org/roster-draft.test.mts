import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  actor: vi.fn(), live: vi.fn(), lookup: vi.fn(), create: vi.fn(), update: vi.fn(),
  readPlan: vi.fn(), tx: vi.fn(), add:vi.fn(), assign:vi.fn(), supports:vi.fn(), audit:vi.fn(), revalidate:vi.fn(),
}));
vi.mock("next/cache", () => ({revalidatePath:f.revalidate}));
vi.mock("@/lib/teams/roster-membership-service", () => ({addPlayerToTeamSeason:f.add}));
vi.mock("@/lib/teams/roster-primary", () => ({assignPlannedRosterPrimary:f.assign,supportsRosterPrimary:f.supports}));
vi.mock("./roster-access", () => ({ rosterActor: f.actor, liveRosterActor: f.live }));
vi.mock("./roster-source", () => ({ readRosterPlan: f.readPlan }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: f.tx, rosterPlanDraft: { findUnique: f.lookup } },
}));
import { loadRosterDraft, saveRosterDraft, publishRosterDraft } from "./roster-draft";

const scope = { tenantId: "club", fromSeasonId: "s26", toSeasonId: "s27" };
const person = { id: "player", current: ["original"], upcoming: [], blockedGroups: [] };
const team = { id: "new", ageGroup: "C" };
const proposal = { personId: "player", teamSeasonId: "new" };
const plan = { current: { id: "s26" }, upcoming: { id: "s27" }, rows: [person], upcomingTeams: [team], tooLarge: false };
const transaction = { rosterPlanDraft: { create: f.create, updateMany: f.update, findUnique:f.lookup }, auditLog:{create:f.audit} };

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("planner");
  f.live.mockResolvedValue("planner");
  f.readPlan.mockResolvedValue(plan);
  f.tx.mockImplementation(callback => callback(transaction));
  f.lookup.mockResolvedValue({ revision: 4, proposals: [proposal] });
  f.update.mockResolvedValue({ count: 1 });
});

test("reads only the planner's draft for the exact tenant and season pair", async () => {
  expect(await loadRosterDraft(scope)).toEqual({ revision: 4, proposals: [proposal] });
  const key = {
    tenantId: "club", ownerId: "planner", fromSeasonId: "s26", toSeasonId: "s27",
  };
  expect(f.lookup).toHaveBeenCalledWith({
    where: { tenantId_ownerId_fromSeasonId_toSeasonId: key },
    select: { revision: true, proposals: true },
  });
  expect(f.actor).toHaveBeenCalledWith("club", true);
  f.actor.mockResolvedValue("other");
  f.lookup.mockResolvedValue(null);
  expect(await loadRosterDraft(scope)).toEqual({ revision: 0, proposals: [] });
  expect(f.lookup.mock.lastCall?.[0].where.tenantId_ownerId_fromSeasonId_toSeasonId.ownerId).toBe("other");
});

test("withholds the private draft after loss of access and preserves the unmigrated comparison fallback", async () => {
  f.actor.mockResolvedValueOnce("planner").mockResolvedValueOnce(null);
  expect(await loadRosterDraft(scope)).toBeNull();
  f.lookup.mockRejectedValue({ code: "P2021" });
  expect(await loadRosterDraft(scope)).toBeNull();
});

test("rejects a forged tenant or a view-only role before the draft lookup or a write", async () => {
  f.actor.mockResolvedValue(null);
  expect(await loadRosterDraft(scope)).toBeNull();
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.tx).not.toHaveBeenCalled();
});

test("persists a proposal only in the draft and uses the same roster source restricted to proposed people", async () => {
  expect(await saveRosterDraft(scope, 0, [{ ...proposal, name: "Ignored" } as typeof proposal]))
    .toEqual({ ok: true, revision: 1 });
  expect(f.tx.mock.lastCall?.[1]).toEqual({ isolationLevel: "Serializable" });
  expect(f.readPlan).toHaveBeenCalledWith(transaction, "club", "s26", "s27", ["player"]);
  expect(f.create).toHaveBeenCalledWith({ data: { ...scope, ownerId: "planner", proposals: [proposal] } });
  expect(f.update).not.toHaveBeenCalled();
});

test.each([
  { ...plan, upcoming: { id: "different-season" } },
  { ...plan, rows: [] },
  { ...plan, rows: [{ ...person, current: [] }] },
  { ...plan, rows: [{ ...person, upcoming: ["changed-squad"] }] },
  { ...plan, rows: [{ ...person, blockedGroups: ["C"] }] },
  { ...plan, upcomingTeams: [] },
])("rejects a stale roster or out-of-scope target without persisting a partial selection", async next => {
  f.readPlan.mockResolvedValue(next);
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.update).not.toHaveBeenCalled();
});

test("rechecks live write access after reading the canonical rosters", async () => {
  f.live.mockResolvedValueOnce("planner").mockResolvedValueOnce(null);
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
});

test("clears proposals only for the expected draft revision", async () => {
  expect(await saveRosterDraft(scope, 4, [])).toEqual({ ok: true, revision: 5 });
  expect(f.update).toHaveBeenCalledWith({
    where: { ...scope, ownerId: "planner", revision: 4 },
    data: { proposals: [], revision: { increment: 1 } },
  });
  f.update.mockResolvedValue({ count: 0 });
  expect(await saveRosterDraft(scope, 4, [])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
});

test("rejects a concurrent first save and duplicate entries in a single draft", async () => {
  f.create.mockRejectedValue({ code: "P2002" });
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  f.tx.mockClear();
  expect(await saveRosterDraft(scope, 0, [proposal, { ...proposal, teamSeasonId: "two" }]))
    .toMatchObject({ ok: false });
  expect(f.tx).not.toHaveBeenCalled();
});

const publishPlan = { ...plan, current:{id:"s26",active:true,start:100}, upcoming:{id:"s27",active:false,start:200},
  upcomingTeams:[{...team,teamId:"stable"}] };

function setupPublish() {
  f.readPlan.mockResolvedValue(publishPlan);
  f.supports.mockResolvedValue(true);
  f.add.mockResolvedValue({ok:true,outcome:"CREATED",squadMember:{id:"member"}});
}
test("publishes only the exact saved proposals as internal primary assignments, preserving the rest of the draft", async () => {
  setupPublish();
  const remaining = {personId:"other",teamSeasonId:"other-team"};
  f.lookup.mockResolvedValue({revision:4,proposals:[proposal,remaining]});
  expect(await publishRosterDraft(scope,4,[proposal],true)).toEqual({ok:true,revision:5,published:[proposal]});
  expect(f.update).toHaveBeenCalledWith({where:{...scope,ownerId:"planner",revision:4},
    data:{proposals:[remaining],revision:{increment:1}}});
  expect(f.add).toHaveBeenCalledWith({tenantId:"club",teamId:"stable",teamSeasonId:"new",personId:"player",isWebsiteVisible:false},transaction);
  expect(f.assign).toHaveBeenCalledWith(transaction,{tenantId:"club",fromSeasonId:"s26",seasonId:"s27",teamSeasonId:"new",personId:"player"});
  expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({tenantId:"club",actorUserId:"planner",entityId:"member",metadataJson:expect.objectContaining({source:"roster-plan-publish",placement:"primary"})})}));
  expect(f.tx).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable",timeout:15000});
});
test("requires explicit confirmation, a saved exact revision, and matching saved person/team IDs",async()=>{
  setupPublish();
  expect(await publishRosterDraft(scope,4,[proposal],false)).toMatchObject({ok:false});
  expect(await publishRosterDraft(scope,3,[proposal],true)).toMatchObject({ok:false});
  expect(await publishRosterDraft(scope,4,[{...proposal,teamSeasonId:"foreign"}],true)).toMatchObject({ok:false});
  expect(f.update).not.toHaveBeenCalled();
  expect(f.add).not.toHaveBeenCalled();
});
test.each([
  {...publishPlan,current:{id:"s26",active:false,start:100}},
  {...publishPlan,upcoming:{id:"s27",active:true,start:200}},
  {...publishPlan,rows:[{...person,upcoming:["secondary"]}]},
  {...publishPlan,rows:[]},
  {...publishPlan,upcomingTeams:[]},
])("rejects stale, historical or unauthorized assignments",async next=>{
  setupPublish();f.readPlan.mockResolvedValue(next);
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  expect(f.update).not.toHaveBeenCalled();
  expect(f.add).not.toHaveBeenCalled();
});
test("rejects revoked authority and conflicting draft updates without a roster write",async()=>{
  setupPublish();f.live.mockResolvedValueOnce("planner").mockResolvedValueOnce(null);
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  f.live.mockResolvedValue("planner");f.update.mockResolvedValue({count:0});
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  expect(f.add).not.toHaveBeenCalled();
});
test("does not report success or invalidate on assignment/audit failure",async()=>{
  setupPublish();f.assign.mockRejectedValue(new Error("conflict"));
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  expect(f.audit).not.toHaveBeenCalled();
  expect(f.revalidate).not.toHaveBeenCalled();
});

test("never replaces an archived or otherwise existing target membership during draft publication",async()=>{
  setupPublish();f.add.mockResolvedValue({ok:true,outcome:"REACTIVATED",squadMember:{id:"existing"}});
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  expect(f.assign).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

const extra = {id:"extra",teamId:"stable-extra",ageGroup:"D"};
const both = {...proposal,secondaryTeamSeasonId:"extra"};

test("stores a private two-team draft and validates distinct, eligible tenant targets", async () => {
  f.readPlan.mockResolvedValue({...plan,upcomingTeams:[team,extra]});
  expect(await saveRosterDraft(scope,0,[both])).toEqual({ok:true,revision:1});
  expect(f.create).toHaveBeenCalledWith({data:{...scope,ownerId:"planner",proposals:[both]}});
  f.create.mockClear();
  for(const invalid of [{...proposal,secondaryTeamSeasonId:"new"},{...proposal,secondaryTeamSeasonId:"foreign"}]){
    expect(await saveRosterDraft(scope,0,[invalid])).toMatchObject({ok:false});
  }
  f.readPlan.mockResolvedValue({...plan,upcomingTeams:[team,extra],rows:[{...person,blockedGroups:["D"]}]});
  expect(await saveRosterDraft(scope,0,[both])).toMatchObject({ok:false});
  expect(f.create).not.toHaveBeenCalled();
});

test("publishes the additional team only after the exact confirmed primary and audits both", async () => {
  setupPublish();
  f.readPlan.mockResolvedValue({...publishPlan,upcomingTeams:[...publishPlan.upcomingTeams,extra]});
  f.lookup.mockResolvedValue({revision:4,proposals:[both]});
  f.add.mockResolvedValueOnce({ok:true,outcome:"CREATED",squadMember:{id:"primary"}})
    .mockResolvedValueOnce({ok:true,outcome:"CREATED",squadMember:{id:"additional"}});
  expect(await publishRosterDraft(scope,4,[proposal],true)).toMatchObject({ok:false});
  expect(f.add).not.toHaveBeenCalled();
  expect(await publishRosterDraft(scope,4,[both],true)).toEqual({ok:true,revision:5,published:[both]});
  expect(f.add).toHaveBeenNthCalledWith(2,{tenantId:"club",teamId:"stable-extra",teamSeasonId:"extra",personId:"player",isWebsiteVisible:false},transaction);
  expect(f.assign).toHaveBeenCalledTimes(1);
  expect(f.assign.mock.invocationCallOrder[0]).toBeLessThan(f.add.mock.invocationCallOrder[1]);
  expect(f.audit).toHaveBeenCalledTimes(2);
  expect(f.audit).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({entityId:"additional",metadataJson:expect.objectContaining({placement:"secondary"})})}));
});

test("aborts the whole transaction when the additional placement already exists",async()=>{
  setupPublish();
  f.readPlan.mockResolvedValue({...publishPlan,upcomingTeams:[...publishPlan.upcomingTeams,extra]});
  f.lookup.mockResolvedValue({revision:4,proposals:[both]});
  f.add.mockResolvedValueOnce({ok:true,outcome:"CREATED",squadMember:{id:"primary"}})
    .mockResolvedValueOnce({ok:true,outcome:"REACTIVATED",squadMember:{id:"existing"}});
  expect(await publishRosterDraft(scope,4,[both],true)).toMatchObject({ok:false});
  expect(f.revalidate).not.toHaveBeenCalled();
  expect(f.audit).toHaveBeenCalledTimes(1);
});

test("persists a reviewed player status for private planning, refusing inactive or forged states",async()=>{
  const injured={...proposal,status:"INJURED" as const};
  expect(await saveRosterDraft(scope,0,[injured])).toEqual({ok:true,revision:1});
  expect(f.create).toHaveBeenCalledWith({data:{...scope,ownerId:"planner",proposals:[injured]}});
  f.create.mockClear();
  expect(await saveRosterDraft(scope,0,[{...proposal,status:"ARCHIVED" as never}])).toMatchObject({ok:false});
  expect(f.create).not.toHaveBeenCalled();
  expect(await saveRosterDraft(scope,0,[{...proposal,status:"ACTIVE"}])).toEqual({ok:true,revision:1});
  expect(f.create).toHaveBeenCalledWith({data:{...scope,ownerId:"planner",proposals:[proposal]}});
});

test("requires the saved status at publication, applies it privately to both placements and audits it",async()=>{
  setupPublish();
  const bothInjured={...both,status:"INJURED" as const};
  f.readPlan.mockResolvedValue({...publishPlan,upcomingTeams:[...publishPlan.upcomingTeams,extra]});
  f.lookup.mockResolvedValue({revision:4,proposals:[bothInjured]});
  expect(await publishRosterDraft(scope,4,[{...both,status:"ABSENT"}],true)).toMatchObject({ok:false});
  expect(f.add).not.toHaveBeenCalled();
  expect(await publishRosterDraft(scope,4,[bothInjured],true)).toEqual({ok:true,revision:5,published:[bothInjured]});
  expect(f.add).toHaveBeenCalledTimes(2);
  for(const [input] of f.add.mock.calls) expect(input).toMatchObject({status:"INJURED",isWebsiteVisible:false});
  expect(f.assign).toHaveBeenCalledWith(transaction,expect.objectContaining({status:"INJURED",teamSeasonId:"new"}));
  for(const [input] of f.audit.mock.calls) expect(input.data.metadataJson.playerStatus).toBe("INJURED");
});
