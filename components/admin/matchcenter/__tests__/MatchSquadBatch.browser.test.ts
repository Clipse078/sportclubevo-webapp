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
const folder = resolve("components/admin/matchcenter");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    ...["SquadPages", "MatchSquadBatch", "MatchAvailabilityStatusBadge"].map(name => resolve(folder, name + ".tsx")),
    resolve("components/sce/forms/SceCheckbox.tsx"),
    resolve("components/ui/SwitchToggle.tsx"),
    resolve("components/sce/list-selector/SelectionActions.tsx"),
    resolve("components/admin/shared/AdminAvatar.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>\x60]+/));
}

browserTest("review covers all eligible filtered changes and preserves off-screen players", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { MatchSquadBatch } from "./MatchSquadBatch";
        import { squadMatches } from "./squad-list";
        const rows = Array.from({ length: 1000 }, (_, i) => ({
          personId: "p" + i, displayName: (i < 45 ? "René" : "Anna") + " " + "Z".repeat(48) + i,
          shirtNumber: i, canSelect: i !== 0 && i !== 13, rosterEligible: true,
          availability: "AVAILABLE", availabilityLabel: "Verfügbar", presentationTone: "success",
          presentationIcon: "check", presentationStatus: "AVAILABLE",
        }));
        function Fixture() {
          const [review, setReview] = useState(false);
          const [query, setQuery] = useState("");
          const [saved, save] = useState([]);
          return <main>
            {!review && <input type="search" aria-label="Spieler" style={{height:44,maxWidth:"100%"}}
              value={query} onChange={event => setQuery(event.target.value)} />}
            <MatchSquadBatch action="add" selected={[{personId:"fixed"}]} remaining={rows}
              matches={rows.filter(squadMatches(query, "ALL"))} filterKey={query} saving={false}
              reviewing={review} onReview={setReview} onCancel={() => {}} onSave={save} />
            <input type="hidden" value={saved.join(",")} />
          </main>;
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
    await page.addStyleTag({ content: await styles() + " body {padding:16px} main {max-width:1080px;margin:auto}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const search = page.getByRole("searchbox");
    await search.waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await page.getByRole("switch").count()).toBe(12);
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 740 : 1080 });
      const result = await page.evaluate(() => ({
        fits: document.documentElement.scrollWidth <= window.innerWidth,
        mounted: document.querySelectorAll('li').length,
        usable: Array.from(document.querySelectorAll("button,input[type=search],select"))
          .every(el => el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
      }));
      expect(result, String(width)).toEqual({ fits: true, mounted: 12, usable: true });
    }
    await page.setViewportSize({ width: 320, height: 680 });
    await search.fill("rene");
    await page.getByRole("button", { name: "Alle 11 auswählen" }).tap();
    await page.getByRole("button", { name: "Nächste" }).press("Enter");
    await page.getByText("13–24 von 45").waitFor();
    await page.getByLabel("Umfang der Auswahl").selectOption("all");
    await page.getByRole("button", { name: "Alle 43 auswählen" }).tap();
    await search.fill("Anna");
    expect(await page.getByLabel("Umfang der Auswahl").inputValue()).toBe("page");
    await page.getByText("43 ausgewählt ausserhalb des Filters").waitFor();
    await page.getByRole("button", { name: "Alle 12 auswählen" }).press("Enter");
    await page.getByRole("button", { name: "12 abwählen" }).tap();
    await page.getByRole("button", { name: "Auswahl prüfen" }).tap();
    await page.getByRole("heading", { name: "Änderungen prüfen" }).waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await page.getByRole("switch").count()).toBe(0);
    expect(await page.locator("input[type=hidden]").inputValue()).toBe("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "43 Spieler aufbieten" }).press("Enter");
    await page.waitForFunction(() => !!document.querySelector<HTMLInputElement>("input[type=hidden]")?.value);
    const result = (await page.locator("input[type=hidden]").inputValue()).split(",");
    expect(result).toEqual(["fixed", ...Array.from({ length:45 }, (_,i) => "p" + i).filter(id => id !== "p0" && id !== "p13")]);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
