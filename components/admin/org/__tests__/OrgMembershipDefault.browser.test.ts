// @vitest-environment node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);

browserTest("organisation editor configures a membership suggestion through explicit save", async () => {
  const folder = resolve("components/admin/org");
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: folder, loader: "tsx", contents: `
        import { createRoot } from "react-dom/client";
        import OrgUnitForm from "./OrgUnitForm";

        const categories = [
          { id: "archived", name: "Früherer Typ", archived: true },
          { id: "active", name: "Nachwuchs · Sportartenübergreifende Vereinsmitgliedschaft", archived: false },
        ];
        window.fixtureCalls = [];
        window.fetch = async (url, init) => {
          window.fixtureCalls.push({ url, method: init.method, body: JSON.parse(init.body) });
          return window.fixtureCalls.length === 1
            ? Response.json({ error: "Vorübergehend nicht erreichbar." }, { status: 503 })
            : Response.json({ orgUnit: { id: "junioren" } });
        };
        createRoot(document.getElementById("root")).render(
          <main>
            <OrgUnitForm mode="edit" orgUnitId="junioren"
              defaultValues={{ name: "Junioren", key: "junioren", type: "DIVISION", defaultMembershipCategoryId: "archived" }}
              membershipCategoryOptions={window.fixtureNoCategoryAccess ? undefined : categories}
              onSuccess={() => { document.getElementById("outcome").textContent = "Gespeichert"; }} />
            <p id="outcome" role="status"></p>
          </main>
        );
      `,
    },
    plugins: [{
      name: "synthetic-router",
      setup(builder) {
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: "export const useRouter = () => ({ back() {}, push() {}, refresh() {} });",
        }));
      },
    }],
  });

  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const source = Object.keys(bundle.metafile.inputs)
    .filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8")).join(" ");
  const utilities = (await compile(base)).build(source.split(/[\s"'<>\x60]+/));
  const globals = readFileSync("app/globals.css", "utf8").replace(/^@import.*;/gm, "").replace(/^@source.*;/gm, "");
  const layout = readFileSync("app/warm-layout.css", "utf8");
  const browser = await chromium.launch({ executablePath });

  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce", hasTouch: true });
    const failures: string[] = [];
    page.on("pageerror", error => failures.push(error.message));
    await page.route("**/*", route => {
      failures.push(route.request().url());
      return route.abort();
    });

    async function mount(restrictCategory: boolean) {
      await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
      await page.addStyleTag({ content: [utilities, globals, layout, "main{max-width:850px;margin:auto;padding:12px}"].join("\n") });
      await page.addScriptTag({ content: `window.fixtureNoCategoryAccess = ${restrictCategory};` + bundle.outputFiles[0]!.text });
      await page.getByRole("button", { name: "Änderungen speichern" }).waitFor();
    }

    await mount(false);
    const select = page.getByLabel("Vorgeschlagener Mitgliedschaftstyp");
    const save = page.getByRole("button", { name: "Änderungen speichern" });
    expect(await select.inputValue()).toBe("archived");
    expect(await select.locator('option[value="archived"]').isDisabled()).toBe(true);
    mkdirSync("test-results/sce-org-membership-default", { recursive: true });
    for (const width of [320, 390, 768, 1180, 1440, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect((await select.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if ([390, 1440, 3440].includes(width)) {
        await select.locator("..").screenshot({ path: `test-results/sce-org-membership-default/field-${width}.png` });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await select.focus();
    expect(await select.evaluate(element => document.activeElement === element)).toBe(true);
    await select.selectOption("active");
    expect(await page.evaluate(() => Reflect.get(window, "fixtureCalls"))).toEqual([]);
    await save.click();
    await page.getByRole("alert").getByText("Vorübergehend nicht erreichbar.").waitFor();
    expect(await select.inputValue()).toBe("active");
    await save.click();
    await page.getByText("Gespeichert", { exact: true }).waitFor();
    const calls = await page.evaluate(() => Reflect.get(window, "fixtureCalls"));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      url: "/api/org-units/junioren",
      method: "PUT",
      body: {
        defaultMembershipCategoryId: "active",
        expectedDefaultMembershipCategoryId: "archived",
      },
    });

    await mount(true);
    expect(await select.count()).toBe(0);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
