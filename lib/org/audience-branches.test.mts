import {expect,test} from "vitest";
import {descendantChoices} from "./audience-branches";

const units=[
  {id:"sport",name:"Sport"},
  {id:"junior",name:"Nachwuchs",parentId:"sport"},
  {id:"young",name:"Gruppe",parentId:"junior"},
  {id:"adult",name:"Gruppe",parentId:"sport"},
  {id:"closed-child",name:"Gruppe",parentId:"inactive"},
  {id:"board",name:"Vorstand"}
];
test("branch selection adds active descendants once, never peers, ancestors or unrelated orphans",()=>{
  expect(descendantChoices(units,[])).toEqual([]);
  expect(descendantChoices(units,["sport"])).toEqual(["junior","adult","young"]);
  expect(descendantChoices(units,["junior","sport","junior"])).toEqual(["young","adult"]);
  expect(descendantChoices(units,["junior"])).toEqual(["young"]);
  expect(descendantChoices(units,["young"])).toEqual([]);
  expect(descendantChoices(units,["inactive"])).toBeNull();
});
test("ambiguous branches fail closed without truncation or recursion",()=>{
  const loop=[{...units[0],parentId:"junior"},...units.slice(1)];
  expect(descendantChoices(loop,["sport"])).toBeNull();
  expect(descendantChoices(loop,["board"])).toEqual([]);
  expect(descendantChoices([...units,units[0]],["sport"])).toBeNull();
  const chain=Array.from({length:10000},(_,i)=>({id:String(i),parentId:i?String(i-1):null,name:"Einheit"}));
  expect(descendantChoices(chain,["0"])?.length).toBe(9999);
});
