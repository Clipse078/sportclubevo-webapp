// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

// The design-system workflow installs Chromium. A plain local unit run can omit browsers.
const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);
const widths = [320, 390, 768, 1180, 1600, 2560, 3440, 5120];
const folder = resolve("components/admin/communication/audience");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    resolve(folder, "AudienceChoiceList.tsx"),
    resolve("components/sce/list-selector/SelectionActions.tsx"),
    resolve("components/sce/forms/SceCheckbox.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>\x60]+/));
}

browserTest("scopes sponsor selection to loaded matches across pages on touch and keyboard", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { AudienceChoiceList } from "./AudienceChoiceList";
        const options = Array.from({ length: 1000 }, (_, i) => ({
          id: "id-" + i, name: "Example " + i + " " + "a".repeat(48),
          detail: (i < 15 ? "West" : "East") + " AG", badge: "Hauptkontakt",
          locked: i === 0 || i === 14,
        }));
        function Fixture() {
          const [ids, change] = useState(["id-0", "id-20", "other"]);
          return <form onSubmit={e => { e.preventDefault(); throw Error("Unexpected form submit"); }}>
            <AudienceChoiceList selected={ids} options={options} label="Kontakte" limit={500}
              contacts change={change} />
            <input type="hidden" name="people" value={ids.join(",")} />
          </form>;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    plugins: [{
      name: "omit-unused-next-image",
      setup(builder) {
        builder.onResolve({ filter: /^next\/image$/ }, () => ({ path: "image", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export default () => null" }));
      },
    }],
  });
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ hasTouch: true, locale: "de-CH" });
    page.setDefaultTimeout(5000);
    const failures: string[] = [];
    page.on("pageerror", err => failures.push(err.message));
    await page.route("**/*", route => { failures.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: await styles() + " body {padding:16px} form {max-width:1180px;margin:auto}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const search = page.getByRole("searchbox");
    await search.waitFor();
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 740 : 1080 });
      const result = await page.evaluate(() => ({
        fits: document.documentElement.scrollWidth <= window.innerWidth,
        mounted: document.querySelectorAll('label input[role=switch]').length,
        usable: Array.from(document.querySelectorAll("button,input[type=search]"))
          .every(el => el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
      }));
      expect(result, String(width)).toEqual({ fits: true, mounted: 12, usable: true });
    }
    await page.setViewportSize({ width: 320, height: 680 });
    await search.fill("west");
    await search.press("Enter");
    await page.getByRole("button", { name: "Alle 13 auswählen" }).tap();
    await page.getByRole("button", { name: "Nächste" }).tap();
    await page.getByText(/13–15 von 15 · 16 direkt gewählt/).waitFor();
    expect(await page.getByRole("switch", { name: /Example 14 / }).isDisabled()).toBe(true);
    await page.getByRole("button", { name: "13 abwählen" }).press("Enter");
    await page.getByText(/13–15 von 15 · 3 direkt gewählt/).waitFor();
    expect(await page.locator("input[type=hidden]").inputValue()).toBe("id-0,id-20,other");
    await page.getByRole("button", { name: "Suche löschen" }).tap();
    await page.getByRole("button", { name: "Nur Auswahl" }).tap();
    await page.getByText(/1–2 von 2 · 3 direkt gewählt/).waitFor();
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
