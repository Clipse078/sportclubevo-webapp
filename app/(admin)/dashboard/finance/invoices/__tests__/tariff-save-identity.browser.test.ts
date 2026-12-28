// @vitest-environment node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()));

browserTest("family rules retain confirmed tariff IDs across consecutive saves in Chromium", async () => {
  const bundle = await build({
    write: false, bundle: true, platform: "browser", outdir: "out", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".module.css": "local-css" },
    stdin: {
      loader: "tsx", resolveDir: resolve("app/(admin)/dashboard/finance/invoices"),
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { FamilyFees } from "./FamilyFees";
        import s from "./invoices.module.css";
        const initial = [{name:"Kinder", amountMinor:1000, discount:0, category:"", min:null, max:null, team:""}];
        function Fixture() {
          const [rules, setRules] = useState(initial);
          return <section className={s.root}><FamilyFees tenantId="synthetic-a" people={[]} rules={rules}
            season="2026/27" due="2027-01-30" done={()=>{}} canSave onSaved={setRules} /></section>;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    plugins: [{
      name: "no-side-effects-fixture",
      setup(builder) {
        builder.onResolve({ filter: /^(\.\/actions|\.\/family-actions|next\/image)$/ }, args => ({ path: args.path, namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({
          contents: args.path === "./actions" ? `
            export async function runInvoiceCommand(tenant, command) {
              if (tenant !== "synthetic-a" || command.kind !== "tariffs") throw Error("Unexpected command");
              (window.__calls ??= []).push(command);
              await new Promise(r => setTimeout(r, 32));
              return { count: 1, tariffs: command.rules.map(t => ({...t, id: "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1"})) };
            }
          ` : args.path === "./family-actions" ? `
            export const familyPayers = () => { throw Error("Unexpected payer request"); };
            export const confirmFamily = () => { throw Error("Unexpected invoice request"); };
          ` : "export default () => null",
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH", viewport: { width: 390, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: "*{box-sizing:border-box}body{margin:0;padding:16px;font-family:Arial,sans-serif;--border:#ccd6df;--surface-2:#f5f7fa;--sce-primary:#a54e17}" +
      bundle.outputFiles.find(file => file.path.endsWith(".css"))!.text });
    await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith(".js"))!.text });
    await page.getByText(/Beitragsregeln/).press("Enter");
    const save = page.getByRole("button", { name: "Vereinsvorlage speichern" });
    await save.press("Enter");
    await page.getByRole("status").getByText(/Vereinsvorlage gespeichert/).waitFor();
    await page.getByLabel("Rabatt (%)", { exact: true }).fill("25");
    await save.press("Enter");
    await page.getByRole("status").getByText(/Vereinsvorlage gespeichert/).waitFor();
    const calls = await page.evaluate(() => (window as unknown as { __calls: { previous: { id?: string }[]; rules: { id?: string; familyDefaults: { percent: number } }[] }[] }).__calls);
    expect(calls).toHaveLength(2);
    expect(calls[0].previous[0].id).toBeUndefined();
    expect(calls[1].previous[0].id).toBe("c6cc5a2d-e04a-411d-8eb0-536ab1f038b1");
    expect(calls[1].rules[0].id).toBe(calls[1].previous[0].id);
    expect(calls[1].rules[0].familyDefaults.percent).toBe(25);
    for (const width of [320, 390, 768, 1440, 3440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await save.isVisible()).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), String(width)).toBe(true);
    }
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
