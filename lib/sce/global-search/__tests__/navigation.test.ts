import { expect, it } from "vitest";
import { destinations, matchDestinations } from "../navigation";

const rows = [
  { title: "Übersicht", path: "Verein", href: "/club" },
  { title: "Teams", path: "Verein", href: "/teams" },
  { title: "Teams", path: "Planung", href: "/teams" },
  { title: "Team", path: "Verein", href: "/team" },
];

it("ranks exact destinations before prefixes and deduplicates links", () => {
  expect(matchDestinations(rows, "team").map(row => row.href)).toEqual(["/team", "/teams"]);
});
it("matches spelling variants and parent terms", () => {
  expect(matchDestinations(rows, "verein ueber").map(row => row.href)).toEqual(["/club"]);
  expect(matchDestinations(rows, "planung team")[0].path).toBe("Planung");
});
it("limits initial results and leaves misses empty", () => {
  expect(matchDestinations(Array.from({ length: 15 }, (_, i) => ({ ...rows[0], href: "/" + i })), "")).toHaveLength(8);
  expect(matchDestinations(rows, "intern")).toEqual([]);
});
it("accepts only supplied destinations with local links", () => {
  const domains = [{ destinations: [{ label: "Club", href: "/club", children:
    ["/teams", "//example.invalid", "https://example.invalid", "/\\example.invalid"].map(href => ({ href, label: "Child" })) }] }];
  expect(destinations(domains as unknown as Parameters<typeof destinations>[0], () => "Verein")
    .map(row => row.href)).toEqual(["/club", "/teams"]);
  expect(destinations([], () => "Verein")).toEqual([]);
});

it("offers an exact task create action only when both module and create right are present",async()=>{
  const { permittedSearchActions }=await import("../navigation");
  const { PERMISSIONS }=await import("@/lib/permissions/permissions");
  const model=[{id:"club",destinations:[{key:"aufgaben",href:"/dashboard/aufgaben",label:"Aufgaben"}]}] as unknown as Parameters<typeof permittedSearchActions>[0];
  expect(permittedSearchActions(model,[PERMISSIONS.TASKS_VIEW])).toEqual([]);
  expect(permittedSearchActions([],[PERMISSIONS.TASKS_CREATE])).toEqual([]);
  expect(permittedSearchActions(model,[PERMISSIONS.TASKS_CREATE])).toEqual([{title:"Aufgabe erstellen",path:"Aufgaben · Formular öffnen",href:"/dashboard/aufgaben/neu"}]);
});
