// @vitest-environment node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const exe = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(exe));
browserTest("save, load into preview and end a membership tariff link in the actual responsive components", async () => {
  const bundle = await build({
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    alias: { "@": resolve(".") }, define: { "process.env.NODE_ENV": '"production"' },
    stdin: { resolveDir: resolve("app/(admin)/dashboard/finance/invoices"), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { MembershipTariffPreview } from "./MembershipTariffPreview";
      createRoot(document.getElementById("root")).render(<main style={{maxWidth:1120,margin:"auto"}}><MembershipTariffPreview tenantId="synthetic-a" defaultDay="2026-12-28" /></main>);
    ` },
    plugins: [{
      name: "offline-action-fixture",
      setup(builder) {
        builder.onResolve({ filter: /^\.\/membership-tariff-(link-)?actions$/ }, () => ({ path: "actions", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: `
          const day="2026-12-28", revision="a".repeat(64), version="2026-12-28T00:00:00.000Z";
          const tariffId="c6cc5a2d-e04a-411d-8eb0-536ab1f038b1";
          const categories=[{id:"kids",name:"Kinderfussball",version},{id:"other",name:"Lange synthetische Kategorie für eine weitere Sportart",version}];
          const tariffs=[{id:tariffId,name:"Kinderfussball Beitrag",kind:"Grundbeitrag",cycle:"Saison"}];
          let link;
          async function call(kind, tenant, input) {
            if (tenant!=="synthetic-a") throw Error("Unexpected tenant");
            (window.__calls??=[]).push({kind,input});
            await new Promise(r=>setTimeout(r,32));
          }
          export async function loadMembershipTariffOptions(tenant) {
            await call("options",tenant);
            return {ok:true,data:{revision,year:"2026/27",firstDay:"2026-07-01",lastDay:"2027-06-30",defaultDay:day,maxMappings:20,canReviewFamily:true,categories,tariffs}};
          }
          export async function loadMembershipTariffLinkSettings(tenant) {
            await call("settings",tenant);
            if(window.__deny) return {ok:false,reason:"denied",error:"Kein Zugriff auf die Zuordnungen."};
            return {ok:true,data:{tariffRevision:revision,tariffs,categories,unkeyedTariffs:0,links:link?[link]:[],nextId:null}};
          }
          export async function saveMembershipTariffLink(tenant,input) {
            await call("save",tenant,input);
            link={id:"link",categoryId:input.categoryId,categoryName:"Kinderfussball",categoryArchived:false,tariffId,tariffName:"Kinderfussball Beitrag",startsOn:input.startsOn,endsOn:input.endsOn,version};
            return {ok:true,data:link};
          }
          export async function closeMembershipTariffLink(tenant,input) {
            await call("end",tenant,input);
            link={...link,endsOn:input.endsOn,version:"2026-12-28T00:00:01.000Z"};
            return {ok:true,data:link};
          }
          export async function loadSavedMembershipTariffMappings(tenant,input) {
            await call("saved",tenant,input);
            return {ok:true,data:link&&link.startsOn<=input.day&&(!link.endsOn||link.endsOn>=input.day)?[{categoryId:link.categoryId,tariffName:link.tariffName}]:[]};
          }
          export async function previewMembershipTariffs(tenant,input) {
            await call("preview",tenant,input);
            return {ok:true,data:{people:3,conflicts:0,multiMembershipPeople:1,duplicateMatchPeople:1,...(input.includeFamily?{familyReview:{status:"complete",linkedPeople:3,multipleContacts:1,sharedContacts:1}}:{}),rows:[{name:tariffs[0].name,kind:"Grundbeitrag",cycle:"Saison",period:"2026/27",matches:3,conflicts:0}]}};
          }
        ` }));
      },
    }],
  });
  const base = ["theme", "preflight", "utilities"].map(file => readFileSync(resolve("node_modules/tailwindcss", file+".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const code = Object.keys(bundle.metafile!.inputs).filter(path => /^(app|components|lib)\//.test(path)).map(path => readFileSync(resolve(path), "utf8")).join(" ");
  const utilities = compiler.build(code.split(/[\s"'<>\x60]+/));
  const global = readFileSync("app/globals.css", "utf8").replace(/^@import.*;/gm, "").replace(/^@source.*;/gm, "");
  const browser = await chromium.launch({ executablePath: exe });
  try {
    const page = await browser.newPage({ locale: "de-CH", viewport: { width: 390, height: 840 }, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
    await page.addStyleTag({ content: utilities + "\n" + global + "\n" +
      ["app/icon-paint.css", "app/status-colors.css", "app/warm-layout.css"].map(path => readFileSync(path, "utf8")).join("\n") +
      "\nbody{background:#fff!important;background-image:none!important;padding:12px;color:var(--foreground)}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    type Call = { kind: string; input?: Record<string, unknown> };
    const calls = () => page.evaluate(() => (window as unknown as { __calls?: Call[] }).__calls ?? []);
    const summary = page.getByText("Mitgliedschaftstypen und Tarife prüfen", { exact: true });
    await summary.waitFor();
    expect(await calls()).toEqual([]);
    await summary.press("Enter");
    await page.getByRole("button", { name: "Vorschau berechnen" }).waitFor();
    expect((await calls()).map(call => call.kind)).toEqual(["options"]);
    await page.getByRole("button", { name: "Zuordnungen", exact: true }).press("Enter");
    const settings = page.getByRole("region", { name: "Gespeicherte Zuordnungen" });
    await settings.getByText("Noch keine gespeicherten Zuordnungen.").waitFor();
    await settings.getByLabel("Mitgliedschaftstyp").selectOption("kids");
    await settings.getByLabel("Vereinstarif").selectOption("c6cc5a2d-e04a-411d-8eb0-536ab1f038b1");
    await settings.getByRole("button", { name: "Zuordnung speichern" }).press("Enter");
    await settings.getByText("Zuordnung gespeichert.").waitFor();
    await settings.getByText("Wirksam", { exact: true }).waitFor();
    const save = (await calls()).find(call => call.kind === "save");
    expect(save?.input).toMatchObject({ categoryId: "kids", tariffId: "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1", startsOn: "2026-12-28", endsOn: null });
    const widths = [320,360,390,430,768,1180,1280,1440,1920,3440,5120];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), String(width)).toBe(true);
      expect((await settings.getByRole("button", { name: "Zuordnung speichern" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if ([360,390,430,1280,1440,1920].includes(width)) {
        mkdirSync("test-results/membership-tariff-links", { recursive: true });
        await page.screenshot({ path: "test-results/membership-tariff-links/" + width + ".png", fullPage: true });
      }
    }
    expect(await page.getByRole("button", { name: "Vorschau berechnen" }).count()).toBe(0);
    await page.getByRole("button", { name: "Vorschau", exact: true }).press("Enter");
    await page.getByRole("button", { name: "Gespeicherte übernehmen" }).press("Enter");
    await page.getByText("Gespeicherte Zuordnungen für den Stichtag übernommen.").waitFor();
    await page.getByRole("button", { name: "Vorschau berechnen" }).press("Enter");
    await page.getByText("3 Personen in der Auswahl", { exact: true }).waitFor();
    const inspect = page.locator('section[aria-label="Tarifvorschau"] summary').first();
    await inspect.press("Enter");
    const origin = page.getByRole("button",{name:/Zuordnung 1 ansehen/});
    await origin.press("Enter");
    expect(await page.getByLabel("Tarif",{exact:true}).evaluate(el=>el===document.activeElement)).toBe(true);
    const family = page.getByRole("switch", { name: "Familienbeziehungen prüfen" });
    const callsBeforeFamily = await calls();
    await family.press("Space");
    expect(await calls()).toEqual(callsBeforeFamily);
    expect(await page.getByRole("region", { name: "Tarifvorschau" }).count()).toBe(0);
    await page.getByRole("button", { name: "Vorschau berechnen" }).press("Enter");
    await page.getByText("Gemeinsame Bezugspersonen", { exact: true }).waitFor();
    expect((await calls()).at(-1)?.input).toMatchObject({ includeFamily: true });
    await inspect.press("Enter");
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), String(width)).toBe(true);
      if ([360,390,430,1280,1440,1920].includes(width)) {
        await page.screenshot({ path: "test-results/membership-tariff-links/family-" + width + ".png", fullPage: true });
      }
    }
    await family.press("Space");
    expect(await page.getByRole("region", { name: "Tarifvorschau" }).count()).toBe(0);
    await page.getByRole("button", { name: "Vorschau berechnen" }).press("Enter");
    await page.getByText("3 Personen in der Auswahl", { exact: true }).waitFor();
    expect((await calls()).at(-1)?.input).toMatchObject({ includeFamily: false });
    expect(await page.getByText("Gemeinsame Bezugspersonen", { exact: true }).count()).toBe(0);
    await page.getByLabel("Stichtag", { exact: true }).fill("2026-12-29");
    await page.getByText("Gespeicherte Zuordnungen für den Stichtag erneut übernehmen.").waitFor();
    expect(await page.getByLabel("Mitgliedschaftstyp", { exact: true }).inputValue()).toBe("");
    expect(await page.getByRole("region", { name: "Tarifvorschau" }).count()).toBe(0);
    await page.getByRole("button", { name: "Gespeicherte übernehmen" }).press("Enter");
    await page.getByText("Gespeicherte Zuordnungen für den Stichtag übernommen.").waitFor();
    await page.getByRole("button", { name: "Vorschau berechnen" }).press("Enter");
    await page.getByText("3 Personen in der Auswahl", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Zuordnungen", exact: true }).press("Enter");
    await settings.getByRole("button", { name: /Enddatum für/ }).press("Enter");
    await settings.getByLabel("Letzter gültiger Tag").fill("2027-01-01");
    await settings.getByRole("button", { name: "Enddatum speichern" }).press("Enter");
    await settings.getByText("Enddatum gespeichert. Die Historie bleibt erhalten.").waitFor();
    expect((await calls()).find(call => call.kind === "end")?.input).toMatchObject({ id: "link", endsOn: "2027-01-01" });
    await page.getByRole("button", { name: "Vorschau", exact: true }).press("Enter");
    await page.getByText("Gespeicherte Zuordnungen für den Stichtag erneut übernehmen.").waitFor();
    expect(await page.getByLabel("Mitgliedschaftstyp", { exact: true }).inputValue()).toBe("");
    expect(await page.getByRole("region", { name: "Tarifvorschau" }).count()).toBe(0);
    await page.getByLabel("Stichtag", { exact: true }).fill("2027-01-02");
    await page.getByRole("button", { name: "Gespeicherte übernehmen" }).press("Enter");
    await page.getByText("Keine wirksamen gespeicherten Zuordnungen für den Stichtag.").waitFor();
    await page.getByRole("button", { name: "Zuordnungen", exact: true }).press("Enter");
    await settings.getByText("Beendet", { exact: true }).waitFor();
    await page.evaluate(() => { (window as unknown as { __deny: boolean }).__deny = true; });
    await settings.getByRole("button", { name: "Aktualisieren" }).press("Enter");
    await page.getByRole("alert").getByText("Sie haben keinen Zugriff auf diese Vorschau.").waitFor();
    expect(await settings.count()).toBe(0);
    expect(await page.getByRole("button", { name: "Vorschau berechnen" }).count()).toBe(0);
    expect(await page.getByRole("region", { name: "Tarifvorschau" }).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
