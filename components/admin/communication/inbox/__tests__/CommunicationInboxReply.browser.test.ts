// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);
const folder = resolve("components/admin/communication/inbox");
const origin = "http://localhost:43581";

browserTest("inbox reply preserves the conversation and request across unconfirmed outcomes", async () => {
  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true, write: false, metafile: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { loader: "tsx", resolveDir: folder, contents: `
      import { createRoot } from "react-dom/client";
      import CommunicationInboxWorkspace from "./CommunicationInboxWorkspace";
      createRoot(document.getElementById("root")).render(
        <CommunicationInboxWorkspace
          currentUserId={location.pathname === "/other-user" ? "other-user" : "fixture-user"}
          tenantId={location.pathname === "/other-tenant" ? "other-tenant" : "fixture-tenant"}
          canReply={location.pathname !== "/reader"} canManage={false} canSettings={false} />
      );
    ` },
    plugins: [{ name: "fixture-next", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({
        path: args.path, namespace: "fixture",
      }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
        loader: "jsx", resolveDir: folder,
        contents: args.path === "next/link"
          ? 'import React from "react"; export default function Link({ children, ...props }) { return <a {...props}>{children}</a> }'
          : args.path === "next/navigation"
            ? 'export const useRouter=()=>({push(){},replace(){},prefetch(){}}); export const usePathname=()=>location.pathname; export const useSearchParams=()=>new URLSearchParams();'
            : 'export default () => null;',
      }));
    } }],
  });

  // Include layout-contract classes and every local UI dependency in the workspace.
  const sources = Object.keys(bundle.metafile.inputs)
    .filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8"))
    .join(" ");
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));

  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: "de-CH" });
    page.setDefaultTimeout(6000);
    const unexpected: string[] = [];
    const requests: string[] = [];
    const statusRequests: Array<Record<string, string>> = [];
    page.on("pageerror", (error) => unexpected.push(error.message));
    const items = ["Alpha", "Bravo"].map((name, index) => ({
      id: String(index + 1), subject: "Anfrage " + name, participantLabel: "Kontakt " + name,
      participantEmail: name.toLowerCase() + "@example.test", previewText: "Testnachricht",
      lastMessageAt: "2026-12-23T12:00:00Z", assignedToUserId: null, assignedToDisplayName: null,
      mailboxOrganization: "INBOX", status: "OPEN", unread: false, starred: false,
    }));
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        unexpected.push(url.origin);
        return route.abort();
      }
      const path = url.pathname;
      if (["/", "/reader", "/other-user", "/other-tenant"].includes(path)) {
        return route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="de"><body><div id="root"></div></body></html>' });
      }
      if (path === "/api/communication/personal-signature") {
        return route.fulfill({ json: { preference: { bodyText: "Fixture", useByDefault: false } } });
      }
      if (path === "/api/communication/inbox/workspace-preferences") return route.fulfill({ json: {} });
      if (path === "/api/communication/inbox/conversations") {
        return route.fulfill({ json: url.searchParams.has("counts") ? { counts: { INBOX: 2 } } : { items } });
      }
      if (/\/conversations\/[12]\/read$/.test(path)) return route.fulfill({ json: {} });
      if (/\/conversations\/[12]$/.test(path)) {
        return route.fulfill({ json: { conversation: {
          ...items[Number(path.at(-1)) - 1], channel: "EMAIL", repliesAllowed: true,
          messages: [], contextLinks: [],
          emailReplyTarget: { id: "inbound-" + path.at(-1), address: items[Number(path.at(-1)) - 1]!.participantEmail },
        } } });
      }
      if (path === "/api/communication/inbox/conversations/1/reply") {
        const payload = route.request().postDataJSON() as Record<string, string>;
        if (payload.operation === "STATUS") {
          statusRequests.push(payload);
          return route.fulfill({
            json: statusRequests.length === 1 || statusRequests.length === 3
              ? { status: "NOT_RECORDED" }
              : { messageId: "test-reply", status: statusRequests.length === 2 ? "FAILED" : "SENT" },
          });
        }
        requests.push(route.request().postData() ?? "");
        if (requests.length === 1 || requests.length === 4) return route.abort("failed");
        const status = requests.length === 2 ? "SENDING" : "SENT";
        return route.fulfill({ json: { messageId: "test-reply", status } });
      }
      unexpected.push(path);
      return route.abort();
    });

    async function render(path = "/") {
      await page.goto(origin + path);
      await page.addStyleTag({ content: css + "\n" + readFileSync("app/warm-layout.css", "utf8") + "\n:root{--foreground:#18304a;--text-2:#52606f;--sce-primary:#925024;--sce-color-accent-primary:#925024;--sce-radius-control:12px;--surface:#fff;--surface-2:#f5f7fa;--border:#d3d8df}body{padding:12px}" });
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    }

    await render();
    const select = (name: string) => page.getByRole("button", { name: new RegExp("Kontakt " + name) }).click();
    await select("Alpha");
    const editor = page.getByRole("textbox", { name: "Antwort", exact: true });
    expect(await editor.getAttribute("aria-describedby")).toBe("inbox-reply-recipient");
    expect(await page.locator("#inbox-reply-recipient").textContent()).toContain("alpha@example.test");
    await editor.fill("Nachricht für Kontakt Alpha");
    const send = page.getByRole("button", { name: "Antwort senden", exact: true });
    const check = page.getByRole("button", { name: "Status prüfen", exact: true });
    const retry = page.getByRole("button", { name: "Anfrage erneut senden", exact: true });
    await send.press("Enter");
    await check.waitFor();
    expect(await editor.getAttribute("readonly")).not.toBeNull();
    expect(await retry.count()).toBe(0);
    await check.click();
    await retry.waitFor();
    expect(requests.length).toBe(1);
    expect(statusRequests[0]).toEqual({
      operation: "STATUS", idempotencyKey: JSON.parse(requests[0]!).idempotencyKey,
    });
    await retry.click();
    await check.waitFor();
    expect(requests.length).toBe(2);
    expect(requests[0]).toBe(requests[1]);
    expect(JSON.parse(requests[0]!).expectedInboundMessageId).toBe("inbound-1");

    await select("Bravo");
    expect(await editor.count()).toBe(0);
    await page.getByRole("button", { name: "Entwurf öffnen" }).click();
    await check.waitFor();
    expect(await editor.inputValue()).toBe("Nachricht für Kontakt Alpha");
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 1000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      const bounds = await check.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      if (width === 320) {
        mkdirSync("test-results/sce-list-selection", { recursive: true });
        await check.scrollIntoViewIfNeeded();
        await page.screenshot({ path: "test-results/sce-list-selection/inbox-reply-unconfirmed-320.png" });
      }
    }

    await check.click();
    await page.getByRole("alert").filter({ hasText: "Der Entwurf bleibt erhalten." }).waitFor();
    expect(requests.length).toBe(2);
    expect(statusRequests[1]).toEqual(statusRequests[0]);
    expect(await editor.getAttribute("readonly")).toBeNull();
    await editor.fill("Korrigierte Nachricht");
    await send.click();
    await page.getByRole("status").filter({ hasText: "Antwort gesendet." }).waitFor();
    expect(await editor.inputValue()).toBe("");
    expect(requests).toHaveLength(3);
    expect(JSON.parse(requests[2]!).idempotencyKey).not.toBe(JSON.parse(requests[0]!).idempotencyKey);
    expect(JSON.parse(requests[2]!).bodyText).toBe("Korrigierte Nachricht");

    await page.setViewportSize({ width: 1600, height: 1000 });
    await editor.fill("Vertraulicher Testentwurf");
    await send.click();
    await check.waitFor();
    const fourthPayload = JSON.parse(requests[3]!);
    const checkpoint = await page.evaluate(() =>
      Object.entries(sessionStorage).filter(([key]) => key.startsWith("sce-inbox-reply:v1:")),
    );
    expect(checkpoint).toHaveLength(1);
    expect(JSON.parse(checkpoint[0]![1])).toEqual({
      conversationId: "1", idempotencyKey: fourthPayload.idempotencyKey,
    });

    for (const scope of ["/other-user", "/other-tenant"]) {
      await render(scope);
      await select("Alpha");
      await editor.waitFor();
      expect(await check.count()).toBe(0);
    }
    await render();
    await select("Bravo");
    await editor.waitFor();
    expect(await check.count()).toBe(0);
    await select("Alpha");
    await check.waitFor();
    expect(await editor.count()).toBe(0);
    expect(await page.locator("#inbox-reply-recipient").count()).toBe(0);
    await check.press("Enter");
    await page.getByRole("status").filter({ hasText: "Der Versandstatus ist noch offen." }).waitFor();
    expect(await send.count()).toBe(0);
    expect(await retry.count()).toBe(0);
    expect(statusRequests[2]).toEqual({ operation: "STATUS", idempotencyKey: fourthPayload.idempotencyKey });
    await check.press("Enter");
    await page.getByRole("status").filter({ hasText: "Antwort gesendet." }).waitFor();
    expect(statusRequests[3]).toEqual(statusRequests[2]);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith("sce-inbox-reply:v1:")))).toEqual([]);
    expect(requests).toHaveLength(4);

    await render("/reader");
    await select("Alpha");
    await page.getByRole("heading", { name: "Anfrage Alpha", exact: true }).waitFor();
    expect(await editor.count()).toBe(0);
    expect(requests.length).toBe(4);
    expect(unexpected).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
