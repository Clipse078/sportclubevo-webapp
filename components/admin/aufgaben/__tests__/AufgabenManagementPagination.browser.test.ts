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

browserTest("task pages preserve filtered URLs and keyboard navigation at every width", async () => {
  const folder = resolve("components/admin/aufgaben");
  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const styles = compiler.build(
    readFileSync(resolve(folder, "AufgabenManagementPagination.tsx"), "utf8").split(/[\s"'<>\x60]+/),
  );
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    alias: { "@": resolve(".") },
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { createRoot } from "react-dom/client";
        import Pagination from "./AufgabenManagementPagination";
        import { buildTaskManagementPaginationNavigation } from "@/lib/tasks/management-pagination";
        import { parseTaskManagementQuery } from "@/lib/tasks/management-navigation";
        const params = Object.fromEntries(new URLSearchParams(location.search));
        const query = parseTaskManagementQuery(params);
        const count = params.single ? 1 : 60;
        const navigation = buildTaskManagementPaginationNavigation("/tasks", query, query.page, count);
        createRoot(document.getElementById("pager")).render(
          <div data-fixture-ready=""><Pagination page={query.page} pageCount={count} navigation={navigation} /></div>
        );
      `,
    },
    plugins: [{
      name: "next-link-fixture",
      setup(builder) {
        builder.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx",
          resolveDir: folder,
          contents: 'export default ({ prefetch, ...props }) => <a data-prefetch={String(prefetch)} {...props} />',
        }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH" });
    await page.route("https://tasks.example.invalid/**", async (route) => {
      await route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="de"><style>${styles} body { padding: 16px } </style>
          <div style="height:240px"></div><p tabindex="-1" id="aufgaben-result-count">Aufgaben</p>
          <div style="height:360px"></div><div id="pager"></div>
          <script>${bundle.outputFiles[0]!.text}</script></html>`,
      });
    });
    await page.goto("https://tasks.example.invalid/tasks?q=Warteliste+M%C3%A4dchen&view=MEINE&deadline=THIS_WEEK&page=30");
    const pagination = page.getByRole("navigation", { name: "Aufgaben paginieren" });
    await pagination.waitFor();
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 860 });
      expect(await pagination.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      const sizes = await pagination.getByRole("link").evaluateAll((links) =>
        links.map((el) => {
          const { width, height } = el.getBoundingClientRect();
          return Math.min(width, height);
        }),
      );
      expect(sizes.every((size) => size >= 44)).toBe(true);
    }
    expect(await pagination.locator('[aria-current="page"]').textContent()).toBe("Aktuelle Seite 30");
    expect(await pagination.getByRole("link", { name: "Seite 30", exact: true }).count()).toBe(0);
    const next = pagination.getByRole("link", { name: "Nächste Seite" });
    expect(await next.getAttribute("data-prefetch")).toBe("false");
    await page.setViewportSize({ width: 320, height: 860 });
    await next.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("page") === "31");
    const url = new URL(page.url());
    expect(url.searchParams.get("q")).toBe("Warteliste Mädchen");
    expect(url.searchParams.get("view")).toBe("MEINE");
    expect(url.searchParams.get("deadline")).toBe("THIS_WEEK");
    expect(url.hash).toBe("#aufgaben-result-count");
    await page.waitForFunction(() => document.activeElement?.id === "aufgaben-result-count");
    await page.goto("https://tasks.example.invalid/tasks?single=1");
    await page.locator("[data-fixture-ready]").waitFor({ state: "attached" });
    expect(await pagination.count()).toBe(0);
  } finally {
    await browser.close();
  }
}, 30000);
