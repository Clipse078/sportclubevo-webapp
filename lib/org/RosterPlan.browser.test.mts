// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("separates comparison, private draft persistence and effective additions", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build(["lib/org/RosterPlan.tsx", "lib/org/InlineRosterAssignment.tsx", "components/ui/SwitchToggle.tsx"]
    .map(path => readFileSync(path, "utf8")).join(" ").split(/[\s"'<>]+/));
  const browserBundle = await build({
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "fixture-images", setup(plugin) {
      plugin.onResolve({ filter: /^next\/image$/ }, args => ({ path: args.path, namespace: "fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export default function Image(){return null}" }));
    } }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { RosterPlan } from "./lib/org/RosterPlan";
      import { InlineRosterAssignment } from "./lib/org/InlineRosterAssignment";
      const people=Array.from({length:284},(_,i)=>({id:"p"+i,name:"Testperson "+i,imageUrl:null}));
      const rows=people.map((person,i)=>({...person,current:["old"],upcoming:i===0?["blue"]:i===1?["blue","green"]:[],
        blockedGroups:i===2?["E"]:[]}));
      const upcomingTeams=[{id:"blue",teamId:"stable",name:"Blau",ageGroup:"E"},{id:"green",name:"Grün",ageGroup:"C"}];
      const root=createRoot(document.getElementById("root"));
      window.calls=[];
      window.snapshot=()=>JSON.stringify(rows);
      window.planning=()=>root.render(<RosterPlan rows={rows} currentTeams={[{id:"old",teamId:"stable",name:"Rot"}]} upcomingTeams={upcomingTeams}
        currentName="2026/27" upcomingName="2027/28"/>);
      let draft={revision:0,proposals:[]};
      let mount=0;
      window.draftCalls=[];
      window.privatePlan=(stale=false)=>root.render(<RosterPlan key={++mount}
        rows={stale ? rows.map(row=>row.id==="p2"?{...row,upcoming:["blue"]}:row) : rows}
        currentTeams={[{id:"old",teamId:"stable",name:"Rot"}]} upcomingTeams={upcomingTeams}
        currentName="2026/27" upcomingName="2027/28" draft={draft}
        saveDraftAction={async(revision,proposals)=>{
          window.draftCalls.push({revision,proposals});
          draft={revision:revision+1,proposals};
          return {ok:true,revision:draft.revision};
        }}/>);
      window.focused=()=>root.render(<RosterPlan key="focused" rows={rows.map((row,i)=>({...row,current:[i===3?"other":"old"]}))}
        currentTeams={[{id:"old",teamId:"stable",name:"Rot"},{id:"other",teamId:"second",name:"Gelb"}]}
        upcomingTeams={upcomingTeams} currentName="2026/27" upcomingName="2027/28" initialTeamId="other" />);
      window.assignment=()=>root.render(<InlineRosterAssignment team="Blau"
        searchAction={async()=>people.slice(2,4)}
        previewAction={async(role,ids)=>({revision:"preview",rows:ids.map(id=>({...people.find(p=>p.id===id),otherTeams:["Rot"]}))})}
        saveAction={async(...args)=>{window.calls.push(args);return {ok:true,count:args[1].length}}}/>);
      window.planning();
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 880 }, locale: "de-CH" });
    const requests: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => requests.push(request.url()));
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body style="padding:16px"><main id="root"></main></body></html>');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: browserBundle.outputFiles[0]!.text });
    page.setDefaultTimeout(5000);
    await page.getByText("Mehrere Zielteams prüfen").waitFor().catch(error => {
      throw new Error("Kaderplanung konnte nicht gerendert werden: " + errors.join(", "), { cause: error });
    });
    const baseline = await page.evaluate("window.snapshot()");
    await page.getByRole("switch", { name: "Testperson 2 auswählen", exact: true }).check();
    await page.getByRole("switch", { name: "Testperson 3 auswählen", exact: true }).check();
    const batch = page.getByRole("combobox", { name: "Zielteam für Auswahl" });
    await batch.selectOption("blue");
    await page.getByText("1 Konflikt für Blau").click();
    await page.getByText("Testperson 2 · Jahrgang für dieses Team prüfen").waitFor();
    expect(await page.getByRole("button", { name: "Auswahl vorschlagen" }).isDisabled()).toBe(true);
    await batch.selectOption("green");
    await page.getByRole("button", { name: "Auswahl vorschlagen" }).click();
    await page.getByText("2 Vorschläge in der Vorschau.").waitFor();
    await page.getByText("Voraussichtliche Kadergrössen · 2027/28").click();
    await page.getByText("3 geplant").waitFor();
    await page.getByText("2026/27 · 284 im Kader · Rot", { exact: true }).waitFor();
    await page.getByText("2027/28 · 2 im Kader", { exact: true }).waitFor();
    const onlyOpen = page.getByRole("switch", { name: /Noch offen/ });
    await onlyOpen.focus();
    await page.keyboard.press("Space");
    expect(await onlyOpen.isChecked()).toBe(true);
    expect(await page.getByRole("combobox", { name: "Zielteam für Testperson 2", exact: true }).count()).toBe(0);
    const timings: number[] = [];
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 880 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      for (let sample = 0; sample < 5; sample++) {
        timings.push(await page.evaluate(sample => new Promise<number>(resolve => {
          const field = document.querySelector('input[type="search"]')!;
          const start = performance.now();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, sample % 2 ? "23" : "");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
        }), sample));
      }
    }
    console.info("Roster plan synthetic search p75, ms", timings.sort((a, b) => a - b)[14]?.toFixed(1));
    expect(await page.evaluate("window.snapshot()")).toBe(baseline);
    expect(await page.evaluate("window.calls")).toEqual([]);
    expect(requests).toEqual([]);

    await page.setViewportSize({ width: 390, height: 880 });
    await page.evaluate("window.privatePlan()");
    await page.getByText("Privater Entwurf", { exact: true }).waitFor();
    const save = page.getByRole("button", { name: "Entwurf speichern", exact: true });
    const target = page.getByRole("combobox", { name: "Zielteam für Testperson 2", exact: true });
    expect(await save.isDisabled()).toBe(true);
    await target.selectOption("green");
    expect(await page.evaluate("window.draftCalls")).toEqual([]);
    await save.click();
    await page.getByText("Entwurf gespeichert", { exact: true }).waitFor();
    expect(await page.evaluate("window.draftCalls")).toEqual([{
      revision: 0, proposals: [{ personId: "p2", teamSeasonId: "green" }],
    }]);
    await page.evaluate("window.privatePlan()");
    await target.waitFor();
    expect(await target.inputValue()).toBe("green");
    await page.getByRole("button", { name: /Vorschläge leeren/ }).click();
    await page.getByRole("button", { name: "Änderungen zurücksetzen" }).click();
    expect(await target.inputValue()).toBe("green");
    expect(await page.evaluate("window.snapshot()")).toBe(baseline);
    expect(await page.evaluate("window.calls")).toEqual([]);
    await page.evaluate("window.privatePlan(true)");
    await page.getByRole("switch", { name: "Prüfen · 2", exact: true }).check();
    await page.getByText("Mehrere Zielteams prüfen", { exact: true }).waitFor();
    await page.getByText("Grün · Bereits einem anderen Zielteam zugeordnet", { exact: true }).waitFor();
    expect(await save.isDisabled()).toBe(true);
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 880 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
    await page.getByRole("button", { name: "Vorschlag entfernen" }).click();
    expect(await save.isDisabled()).toBe(false);
    await save.click();
    await page.getByText("Entwurf gespeichert", { exact: true }).waitFor();
    expect(await page.evaluate("window.draftCalls[1]")).toEqual({ revision: 1, proposals: [] });

    await page.evaluate("window.focused()");
    const teamFilter = page.getByRole("combobox", { name: "Ausgangsteam filtern" });
    await teamFilter.locator('option[value="other"]').waitFor({ state: "attached" });
    expect(await teamFilter.inputValue()).toBe("other");
    await page.getByText("Testperson 3", { exact: true }).waitFor();
    expect(await page.getByText("Testperson 2", { exact: true }).count()).toBe(0);
    await page.getByRole("switch", { name: "Testperson 3 auswählen" }).check();
    await teamFilter.selectOption("old");
    await page.getByText("Testperson 2", { exact: true }).waitFor();
    expect(await page.getByRole("button", { name: "Auswahl vorschlagen" }).count()).toBe(0);
    expect(await page.getByText("Testperson 3", { exact: true }).count()).toBe(0);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 880 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }

    await page.evaluate("window.assignment()");
    await page.getByLabel("Rolle").selectOption("trainer");
    await page.getByLabel("Bestehende Personen").fill("Test");
    await page.getByRole("button", { name: "Suchen", exact: true }).click();
    await page.getByRole("switch", { name: "Testperson 2", exact: true }).check();
    await page.getByRole("switch", { name: "Testperson 3", exact: true }).check();
    await page.getByRole("button", { name: "Vorschau · 2" }).click();
    await page.getByText("Trainer/in · Blau").waitFor();
    expect(await page.getByText("Bereits bei Rot · Zuweisung bleibt bestehen").count()).toBe(2);
    const commit = page.getByRole("button", { name: "Personen zuweisen" });
    expect(await commit.isDisabled()).toBe(true);
    await page.getByRole("switch", { name: "Zuweisung für diese Saison bestätigen" }).check();
    await commit.click();
    await page.getByText("2 Personen zugewiesen.").waitFor();
    expect(await page.evaluate("window.calls")).toEqual([["trainer", ["p2", "p3"], "preview", true]]);
    expect(await page.evaluate("window.snapshot()")).toBe(baseline);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 45000);
