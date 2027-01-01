import { expect, it } from "vitest";
import { parseSearch, matchesSearchTerms } from "../query";
import { isRecordResult, recordIntent } from "../records";
import { matchDestinations } from "../navigation";

it.each(["SCE-000047","sce47","SCE 47"])("direct reference %s", input => {
  expect(parseSearch(input).reference).toBe("SCE-000047");
});
it.each(["47","SCE-OO47","SCE-000047a","SCE-47 extra"])("never guesses %s", input => {
  expect(parseSearch(input).reference).toBeUndefined();
});
it("recognises German work filters",()=>{
  expect(parseSearch("Meine offenen Aufgaben")).toMatchObject({owner:"me",status:"offen",scope:"tasks",text:""});
  expect(parseSearch("Typ:Ziel Team:F2 morgen Test")).toMatchObject({scope:"goals",team:"F2",when:"morgen",text:"Test"});
});
it("keeps unrecognised tokens and separates commands",()=>{
  expect(parseSearch("status:unbekannt Beiz").text).toBe("status:unbekannt Beiz");
  expect(parseSearch("> Aufgabe erstellen")).toEqual({action:true,text:"Aufgabe erstellen"});
  expect(parseSearch("constructor").scope).toBeUndefined();
});
it.each(["Müller","MUELLER","muller"])("matches %s",name=>{
  expect(matchesSearchTerms("André Müller",name)).toBe(true);
});
it("separates numeric teams",()=>{
  expect(matchesSearchTerms("F2 Junioren","F2")).toBe(true);
  for(const team of ["F12","F20","FF2"]) expect(matchesSearchTerms(team,"F2")).toBe(false);
});

it.each(["Organisation", "Organisationseinheit", "Organisationseinheiten", "Typ:Organisation"])("supports explicit unit scope %s", scope => {
  expect(recordIntent(scope + " Finanzen")).toMatchObject({scope:"orgUnits",text:"Finanzen",eligible:true});
});
it("rejects unsupported unit filters rather than falling back", () => {
  for (const query of ["Meine Organisation Finanzen", "Organisation status:aktiv", "Organisation Team:F2", "Organisation morgen"])
    expect(recordIntent(query).eligible).toBe(false);
});

it.each(["Dokument", "Dokumente", "Typ:Dokument"])("supports explicit document scope %s", scope => {
  expect(recordIntent(scope + " Budget")).toMatchObject({scope:"documents",text:"Budget",eligible:true});
});
it("rejects unsupported document filters and unsafe document result links", () => {
  for (const query of ["Meine Dokumente Budget", "Dokument status:aktiv", "Dokument Team:F2", "Dokument morgen"])
    expect(recordIntent(query).eligible).toBe(false);
  const result = { kind: "documents", title: "Budget", href: "/dashboard/workspace?document=doc", reference: null, status: null };
  expect(isRecordResult(result)).toBe(true);
  for (const href of ["/dashboard/workspace?document=doc&token=secret", "/dashboard/workspace?document=doc&version=v", "/dashboard/workspace?folder=doc", "/dashboard/workspace?document=../doc", "//example.invalid"])
    expect(isRecordResult({ ...result, href })).toBe(false);
});

it.each(["Ordner", "Typ:Ordner"])("recognises explicit folder scope %s", scope => {
  expect(recordIntent(scope + " Budget")).toMatchObject({scope:"folders",text:"Budget",eligible:true});
});
it("rejects unsupported folder filters and any noncanonical folder links", () => {
  for (const query of ["Meine Ordner Budget", "Ordner status:aktiv", "Ordner Team:F2", "Ordner morgen"])
    expect(recordIntent(query).eligible).toBe(false);
  const result = {kind:"folders",title:"Budget",href:"/dashboard/workspace?folder=folder1",reference:null,status:null};
  expect(isRecordResult(result)).toBe(true);
  for (const href of ["/dashboard/workspace?folder=folder1&token=secret","/dashboard/workspace?document=folder1","/dashboard/workspace?folder=../folder1","//example.invalid"])
    expect(isRecordResult({...result,href})).toBe(false);
});

it.each(["Sitzung", "Sitzungen", "Typ:Sitzung"])("recognises explicit meeting scope %s", scope => {
  expect(recordIntent(scope + " Jahresplanung")).toMatchObject({scope:"meetings",text:"Jahresplanung",eligible:true});
});
it("rejects unsupported meeting filters and noncanonical meeting routes", () => {
  for (const query of ["Sitzung", "Sitzung A", "Meine Sitzungen Planung", "Sitzung Planung status:aktiv", "Sitzung Planung morgen", "Sitzung Team:F2"])
    expect(recordIntent(query).eligible).toBe(false);
  const result = {kind:"meetings",title:"Jahresplanung",href:"/vereinsleitung/meetings/jahresplanung",reference:null,status:"Geplant"};
  expect(isRecordResult(result)).toBe(true);
  for (const href of ["/vereinsleitung/meetings/../private","/vereinsleitung/meetings/jahresplanung?token=private","/vereinsleitung/meetings/jahresplanung/protokoll","//example.invalid","/dashboard/workspace?folder=meeting"])
    expect(isRecordResult({...result,href})).toBe(false);
});


it("empty shortcuts preserve the first eight unique authorised routes without reading the remaining labels", () => {
  let reads=0;
  const rows=Array.from({length:100},(_,i)=>({
    get title(){ reads++; return "Route "+i; },
    get path(){ reads++; return "Verein"; },
    href:"/dashboard/"+(i===1?0:i),
  }));
  expect(matchDestinations(rows,"  ").map(row=>[row.href,row.score])).toEqual([0,2,3,4,5,6,7,8].map(i=>["/dashboard/"+i,0]));
  expect(reads).toBe(16);
  // The nonempty ranking still resolves the exact later result, not a cached shortcut.
  expect(matchDestinations(rows,"Route 99")[0]).toMatchObject({href:"/dashboard/99",score:4});
});
