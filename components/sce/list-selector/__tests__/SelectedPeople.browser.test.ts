// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

// The design-system workflow installs Chromium. A plain local unit run can omit browsers.
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
);
const widths = [320, 390, 768, 1180, 1600, 2560, 3440, 5120];
const folder = resolve("components/sce/list-selector");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    resolve(folder, "SelectedPeople.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>\x60]+/));
}

browserTest("reviews a large choice on touch and keyboard without disturbing locked people", async () => {
  const bundle = await build({
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { SelectedPeople } from "./SelectedPeople";
        const keys = Array.from({ length: 1000 }, (_, i) => "id-" + i);
        const people = new Map(keys.map((key, i) => [key, {
          label: "Example " + i + " " + "a".repeat(36),
          description: (i < 15 ? "west" : "east") + i + "@example.invalid",
        }]));
        const fixed = new Set(["id-0", "id-14", "id-18"]);
        function Fixture() {
          const [ids, change] = useState(keys);
          return <form onSubmit={e => { e.preventDefault(); throw Error("Unexpected form submit"); }}>
            <SelectedPeople ids={ids} known={people} locked={fixed} label="Teilnehmer"
              testIdPrefix="people" disabled={false} change={change} />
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
  const browser = await chromium.launch();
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
        mounted: document.querySelectorAll('[data-testid^="people-chip-"]').length,
        usable: Array.from(document.querySelectorAll("button,input[type=search]"))
          .every(el => el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
      }));
      expect(result, String(width)).toEqual({ fits: true, mounted: 12, usable: true });
    }
    await page.setViewportSize({ width: 320, height: 680 });
    await search.fill("west");
    await search.press("Enter");
    await page.getByRole("button", { name: "Nächste" }).tap();
    await page.getByText("13–15 von 15 · 1000 ausgewählt").waitFor();
    expect(await page.getByTestId("people-chip-id-14").getByRole("button").count()).toBe(0);
    await page.getByRole("button", { name: "Alle bearbeitbaren Treffer abwählen (13)" }).press("Enter");
    await page.getByText("1–2 von 2 · 987 ausgewählt").waitFor();
    const ids = (await page.locator("input[type=hidden]").inputValue()).split(",");
    expect(ids).toEqual(["id-0", ...Array.from({ length: 986 }, (_, i) => "id-" + (i + 14))]);
    await page.getByRole("button", { name: "Suche löschen" }).tap();
    await page.getByText("1–12 von 987 · 987 ausgewählt").waitFor();
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
