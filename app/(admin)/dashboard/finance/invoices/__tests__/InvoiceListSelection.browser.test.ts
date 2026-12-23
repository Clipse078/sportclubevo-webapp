// @vitest-environment node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

// The design-system workflow installs Chromium. A plain local unit run can omit browsers.
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
);
const widths = [320, 360, 390, 540, 541, 768, 1024, 1440];

browserTest("invoice selection fits narrow screens and supports keyboard review offline", async () => {
  const bundle = await build({
    write: false, bundle: true, outdir: "out", platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".module.css": "local-css" },
    stdin: {
      loader: "tsx",
      resolveDir: resolve("app/(admin)/dashboard/finance/invoices"),
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { InvoiceListSelection } from "./InvoiceListSelection";
        import s from "./invoices.module.css";
        const rows = Array.from({ length: 1000 }, (_, i) => ({
          id: String(i), number: "INV-" + i, name: "Alex " + "a".repeat(42),
          email: "e".repeat(56) + "@example.invalid", batch: "Jahresbeitrag",
          status: "OPEN", sent: false, dispatch: null, remindedOn: null,
          dueOn: "2026-11-01", amountMinor: 99999999,
        }));
        function Fixture() {
          const [ids, pick] = useState([]);
          const selected = new Set(ids);
          return <section className={s.root}><fieldset><div className={s.card}>
            <InvoiceListSelection rows={rows} day="2026-12-23" limit={25} picked={ids}
              chosen={rows.filter(row => selected.has(row.id))} pick={pick}
              execute={() => { throw Error("Unexpected confirmation"); }} />
          </div></fieldset></section>;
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
    const page = await browser.newPage({ locale: "de-CH" });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: `
      * { box-sizing: border-box; margin: 0; }
      body { padding: 16px; font-family: Arial, sans-serif; --border: #ccd6df; --sce-primary: #a54e17; }
      ` + bundle.outputFiles.find(file => file.path.endsWith(".css"))!.text });
    await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith(".js"))!.text });
    const button = (name: RegExp) => page.getByRole("button", { name });
    const checkLayout = async () => {
      for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        const result = await page.evaluate(() => ({
          pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
          clipped: Array.from(document.querySelectorAll("article, [role=region], button"))
            .some(item => item.scrollWidth > item.clientWidth + 1),
          smallControls: Array.from(document.querySelectorAll("button, select, input"))
            .some(item => item.getBoundingClientRect().height < 44),
        }));
        expect(result, String(width)).toEqual({ pageOverflow: false, clipped: false, smallControls: false });
      }
    };
    await button(/^Für Versand wählen \(1000\)/).waitFor();
    await checkLayout();
    await button(/^Für Versand wählen/).press("Enter");
    await button(/^Versenden$/).press("Enter");
    const region = page.getByRole("region", { name: "Rechnungen zur Prüfung" });
    await region.waitFor();
    expect(await region.getByRole("article").count()).toBe(25);
    await checkLayout();
    await page.setViewportSize({ width: 360, height: 740 });
    await region.press("PageDown");
    await page.waitForFunction(() => (document.querySelector("[role=region]")?.scrollTop ?? 0) > 0);
    await button(/^Nächste$/).press("Enter");
    await region.getByText(/INV-25 ·/).waitFor();
    await page.getByLabel("Auswahl durchsuchen").fill("INV-999");
    await region.getByText(/INV-999 ·/).waitFor();
    expect(await button(/^Jetzt bestätigen/).isDisabled()).toBe(true);
    await button(/^Abbrechen$/).press("Enter");
    await button(/^Auswahl aufheben$/).press("Enter");
    await button(/^Rückgängig$/).waitFor();
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
