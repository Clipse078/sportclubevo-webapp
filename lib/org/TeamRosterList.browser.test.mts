// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("requires an explicit preview and confirmation, and keeps conflicts read-only", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build(["lib/org/TeamRosterList.tsx", "components/ui/SwitchToggle.tsx"]
    .map(path => readFileSync(path, "utf8")).join(" ").split(/[\s"'<>]+/));
  const bundle = await build({
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "fixture-images", setup(plugin) {
      plugin.onResolve({ filter: /^next\/image$/ }, args => ({ path: args.path, namespace: "fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export default function Image(){return null}" }));
    } }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { TeamRosterList } from "./lib/org/TeamRosterList";
      const people = Array.from({length: 80}, (_,i)=>({id:"p"+i,name:"Testperson "+i,imageUrl:null,
        roles:i===0?["Spieler/in","Trainer/in"]:i===1?["Staff · Betreuung"]:i===2?["Staff · Materialwart"]:["Spieler/in"]}));
      const targets = [{id:"blue",displayName:"Blau"},{id:"green",displayName:"Grün"}];
      const root=createRoot(document.getElementById("root"));
      window.saved=[];
      window.render=authorized=>root.render(<TeamRosterList people={people} players={["p0"]} trainers={["p0"]} targets={targets}
        editableStaff={authorized?[{personId:"p1",role:"CARE"}]:[]}
        actions={authorized?{
          previewAction:async change=>({revision:"fixture",sourceName:"Rot",targetName:change.kind==="transfer"?(change.targetId==="blue"?"Blau":"Grün"):undefined,
            conflict:change.targetId==="blue"?"Bereits im Zielkader":undefined,
            otherTeams:change.kind==="transfer"?["Gelb"]:[]}),
          saveAction:async (...args)=>{window.saved.push(args);return {ok:true}},
        }:undefined}/>);
      window.render(false);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 850 }, locale: "de-CH" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body style="padding:16px"><main id="root"></main></body></html>');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    await page.getByText("Kader · 80").waitFor();
    expect(await page.getByRole("button", { name: /Zuweisung bearbeiten/ }).count()).toBe(0);
    await page.evaluate("window.render(true)");
    const open = page.getByRole("button", { name: "Zuweisung bearbeiten · Testperson 0" });
    await open.click();
    expect(await page.getByRole("button", { name: "Zuweisung bearbeiten · Testperson 2", exact: true }).count()).toBe(0);
    const kind = page.getByLabel("Aktion");
    await kind.selectOption("transfer");
    await page.getByLabel("Zielteam").selectOption("blue");
    await page.getByRole("button", { name: "Vorschau", exact: true }).click();
    await page.getByRole("alert").getByText("Bereits im Zielkader").waitFor();
    expect(await page.getByRole("switch", { name: "Teamwechsel bestätigen" }).count()).toBe(0);
    await page.getByLabel("Zielteam").selectOption("green");
    await page.getByRole("button", { name: "Vorschau", exact: true }).click();
    await page.getByText("Rot → Grün", { exact: true }).waitFor();
    await page.getByText("Weitere Teams in dieser Saison · Gelb", { exact: true }).waitFor();
    const saveTransfer = page.getByRole("button", { name: "Team wechseln", exact: true });
    expect(await saveTransfer.isDisabled()).toBe(true);
    const confirm = page.getByRole("switch", { name: "Teamwechsel bestätigen" });
    await confirm.focus();
    await page.keyboard.press("Space");
    await saveTransfer.click();
    await page.getByText("Teamwechsel gespeichert.").waitFor();
    await open.click();
    await kind.selectOption("trainer");
    await page.getByRole("button", { name: "Vorschau", exact: true }).click();
    await page.getByRole("switch", { name: "Ende der Zuweisung bestätigen" }).check();
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
    await page.getByRole("button", { name: "Trainerzuweisung beenden", exact: true }).click();
    await page.getByText("Zuweisung beendet.").waitFor();
    await page.getByRole("button", { name: "Zuweisung bearbeiten · Testperson 1", exact: true }).click();
    await page.getByRole("button", { name: "Vorschau", exact: true }).click();
    await page.getByText("Staff-Zuweisung beenden · Betreuung · Rot", { exact: true }).waitFor();
    await page.getByRole("switch", { name: "Ende der Zuweisung bestätigen" }).check();
    await page.getByRole("button", { name: "Staff-Zuweisung beenden", exact: true }).click();
    await page.getByText("Zuweisung beendet.").waitFor();
    expect(await page.evaluate("window.saved")).toEqual([
      [{ kind: "transfer", role: "player", personId: "p0", targetId: "green" }, "fixture", true],
      [{ kind: "end", role: "trainer", personId: "p0" }, "fixture", true],
      [{ kind: "end", role: "staff", personId: "p1", staffRole: "CARE" }, "fixture", true],
    ]);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 45000);
