// @vitest-environment node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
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
        createRoot(document.getElementById("root")).render(
          <TeamsOverviewGrid teams={teams} selectedSeasonKey="fixture" selectedSeasonName="Saison 2026/27"
            seasons={[{key:"fixture",name:"Saison 2026/27",isActive:true}]}/>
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

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce", hasTouch: true });
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    await page.route("**/*", (route) => { failures.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
    await page.addStyleTag({
      content: css + "\n" + readFileSync("app/warm-layout.css", "utf8") +
        "\n:root{--foreground:#18304a;--text-2:#52606f;--sce-primary:#925024;--surface:#fff;--surface-2:#f5f7fa;--border:#d3d8df}body{padding:12px}",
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
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
