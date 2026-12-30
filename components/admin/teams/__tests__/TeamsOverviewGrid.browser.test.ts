// @vitest-environment node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);
const folder = resolve("components/admin/teams");

browserTest("teams directory scopes removable filters and reflows with dense data", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: folder, loader: "tsx", contents: `
        import { createRoot } from "react-dom/client";
        import TeamsOverviewGrid from "./TeamsOverviewGrid";
        import { IconPaint } from "@/components/design-system/icons/IconPaint";
        const teams = Array.from({ length: 48 }, (_, index) => ({
          id: String(index), name: (index === 0 ? "Étoile Zürich " + "LangerTeamname".repeat(9) : "Juniors " + index),
          compactName: index === 0 ? "E17" : null, slug: "team-" + index,
          category: index % 2 ? "SENIOREN" : "JUNIOREN", genderGroup: null, ageGroup: null,
          sortOrder: index, isActive: index < 46, websiteVisible: index % 2 === 0,
          infoboardVisible: index % 3 === 0, squadCount: index === 0 ? 0 : index,
          activeSeason: { seasonKey:"fixture", seasonName:"Saison 2026/27", displayName:"Fixture", shortName:null, status:"ACTIVE" },
          competition: index === 0 ? { name:"Junioren Challenge " + "Wettbewerb".repeat(10), shortName:null } : null,
          providerMapping: null,
        }));
        const root=createRoot(document.getElementById("root"));
        const analytics={ok:true,teams:teams.filter(team=>team.isActive).map((team,index)=>({teamId:team.id,unitId:index%2===0?"juniors":null,roster:index,staff:2,trainerAccess:1,website:team.websiteVisible,infoboard:team.infoboardVisible})),
          groups:[{id:"juniors",name:"Nachwuchs",teams:23,roster:506,staff:46}],unassigned:{teams:23,roster:529,staff:46},
          totals:{teams:46,roster:1035,staff:92,trainerAccess:46,website:23,infoboard:16}};
        window.showAnalytics=()=>root.render(<><IconPaint/><TeamsOverviewGrid key="analytics" teams={teams} analytics={analytics} selectedSeasonName="Saison 2026/27"/></>);
        root.render(
          <><IconPaint/><TeamsOverviewGrid teams={teams} selectedSeasonKey="fixture" selectedSeasonName="Saison 2026/27"
            seasons={[{key:"fixture",name:"Saison 2026/27",isActive:true}]}/></>
        );
      `,
    },
    plugins: [{ name: "fixture-next", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({ path: args.path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
        loader: "jsx", resolveDir: folder,
        contents: args.path === "next/link"
          ? 'import React from "react"; export default function Link({ children, prefetch, ...props }) { return <a {...props}>{children}</a> }'
          : args.path === "next/navigation"
            ? 'export const useRouter=()=>({push(){},replace(){},prefetch(){}});'
            : 'export default () => null;',
      }));
    } }],
  });
  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const source = Object.keys(bundle.metafile.inputs)
    .filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8")).join(" ");
  const css = compiler.build(source.split(/[\s"'<>\x60]+/));

  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce", hasTouch: true });
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    await page.route("**/*", (route) => { failures.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
    const globals = readFileSync("app/globals.css", "utf8").replace(/^@import.*;/gm, "").replace(/^@source.*;/gm, "");
    await page.addStyleTag({
      content: css + "\n" + globals + "\n" + ["app/warm-layout.css", "app/status-colors.css", "app/icon-paint.css", "app/utility-icons.css"].map(path => readFileSync(path, "utf8")).join("\n") +
        "\nbody{background:#fff!important;background-image:none!important;padding:12px;color:var(--foreground)}",
    });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const rows = page.getByTestId(/^team-directory-row-/);
    await rows.first().waitFor();
    expect(await rows.count()).toBe(48);

    const search = page.getByRole("searchbox", { name: "Teams suchen" });
    const category = page.getByLabel("Kategorie", { exact: true });
    const channel = page.getByLabel("Sichtbarkeit", { exact: true });
    await category.selectOption("JUNIOREN");
    await channel.selectOption("web");
    await search.fill("zurich");
    expect(await rows.count()).toBe(1);
    const resetCategory = page.getByRole("button", { name: "Filter Junioren entfernen" });
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect((await resetCategory.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await rows.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (width >= 1180) {
        const layout = await rows.first().evaluate((row) => {
          const sections = Array.from(row.querySelectorAll<HTMLElement>(":scope > [data-testid]"));
          return {
            height: row.getBoundingClientRect().height,
            centers: sections.map(section => section.getBoundingClientRect().top + section.getBoundingClientRect().height / 2),
          };
        });
        expect(layout.height).toBeLessThanOrEqual(66);
        expect(Math.max(...layout.centers) - Math.min(...layout.centers)).toBeLessThanOrEqual(2);
      }
      if (width === 320 || width === 1180) {
        mkdirSync("test-results/sce-list-selection", { recursive: true });
        await page.screenshot({ path: `test-results/sce-list-selection/teams-filtered-${width}.png` });
      }
    }
    await resetCategory.press("Enter");
    expect(await search.evaluate((element) => document.activeElement === element)).toBe(true);
    expect(await search.inputValue()).toBe("zurich");
    expect(await channel.inputValue()).toBe("web");
    await channel.selectOption("internal");
    await page.getByText("Keine passenden Teams gefunden.").waitFor();
    await page.getByRole("button", { name: "Filter zurücksetzen" }).click();
    expect(await rows.count()).toBe(48);
    await page.setViewportSize({ width: 1440, height: 900 });
    mkdirSync("test-results/sce-list-selection", { recursive: true });
    await page.screenshot({ path: "test-results/sce-list-selection/teams-directory-1440.png" });
    await page.evaluate(()=> (window as unknown as {showAnalytics:()=>void}).showAnalytics());
    const analysis=page.getByRole("complementary",{name:"Saisonanalyse"});
    await analysis.waitFor();
    const group=analysis.getByRole("button",{name:/Nachwuchs/});
    for(const width of [320,390,768,1440,3440]){
      await page.setViewportSize({width,height:900});
      if(width===320){const toggle=analysis.getByRole("button",{name:"Saisonanalyse",exact:true});await toggle.click();expect(await toggle.getAttribute("aria-expanded")).toBe("true");}
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await group.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await group.press("Enter");
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid^="team-directory-row-"]').length===23);
    expect(await group.getAttribute("aria-pressed")).toBe("true");
    await analysis.getByRole("button",{name:"Alle",exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-testid^="team-directory-row-"]').length===48);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
