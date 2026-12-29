import { expect, it } from "vitest";
import { parseSearch, matchesSearchTerms } from "../query";
import { recordIntent } from "../records";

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
