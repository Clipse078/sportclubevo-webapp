// @vitest-environment node
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

function buildFixture() {
  return build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    outdir: "review-synthetic", entryNames: "review",
    loader: { ".module.css": "local-css" },
    alias: { "@": resolve(".") },
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: resolve("."), sourcefile: "review.tsx", contents: `
        import { createRoot } from "react-dom/client";
        import { DepartmentPlan } from "@/components/admin/finance/DepartmentPlan";
        const teams=Array.from({length: 50}, (_, i)=>({id:"team-"+i,name:"Synthetic very long team "+i}));
        const load=async()=>({revision:1,editable:false,departments:["Sport"],teams,
          inactiveTeams:[{id:"old",name:"Synthetic inactive team"}],
          rows:[{name:"Sport",amountMinor:30000,teams:[{id:"old",name:"Old",amountMinor:30000}]}]});
        createRoot(document.getElementById("root")).render(<DepartmentPlan expenses={30000}
          currency="CHF" locale="de-CH" version="synthetic" readOnly load={load}/>);
      `,
    },
  });
}

it("bundles the actual review and responsive CSS without external assets", async () => {
  const bundle = await buildFixture();
  expect(bundle.outputFiles.some(file => file.path.endsWith(".js"))).toBe(true);
  expect(bundle.outputFiles.find(file => file.path.endsWith(".css"))?.text).toContain("@container");
});

browserTest("annual lifecycle review is responsive, paginated, keyboard operable and labels planned amounts", async () => {
  const bundle = await buildFixture();
  const js = bundle.outputFiles.find(file => file.path.endsWith(".js"))!;
  const css = bundle.outputFiles.find(file => file.path.endsWith(".css"))!;
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 850 }, locale: "de-CH", reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><main id="root"></main></body></html>');
    await page.addStyleTag({ content: css.text + '\n*{box-sizing:border-box}body{margin:0;padding:12px;font:16px system-ui}button,input,select{font:inherit}button{background:none;border:0;cursor:pointer}:root{--sce-primary:#925024;--foreground:#18304a;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--surface-3:#eef0f2;--border:#c8d1dc;--border-strong:#aebbc9}' });
    await page.addScriptTag({ content: js.text });
    await page.getByText("Ausgaben nach Abteilung").click();
    const review = page.getByRole("region", { name: "Teamanteile prüfen" });
    await review.waitFor();
    const toggle = review.getByRole("button", { name: "Prüfliste öffnen" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    expect(await review.getByRole("listitem").count()).toBe(25);
    expect(await review.getByText("Abschluss prüfen", { exact: true }).count()).toBe(1);
    expect(await review.getByText(/Keine Saisonfreigabe/).count()).toBe(1);
    for (const width of [320, 390, 768, 1180, 1600, 2560, 5120]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await review.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(Math.ceil((await review.boundingBox())!.width) + 1);
      expect(await review.getByRole("button", { name: "Weiter" }).evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await review.getByRole("button", { name: "Weiter" }).click();
    expect(await review.getByText("Seite 2 von 3").count()).toBe(1);
    await review.getByRole("button", { name: "Weiter" }).click();
    expect(await review.getByRole("listitem").count()).toBe(1);
    expect(await review.getByRole("button", { name: "Weiter" }).isDisabled()).toBe(true);
    expect(await page.getByRole("button", { name: "Aufteilung speichern" }).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
