import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("keeps Sunrise visible on white and uses contextual ink for essential controls", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync("node_modules/tailwindcss/" + part + ".css", "utf8")).join("\n"));
  const navStyles = compiler.build(readFileSync("app/(admin)/dashboard/communication/WorkspaceNav.tsx", "utf8").split(/[\s"'<>]+/));
  const fixture = await build({
    bundle: true,
    write: false,
    jsx: "automatic",
    platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "next-shell", setup(plugin) {
      plugin.onResolve({ filter: /^next\/(link|navigation)$/ }, ({ path }) => ({ path, namespace: "next-fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "next-fixture" }, ({ path }) => ({
        loader: "jsx",
        resolveDir: process.cwd(),
        contents: path === "next/link"
          ? 'export default ({prefetch,...props}) => <a {...props}/>;'
          : 'export const usePathname=()=>window.fixturePath;',
      }));
    } }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { createRoot } from "react-dom/client";
      import { AlertCircle, X } from "lucide-react";
      import { IconPaint } from "./components/design-system/icons/IconPaint";
      import { WorkspaceNav } from "./app/(admin)/dashboard/communication/WorkspaceNav";
      const links = [
        ["inbox", "Posteingang"], ["mitteilungen", "Versand"], ["kampagnen", "Kampagnen"], ["zielgruppen", "Zielgruppen"],
      ].map(([key,label]) => ({key,label,href:"/dashboard/communication/"+key}));
      const root=createRoot(document.getElementById("root"));
      window.show=(path,canCompose,canDirect)=>{
        window.fixturePath=path;
        root.render(<>
          <IconPaint/>
          <WorkspaceNav links={links} canCompose={canCompose} canDirect={canDirect}/>
          <span data-sce-status-tone="progress"><AlertCircle aria-hidden="true"/>In Bearbeitung</span>
          <span data-sce-status-tone="waiting"><AlertCircle aria-hidden="true"/>Nachbestellen</span>
          <p role="status" style={{color:"rgb(161, 32, 32)"}}><AlertCircle aria-hidden="true"/>Fehler</p>
          <button data-icon-tone="inherit" aria-label="Auswahl entfernen"><X aria-hidden="true"/></button>
        </>);
      };
      window.show("/dashboard/communication/inbox",true,true);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    await page.route("**/*", (route) => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: navStyles });
    await page.addStyleTag({ content: readFileSync("app/icon-paint.css", "utf8") });
    await page.addStyleTag({ content: ":root{--surface-2:#f4f5f6;--border:#dedfe0} body { background: white; color: #212121; padding: 16px; } .fca-button-primary { background: #9c4b26; color: white; } button { color: inherit; }" });
    await page.addStyleTag({ content: readFileSync("app/status-colors.css", "utf8") });
    await page.addScriptTag({ content: fixture.outputFiles[0]!.text });

    const nav = page.getByRole("navigation", { name: "Kommunikation" });
    await nav.waitFor();
    const inbox = nav.getByRole("link", { name: "Posteingang", exact: true });
    expect(await inbox.getAttribute("aria-current")).toBe("page");
    await page.keyboard.press("Tab");
    expect(await inbox.evaluate(element => document.activeElement === element)).toBe(true);
    for (const label of ["Posteingang", "Versand", "Kampagnen", "Zielgruppen", "Mehr"]) {
      const svg = nav.getByRole("link", { name: label, exact: true }).locator("svg");
      expect(await svg.evaluate((element) => getComputedStyle(element).stroke)).toContain("url(");
      expect(await svg.getAttribute("aria-hidden")).toBe("true");
    }
    const stops = await page.locator("#sce-copper-24 stop").evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).stopColor));
    expect(stops).toEqual(["rgb(206, 68, 17)", "rgb(245, 162, 27)"]);
    const primary = nav.getByRole("link", { name: "Neue Nachricht" }).locator("svg");
    expect(await nav.getByRole("link", { name: "Neue Nachricht" }).getAttribute("href")).toBe("/dashboard/communication/inbox/new");
    expect(await primary.evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(255, 255, 255)");
    expect(await page.getByRole("status").locator("svg").evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(161, 32, 32)");
    const remove = page.getByRole("button", { name: "Auswahl entfernen" }).locator("svg");
    expect(await remove.evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(33, 33, 33)");

    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 720 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      if (width === 390) expect((await nav.boundingBox())?.height).toBeLessThanOrEqual(102);
    }
    await page.evaluate("window.show('/dashboard/communication/inbox/new', true, true)");
    await nav.getByRole("link", { name: "Neue Nachricht" }).waitFor({ state: "detached" });
    await page.evaluate("window.show('/dashboard/communication/kampagnen', true, true)");
    const bulkAction = nav.getByRole("link", { name: "Neue Nachricht" });
    await bulkAction.waitFor();
    expect(await bulkAction.getAttribute("href")).toBe("/dashboard/communication/mitteilungen/new");
    await page.evaluate("window.show('/dashboard/communication/inbox', false, false)");
    await bulkAction.waitFor({ state: "detached" });

    for (const brand of ["#a3501a", "#0b4aa2"]) {
      await page.evaluate(value => document.documentElement.style.setProperty("--sce-primary", value), brand);
      for (const [tone, ink] of [["progress", "rgb(29, 78, 216)"], ["waiting", "rgb(146, 64, 14)"]]) {
        const chip = page.locator(`[data-sce-status-tone="${tone}"]`);
        expect(await chip.evaluate(el => getComputedStyle(el).color)).toBe(ink);
        expect(await chip.locator("svg").evaluate(el => getComputedStyle(el).stroke)).toBe(ink);
      }
    }
    await page.emulateMedia({ forcedColors: "active" });
    const activeIcon = nav.getByRole("link", { name: "Posteingang" }).locator("svg");
    expect(await activeIcon.evaluate((element) => getComputedStyle(element).stroke)).not.toContain("url(");
  } finally {
    await browser.close();
  }
}, 45_000);
