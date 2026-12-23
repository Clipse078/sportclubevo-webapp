// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
);
const folder = resolve("components/admin/roles");

browserTest("role list keeps assignment scope and the changed date at all breakpoints", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { loader: "tsx", resolveDir: folder, contents: `
      import { createRoot } from "react-dom/client";
      import TenantRolesOverviewDenseTable from "./TenantRolesOverviewDenseTable";
      const roles = Array.from({ length: 36 }, (_, i) => ({
        id: "role-" + i, name: i ? "Testrolle " + i : "Langer Rollenname " + "Mehr".repeat(30),
        description: i ? null : "Beispielbeschreibung " + "Text".repeat(70),
        isSystem: i === 0, isArchived: i === 35,
        userCount: i, permissionCount: i % 8, updatedAt: new Date("2026-12-23T23:30:00.000Z"),
      }));
      createRoot(document.getElementById("root")).render(<TenantRolesOverviewDenseTable roles={roles} />);
    ` },
    plugins: [{ name: "fixture-next", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({ path: args.path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
        loader: "jsx", resolveDir: folder,
        contents: args.path === "next/link"
          ? 'import React from "react"; export default function Link({ children, prefetch, ...props }) { return <a {...props}>{children}</a> }'
          : args.path === "next/navigation"
            ? 'export const useRouter=()=>({push(){},prefetch(){}}); export const usePathname=()=>"/dashboard/administration/roles"; export const useSearchParams=()=>new URLSearchParams();'
            : 'export default () => null;',
      }));
    } }],
  });
  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const sources = Object.keys(bundle.metafile.inputs).filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8")).join(" ");
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce" });
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    await page.route("**/*", (route) => { failures.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body class="sce-warm-layout" data-sce-theme="white"><div id="root"></div></body></html>');
    const globals = readFileSync("app/globals.css", "utf8").replace(/^@import[^;]+;/gm, "");
    await page.addStyleTag({ content: css + "\n" + globals + "\n" + readFileSync("app/warm-layout.css", "utf8") + "\nbody{padding:12px}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const filter = page.getByLabel("Rolle oder Beschreibung suchen · Auswahl", { exact: true });
    await filter.waitFor();
    expect(await filter.inputValue()).toBe("active");
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      const list = page.getByTestId("roles-dense-surface");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect(await list.locator("time:visible").count()).toBe(35);
      expect(await list.locator("time:visible").first().innerText()).toBe("24.12.2026");
      expect(await list.getByRole("link", { name: /Testrolle 35/ }).count()).toBe(0);
    }
    await filter.selectOption("archived");
    expect(await page.getByTestId("roles-dense-surface").locator("time:visible").count()).toBe(1);
    expect(await page.getByRole("link", { name: /Testrolle 35/ }).getAttribute("href")).toBe("/dashboard/administration/roles/role-35");
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
