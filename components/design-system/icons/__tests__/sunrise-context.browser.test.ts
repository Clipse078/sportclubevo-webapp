import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("keeps Sunrise visible on white and uses contextual ink for essential controls", async () => {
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
          : 'export const usePathname=()=>"/dashboard/communication/inbox";',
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
      createRoot(document.getElementById("root")).render(<>
        <IconPaint/>
        <WorkspaceNav links={links} canCompose/>
        <p role="status" style={{color:"rgb(161, 32, 32)"}}><AlertCircle aria-hidden="true"/>Fehler</p>
        <button data-icon-tone="inherit" aria-label="Auswahl entfernen"><X aria-hidden="true"/></button>
      </>);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    await page.route("**/*", (route) => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: readFileSync("app/icon-paint.css", "utf8") });
    await page.addStyleTag({ content: "body { background: white; color: #212121; } .fca-button-primary { background: #9c4b26; color: white; } button { color: inherit; }" });
    await page.addScriptTag({ content: fixture.outputFiles[0]!.text });

    const nav = page.getByRole("navigation", { name: "Kommunikation" });
    await nav.waitFor();
    for (const label of ["Posteingang", "Versand", "Kampagnen", "Zielgruppen", "Mehr"]) {
      const svg = nav.getByRole("link", { name: label, exact: true }).locator("svg");
      expect(await svg.evaluate((element) => getComputedStyle(element).stroke)).toContain("url(");
      expect(await svg.getAttribute("aria-hidden")).toBe("true");
    }
    const stops = await page.locator("#sce-copper-24 stop").evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).stopColor));
    expect(stops).toEqual(["rgb(206, 68, 17)", "rgb(245, 162, 27)"]);
    const primary = nav.getByRole("link", { name: "Neue Nachricht" }).locator("svg");
    expect(await primary.evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(255, 255, 255)");
    expect(await page.getByRole("status").locator("svg").evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(161, 32, 32)");
    const remove = page.getByRole("button", { name: "Auswahl entfernen" }).locator("svg");
    expect(await remove.evaluate((element) => getComputedStyle(element).stroke)).toBe("rgb(33, 33, 33)");

    await page.emulateMedia({ forcedColors: "active" });
    const activeIcon = nav.getByRole("link", { name: "Posteingang" }).locator("svg");
    expect(await activeIcon.evaluate((element) => getComputedStyle(element).stroke)).not.toContain("url(");
  } finally {
    await browser.close();
  }
}, 45_000);
