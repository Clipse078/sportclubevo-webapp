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
const folder = resolve("components/admin/teams/roster");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    resolve(folder, "useRosterFilter.tsx"),
    resolve(folder, "RosterReleaseActions.tsx"),
    resolve("components/sce/list-selector/SelectionActions.tsx"),
    resolve("components/admin/shared/AdminAvatar.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>\x60]+/));
}

browserTest("pages a large roster and isolates page selection from filtered selection", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { useRosterFilter } from "./useRosterFilter";
        import { RosterReleaseActions } from "./RosterReleaseActions";
        import AdminAvatar from "@/components/admin/shared/AdminAvatar";
        const members = Array.from({ length: 1000 }, (_, i) => ({
          id: "row-" + i, status: i === 0 ? "ARCHIVED" : "ACTIVE", shirtNumber: i + 1,
          positionLabel: i < 45 ? "West" : "Ost",
          person: { id: "id-" + i, firstName: "René", lastName: "Z".repeat(40) + i, displayName: null },
        }));
        const ids = rows => new Set(rows.filter(r => r.status === "ACTIVE").map(r => r.person.id));
        function Fixture() {
          const [selected, change] = useState(new Set(["id-620"]));
          const roster = useRosterFilter(members, [{value:"ACTIVE",label:"Aktiv"}], "Spieler", selected);
          const matches = ids(roster.matches);
          return <form onSubmit={e => { e.preventDefault(); throw Error("Unexpected form submit"); }}>
            {roster.controls}
            <RosterReleaseActions key={roster.scopeKey} matches={matches} page={ids(roster.results)}
              selected={selected} onChange={change} reviewing={roster.reviewing}
              excluded={roster.matches.length - matches.size} />
            <input type="hidden" value={[...selected].join(",")} />
            {roster.results.map(({id,person}) => <div data-row key={id} style={{display:"flex",alignItems:"center",overflowWrap:"anywhere"}}>
              <AdminAvatar size="sm" name={person.firstName + " " + person.lastName} />
              <span>{person.firstName} {person.lastName}</span>
            </div>)}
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
        mounted: document.querySelectorAll('[data-row]').length,
        usable: Array.from(document.querySelectorAll("button,input[type=search],select"))
          .every(el => el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
      }));
      expect(result, String(width)).toEqual({ fits: true, mounted: 20, usable: true });
    }
    await page.setViewportSize({ width: 320, height: 680 });
    await search.fill("rene west");
    await search.press("Enter");
    await page.getByRole("button", { name: "Alle 19 auswählen" }).tap();
    const selection = page.locator("input[type=hidden]");
    expect((await selection.inputValue()).split(",").length).toBe(20);
    await page.getByRole("button", { name: "Nächste" }).press("Enter");
    await page.getByText("21–40 von 45").waitFor();
    await page.getByLabel("Umfang der Mehrfachauswahl").selectOption("matches");
    await page.getByRole("button", { name: "Alle 44 auswählen" }).tap();
    expect((await selection.inputValue()).split(",")).toEqual(["id-620", ...Array.from({length:44},(_,i) => "id-" + (i + 1))]);
    await page.getByRole("button", { name: "44 abwählen" }).press("Enter");
    expect(await selection.inputValue()).toBe("id-620");
    await search.fill("#20");
    await page.getByText("1 von 1000").waitFor();
    await page.getByRole("button", { name: "Filter zurücksetzen" }).tap();
    await page.getByText("1–20 von 1000").waitFor();
    expect(await search.evaluate(el => document.activeElement === el)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
