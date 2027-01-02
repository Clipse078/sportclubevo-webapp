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
const widths = [320, 390, 540, 541, 768, 1180, 1600, 2560, 3440, 5120];

const folder = resolve("app/(admin)/dashboard/finance/invoices");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    resolve(folder, "GroupPicker.tsx"), resolve("components/sce/forms/SceCheckbox.tsx"), resolve("components/ui/SwitchToggle.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>`]+/));
}

browserTest("invoice recipient scopes fit narrow screens and preserve hidden recipients", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, outdir: "out", platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".module.css": "local-css" },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { GroupPicker } from "./GroupPicker";
        import s from "./invoices.module.css";
        const rows = Array.from({ length: 1001 }, (_, i) => ({
          key: "member:" + i,
          name: "Kontakt " + i + " " + "A".repeat(50),
          email: i % 2 ? "email-" + i + ".long." + "x".repeat(36) + "@example.invalid" : "",
          groupLabels: [i < 28 ? "Junioren" : "Kinderfussball"],
          categories: ["ACTIVE_MEMBER"],
          teams: [{ id: i < 28 ? "j" : "k", name: (i < 28 ? "Junioren" : "Kinderfussball") + " " + "B".repeat(32) }],
          street: "", city: "", houseNumber: "", postalCode: "", countryCode: "CH",
        }));
        function Fixture() {
          const [selected, choose] = useState([rows[1000]]);
          const [single, setSingle] = useState(true);
          return <main className={s.root}><div className={s.card}>
            <output data-testid="draft">{(single ? "Einzel" : "Lauf") + " · " + selected.length}</output>
            <input type="hidden" value={selected.map(row => row.key).join(",")} />
            <GroupPicker people={rows} members single={single} selected={selected}
              billed={new Set(["member:2"])} problems={new Set(["member:3"])}
              change={(next, mode) => {choose(next); setSingle(mode);}} />
          </div></main>;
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
    const page = await browser.newPage({ locale: "de-CH", hasTouch: true });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: await styles() + `
      body { padding: 16px; font-family: Arial, sans-serif; --border:#e2e5e9; --foreground:#18304a;
        --text-2:#52647a; --surface:#fff; --surface-2:#f1f5f9; --sce-primary:#a3501a;
        --sce-color-accent-primary:#a3501a; --sce-color-focus:#a3501a; }
      ` + bundle.outputFiles.find(file => file.path.endsWith(".css"))!.text });
    await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith(".js"))!.text });
    const button = (name: RegExp) => page.getByRole("button", { name });
    const search = page.getByRole("searchbox", { name: "Empfänger suchen" });
    const ids = () => page.locator('input[type="hidden"]').inputValue();
    const checkLayout = async (count: number) => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const metrics = await page.evaluate(() => ({
          fits: document.documentElement.scrollWidth <= innerWidth,
          mounted: document.querySelectorAll('input[role="switch"]').length,
          buttons: [...document.querySelectorAll("button,select,input[type=search]")].every(el =>
            el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
          rows: [...document.querySelectorAll('input[role="switch"]')].every(el => {
            const row = el.closest("label");
            return !!row && row.scrollWidth <= row.clientWidth + 1 && row.getBoundingClientRect().height >= 44 && el.getBoundingClientRect().width>=40 && el.getBoundingClientRect().height>=22;
          }),
        }));
        if (process.env.GITHUB_WORKFLOW === "SCE Design System governance" && [320, 1180, 2560].includes(width)) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: `test-results/sce-list-selection/invoice-${count}-${width}.png`, fullPage: true, animations: "disabled" });
        }
        expect(metrics, String(width)).toEqual({ fits: true, mounted: count, buttons: true, rows: true });
      }
    };
    await search.waitFor();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await button(/^Alle 1001 auswählen/).isDisabled()).toBe(true);
    await checkLayout(25);
    await page.setViewportSize({ width: 320, height: 740 });
    await button(/^Seite auswählen \(25\)/).tap();
    expect(await page.getByTestId("draft").innerText()).toBe("Lauf · 26");
    await button(/^Rückgängig$/).press("Enter");
    expect(await ids()).toBe("member:1000");
    expect(await page.getByTestId("draft").innerText()).toBe("Einzel · 1");
    await search.fill("junioren");
    await button(/^Nächste$/).press("Enter");
    const secondPage = page.getByRole("region", { name: "Treffer · 26–28 von 28" });
    await secondPage.waitFor();
    expect(await secondPage.evaluate((element) => document.activeElement === element)).toBe(true);
    expect(await secondPage.getByRole("switch").count()).toBe(3);
    expect(await ids()).toBe("member:1000");
    await button(/^Seite auswählen \(3\)/).waitFor();
    await button(/^Seite auswählen \(3\)/).tap();
    expect((await ids()).split(",")).toEqual(["member:1000","member:25","member:26","member:27"]);
    await button(/^Alle 28 auswählen/).press("Enter");
    expect((await ids()).split(",")).toHaveLength(29);
    await checkLayout(3);
    await button(/^28 Treffer abwählen$/).press("Enter");
    expect(await ids()).toBe("member:1000");
    await button(/^Filter zurücksetzen$/).tap();
    await page.getByRole("combobox", { name: /^Ansicht/ }).selectOption("billed");
    expect(await page.getByRole("switch").count()).toBe(1);
    await page.getByText(/Im Lauf erfasst/).waitFor();
    await page.getByRole("combobox", { name: /^Ansicht/ }).selectOption("problem");
    await page.getByText(/Prüfen/).waitFor();
    expect(await ids()).toBe("member:1000");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
