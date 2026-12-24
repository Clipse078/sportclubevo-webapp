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
const folder = resolve("components/admin/persons");

browserTest("membership directory keeps dates and precise filters readable at target widths", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder, contents: `
        import { createRoot } from "react-dom/client";
        import MembershipDirectory from "./MembershipDirectory";
        import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
        const entries = Array.from({ length: 30 }, (_, i) => ({
          id: "membership-" + i, status: "ENDED", membershipType: "PASSIVE_MEMBER",
          memberNumber: i === 0 ? "12345678901234567" : String(i),
          startsAt: new Date("2025-07-01T00:00:00.000Z"), endsAt: new Date("2026-07-01T00:00:00.000Z"),
          person: { id:"person-"+i, firstName:"Max", lastName:"Beispiel", imageUrl:null,
            displayName: i === 0 ? "LangerMitgliedername".repeat(6) : "Mitglied " + i },
        }));
        const club = buildClubIdentity({ id:"fixture", displayName:"Testverein " + "LangerVereinsname".repeat(2), logoUrl:null });
        createRoot(document.getElementById("root")).render(
          <MembershipDirectory entries={entries} club={club} status="ENDED" type="PASSIVE_MEMBER"
            page={2} pages={4} count={102} query="Beispiel" />
        );
      `,
    },
    plugins: [{ name: "fixture-next", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|image)$/ }, (args) => ({ path: args.path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
        loader: "jsx", resolveDir: folder,
        contents: args.path === "next/link"
          ? 'import React from "react"; export default function Link({ children, prefetch, ...props }) { return <a {...props}>{children}</a> }'
          : 'export default () => null;',
      }));
    } }],
  });
  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const sources = Object.keys(bundle.metafile.inputs).filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8")).join(" ");
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce" });
    const unexpected: string[] = [];
    page.on("pageerror", (error) => unexpected.push(error.message));
    await page.route("**/*", (route) => { unexpected.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body class="sce-warm-layout" data-sce-theme="white"><div id="root"></div></body></html>');
    const globals = readFileSync("app/globals.css", "utf8").replace(/^@import[^;]+;/gm, "");
    await page.addStyleTag({ content: css + "\n" + globals + "\n" + readFileSync("app/warm-layout.css", "utf8") + "\nbody{padding:12px}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const first = page.locator('a[href="/dashboard/persons/person-0"]');
    await first.waitFor();
    expect(await first.locator("time").count()).toBe(2);
    expect(await first.getByText("Beendet", { exact: true }).count()).toBe(1);
    expect(await page.getByLabel("Mitgliedschaftsart").inputValue()).toBe("PASSIVE_MEMBER");
    expect(await page.getByRole("link", { name: "Weiter" }).getAttribute("href")).toBe(
      "/dashboard/mitglieder?q=Beispiel&status=ENDED&type=PASSIVE_MEMBER&page=3",
    );

    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (width === 320 || width === 1180) {
        mkdirSync("test-results/sce-list-selection", { recursive: true });
        await page.screenshot({ path: `test-results/sce-list-selection/membership-${width}.png` });
      }
    }
    await page.getByRole("searchbox").focus();
    await page.keyboard.press("Tab");
    expect(await page.getByLabel("Mitgliedsstatus").evaluate((select) => document.activeElement === select)).toBe(true);
    expect(unexpected).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
