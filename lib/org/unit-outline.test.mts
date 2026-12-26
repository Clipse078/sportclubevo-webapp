import {test,expect} from "vitest";
import {unitOutline,visibleOutline,unitLabels} from "./unit-outline";
const line=(id:string,parentId:string|null=null)=>({id,name:id,parentId});
const groups=unitOutline([line("Club"),line("Sport","Club"),line("Jugend","Sport"),line("Team","Jugend"),line("Geschäftsstelle","Club"),line("Extern","missing")]);
const visible=(term:string)=>visibleOutline(groups,term,new Set(["Sport"])).flatMap(g=>g.rows.map(r=>r.unit.id));
test("branches collapse independently and search restores only a match and its path",()=>{
  expect(visible("")).toEqual(["Club","Sport","Geschäftsstelle","Extern"]);
  expect(visible(" TEAM ")).toEqual(["Club","Sport","Jugend","Team"]);
  expect(visible("")).not.toContain("Jugend");
  expect(visible("fehlend")).toHaveLength(0);
});
test("deep and cyclic legacy paths render once with no recursive descent",()=>{
  const chain=Array.from({length:12000},(_,i)=>line(String(i),i?String(i-1):null));
  const outline=unitOutline([...chain,line("A","B"),line("B","A"),line("Z","Z")]);
  expect(outline.map(g=>g.rows.length)).toEqual([12000,2,1]);
  expect(outline[1].rows[1].children).toBe(0);
  expect(visibleOutline(outline,"11999",new Set())[0].rows.length).toBe(12000);
});

test("matching season teams reveal only their unit and ancestor path",()=>{
  const collapsed=new Set(["Club","Sport"]);
  const result=visibleOutline(groups,"U17",collapsed,new Set(["Jugend"]));
  expect(result.flatMap(g=>g.rows.map(r=>r.unit.id))).toEqual(["Club","Sport","Jugend"]);
  expect(visibleOutline(groups,"U17",collapsed)).toEqual([]);
  expect(visibleOutline(groups,"",collapsed)[0].rows.map(r=>r.unit.id)).toEqual(["Club"]);
});

test("picker paths resolve duplicates using only active ancestors and never change source labels",()=>{
  const units=[line("Sport"),line("Jugend"),{...line("u","Sport"),name:"Leitung"},
    {...line("v","Jugend"),name:" LEITUNG "},{...line("missing","private"),name:"Leitung"}];
  const result=unitLabels(units);
  expect(result.get("u")).toBe("Leitung · Sport");
  expect(result.get("v")).toBe("LEITUNG · Jugend");
  expect(result.get("missing")).toBe("Leitung");
  expect(units[2].name).toBe("Leitung");
  const loop=[{...line("a","b"),name:"Team"},{...line("b","a"),name:"Team"}];
  expect(new Set(unitLabels(loop).values()).size).toBe(2);
  expect(unitLabels(loop)).toEqual(unitLabels([...loop].reverse()));
});
