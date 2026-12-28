import { describe, expect, it } from "vitest";
import { buildTeamInventory, TEAM_INVENTORY_ARTICLE_LIMIT, TEAM_INVENTORY_TEAM_LIMIT, TEAM_INVENTORY_LOT_LIMIT, type TeamInventorySource, type TeamInventoryTeam } from "./team-inventory";

const today = "2026-12-28";
const teams: TeamInventoryTeam[] = [
  { id: "team-a", name: "Junioren F2", isActive: true },
  { id: "team-b", name: "Junioren E1", isActive: true },
  { id: "team-c", name: "Archivteam", isActive: false },
  { id: "team-d", name: "Leer", isActive: true },
  { id: "team-e", name: "Archiv ohne Material", isActive: false },
];
const article = (id: string, lots: NonNullable<TeamInventorySource["body"]["lots"]>, title = "Ball"): TeamInventorySource => {
  const counts: Record<string, number> = {};
  for (const lot of lots) counts[lot.holder] = (counts[lot.holder] ?? 0) + lot.quantity;
  return { id, body: { title, category: "Sport", location: "Lager", archived: false, stock: { total: 100, repair: 1, loans: counts }, lots } };
};
describe("inverse inventory team allocation projection", () => {
  it("groups current article and date lots without person identifiers or fabricated seasons", () => {
    const result = buildTeamInventory(teams, [
      article("ball", [{ holder: "team:team-a", quantity: 3, due: "2026-12-27" },
        { holder: "team:team-a", quantity: 2, due: "2026-12-27" }, { holder: "team:team-a", quantity: 4, due: "2027-01-03" },
        { holder: "person:private-person", quantity: 9, due: "2026-12-27" },
        { holder: "team:team-b", quantity: 5, due: "2027-01-04" }, { holder: "team:unknown-foreign", quantity: 7, due: "" }]),
      article("bib", [{ holder: "team:team-a", quantity: 2, due: "" }, { holder: "team:team-c", quantity: 1, due: today }], "Leibchen"),
    ], today);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error("result");
    expect(result.groups.map(t => t.id)).toEqual(["team-a", "team-c", "team-b", "team-d"]);
    expect(result.groups[0]).toMatchObject({ quantity: 11, late: 5, soon: 4, undated: 2 });
    expect(result.groups[0]!.items[0]).toMatchObject({ id: "ball", quantity:9, dates:[["2026-12-27",5],["2027-01-03",4]] });
    expect(result.groups[1]).toMatchObject({ quantity: 1, isActive: false, soon: 1 });
    expect(result.groups[2]).toMatchObject({ quantity: 5, late: 0, soon: 0 });
    expect(result.groups[3]).toMatchObject({ quantity: 0, items: [] });
    expect(result.unresolvedQuantity).toBe(7);
    expect(JSON.stringify(result)).not.toMatch(/private-person|unknown-foreign/);
  });
  it("preserves legacy undated loans and duplicate team names without merging identities", () => {
    const legacy = article("legacy", [{holder:"team:team-a",quantity:3,due:""}]);
    delete legacy.body.lots;
    const result = buildTeamInventory([teams[0]!, {...teams[1]!,name:teams[0]!.name}], [legacy], today);
    expect(result).toMatchObject({ok:true});
    if(!result.ok) throw Error("result");
    expect(result.groups.find(t=>t.id==="team-a")).toMatchObject({quantity:3,undated:3});
    expect(new Set(result.groups.map(t=>t.name)).size).toBe(2);
  });
  it("uses inclusive current and six following calendar days, not an assumed season", () => {
    const result = buildTeamInventory(teams, [article("a", [
      {holder:"team:team-a",quantity:1,due:today}, {holder:"team:team-a",quantity:2,due:"2027-01-03"},
      {holder:"team:team-a",quantity:3,due:"2027-01-04"},
    ])], today);
    expect(result.ok && result.groups.find(t=>t.id==="team-a")).toMatchObject({quantity:6,late:0,soon:3});
  });
  it.each(["mismatch","negative","archive","date","duplicate"])("refuses an incomplete or corrupt projection: %s", kind => {
    const a=article("a",[{holder:"team:team-a",quantity:2,due:today}]);
    if(kind==="mismatch") a.body.stock.loans["team:team-a"]=3;
    if(kind==="negative") a.body.stock.total=1;
    if(kind==="archive") a.body.archived=true;
    if(kind==="date") a.body.lots![0]!.due="2026-02-30";
    expect(buildTeamInventory(teams,kind==="duplicate"?[a,a]:[a],today)).toEqual({ok:false,reason:"integrity"});
  });
  it("rejects totals outside safe integer precision",()=>{
    const one=article("huge",[{holder:"team:team-a",quantity:Number.MAX_SAFE_INTEGER,due:today}]);one.body.stock.total=Number.MAX_SAFE_INTEGER;one.body.stock.repair=0;
    expect(buildTeamInventory(teams,[one,article("small",[{holder:"team:team-a",quantity:2,due:today}])],today)).toEqual({ok:false,reason:"integrity"});
  });
  it("refuses oversize results instead of displaying partial counts",()=>{
    expect(buildTeamInventory(teams,Array.from({length:TEAM_INVENTORY_ARTICLE_LIMIT+1},(_,i)=>article(String(i),[])),today)).toEqual({ok:false,reason:"limit"});
    expect(buildTeamInventory(Array.from({length:TEAM_INVENTORY_TEAM_LIMIT+1},(_,i)=>({id:String(i),name:"Synthetic",isActive:true})),[],today)).toEqual({ok:false,reason:"limit"});
    const many=article("many",Array.from({length:TEAM_INVENTORY_LOT_LIMIT+1},()=>({holder:"team:team-a",quantity:1,due:today})));
    many.body.stock.total=TEAM_INVENTORY_LOT_LIMIT+2;
    expect(buildTeamInventory(teams,[many],today)).toEqual({ok:false,reason:"limit"});
  });
});
