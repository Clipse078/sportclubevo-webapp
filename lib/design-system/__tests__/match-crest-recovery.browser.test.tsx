// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);

browserTest("match crests recover before hydration and preserve identity across logo changes", async () => {
  const failed = buildClubIdentity({ displayName: "West Wind Winter", logoUrl: "data:image/png;base64,AAAA" });
  const valid = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><rect width="80" height="20" fill="navy"/></svg>',
  );
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const source = readFileSync(resolve("components/sporting-activity/ClubCrest.tsx"), "utf8");
  const css = compiler.build(source.split(/[\s"'\x60]+/));
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    alias: { "@": resolve(".") },
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: resolve("."), contents: `
        import { hydrateRoot, createRoot } from "react-dom/client";
        import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
        const identity = ${JSON.stringify(failed)};
        const current = hydrateRoot(document.querySelector("#current"), <ClubCrest identity={identity} />);
        document.querySelector("#replace").onclick = () =>
          current.render(<ClubCrest identity={{...identity, logoUrl: ${JSON.stringify(valid)}}} />);
        document.querySelector("#break").onclick = () =>
          current.render(<ClubCrest identity={identity} decorative />);
        createRoot(document.querySelector("#list")).render(<>
          {["micro","compact","board","management","planner","detail"].map(density =>
            <ClubCrest key={density} density={density} identity={{...identity, logoUrl:null}} decorative />)}
          <ClubCrest identity={{...identity, logoUrl:null, fallbackIdentity:{kind:"neutral-icon",label:"?"}}} decorative />
        </>);
      `,
    },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 320, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => route.abort());
    await page.setContent(`<!doctype html><html data-sce-theme="white"><body>
      <div id="current">${renderToString(<ClubCrest identity={failed} />)}</div>
      <button id="replace">Wappen wechseln</button><button id="break">Zurücksetzen</button>
      <div id="list"></div></body></html>`);
    await page.addStyleTag({ content: css + `
      :root { --foreground:#18304a; --surface:#fff; --surface-3:#f1f5f9; --muted:#52647a; --border:#c8d1dc }
      #list { display:flex; flex-wrap:wrap; gap:8px }
    ` });
    const current = page.locator("#current");
    // The error event has already fired before React attaches any listeners.
    expect(await current.locator("img").evaluate((img: HTMLImageElement) => img.complete && !img.naturalWidth)).toBe(true);
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const list = page.locator("#list");
    await list.getByTestId("club-crest-fallback-icon").waitFor({ timeout: 3000 });
    expect(await list.locator('[data-sce-product-domain-icon="club"] svg').count()).toBe(1);
    const fallback = current.getByTestId("club-crest-fallback-initials");
    await fallback.waitFor({ timeout: 3000 });
    expect(await current.getByRole("img", { name: failed.displayName }).count()).toBe(1);
    expect(await list.getByRole("img").count()).toBe(0);
    expect(await list.locator(":scope > span").count()).toBe(7);
    expect(await list.getByTestId("club-crest-fallback-initials").first().textContent()).toBe("WW");
    expect(await fallback.textContent()).toBe("WWW");
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect(await list.locator(":scope > span").evaluateAll(nodes =>
        nodes.every(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
      )).toBe(true);
    }
    await page.setViewportSize({ width: 320, height: 850 });
    await page.evaluate(() => document.documentElement.style.fontSize = "200%");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const background = () => fallback.evaluate(el => getComputedStyle(el).backgroundImage);
    expect(await background()).toContain("linear-gradient");
    await page.evaluate(() => document.documentElement.dataset.sceTheme = "dark");
    expect(await background()).toBe("none");
    await page.evaluate(() => document.documentElement.dataset.sceTheme = "white");
    await page.emulateMedia({ forcedColors: "active" });
    expect(await background()).toBe("none");
    await page.emulateMedia({ forcedColors: "none" });
    const before = await fallback.boundingBox();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    const logo = current.getByTestId("club-crest-image");
    await logo.waitFor({ timeout: 3000 });
    expect(await logo.getAttribute("alt")).toBe(failed.displayName);
    expect(await logo.evaluate(el => getComputedStyle(el).objectFit)).toBe("contain");
    const bounds = current.getByTestId("club-crest-bounds");
    expect(await bounds.boundingBox()).toEqual(before);
    expect(await bounds.evaluate(el => getComputedStyle(el).backgroundImage)).toBe("none");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await fallback.waitFor({ timeout: 3000 });
    expect(await current.getByRole("img").count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 45000);
