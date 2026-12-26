// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath()),
);
const folder = resolve("components/admin/communication/inbox");
const widths = [320, 390, 768, 1180, 1600, 2560, 3440, 5120];

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const source = [
    resolve(folder, "CommunicationInboxConversationList.tsx"),
    resolve(folder, "CommunicationInboxBulkToolbar.tsx"),
    resolve("components/admin/shared/AccountAvatar.tsx"),
    resolve("components/ui/SwitchToggle.tsx"),
    resolve("lib/shell/sce-surface-system.ts"),
    resolve("lib/communication/inbox/inbox-workspace-layout-contract.ts"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(source.split(/[\s"'<>\x60]+/));
}

browserTest("shared inbox list: meaningful metadata, scope, touch, keyboard and Copper White fallback", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { CommunicationInboxConversationList } from "./CommunicationInboxConversationList";
        const rows = Array.from({length: 24}, (_, i) => ({
          id: String(i), subject: i ? "Anfrage " + i : "LangerBetreff".repeat(12),
          participantLabel: i ? "Kontakt " + i : "Beispiel Firma mit sehr langem Namen",
          participantEmail: i ? null : "person-" + "x".repeat(70) + "@example.com",
          previewText: "Beispieltext " + "Wort".repeat(50),
          status: i === 0 ? "RESOLVED" : "OPEN",
          unread: i % 2 === 0, starred: false,
          lastMessageAt: "2025-12-21T09:00:00Z",
          assignedToUserId: "other", assignedToDisplayName: "Langer Name für Zuweisung",
          mailboxOrganization: "INBOX",
        }));
        function Fixture() {
          const [ids, setIds] = useState(new Set());
          const [selected, setSelected] = useState(null);
          const [starred, setStarred] = useState(new Set());
          const noop = () => {};
          return <CommunicationInboxConversationList mailbox="INBOX" visible
            selectedId={selected} selectedIds={ids} currentUserId="reader" canManage={false}
            bulkBusy={false} loading={false} listError={null} emptyVariant="none" mailboxEmptyLabel="Leer"
            conversations={rows.map(r=>({...r,starred:starred.has(r.id)}))}
            onSelect={setSelected}
            onToggleSelected={(id, checked)=>setIds(old=>{const next=new Set(old);checked?next.add(id):next.delete(id);return next;})}
            onToggleStar={(id, checked)=>setStarred(old=>{const next=new Set(old);checked?next.add(id):next.delete(id);return next;})}
            onSelectAll={checked=>setIds(checked?new Set(rows.map(r=>r.id)):new Set())}
            onResetFilters={noop} onBulkArchive={noop} onBulkRestoreToInbox={noop}
            onBulkTrash={noop} onBulkRestoreFromTrash={noop} onBulkMarkRead={noop}
            onBulkMarkUnread={noop} onBulkStar={noop} onBulkUnstar={noop}
            onClearSelection={()=>setIds(new Set())} nextCursor="more" loadingMore={false} onLoadMore={noop}/>;
        }
        createRoot(document.getElementById("root")).render(<Fixture/>);
      `,
    },
    plugins: [{
      name: "fixture-next-image",
      setup(builder) {
        builder.onResolve({ filter: /^next\/image$/ }, () => ({ path: "image", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export default () => null" }));
      },
    }],
  });
  const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : undefined);
  try {
    const page = await browser.newPage({ hasTouch: true, locale: "de-CH", reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    const failures: string[] = [];
    page.on("pageerror", err => failures.push(err.message));
    await page.route("**/*", route => { failures.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
    await page.addStyleTag({ content: await styles() + "\n" + readFileSync("app/warm-layout.css", "utf8") +
      "\n:root{--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--sce-primary:#925024;--surface:#fff;--surface-2:#f5f7fa;--border:#d3d8df;--sce-surface-standard:#fff;--sce-surface-border:#d3d8df;--sce-account-avatar-fallback:#18304a}body{padding:12px;color:var(--foreground)}#root{height:calc(100vh - 24px);max-width:520px;margin:auto}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    await page.getByRole("heading", {name:"Konversationen"}).waitFor();
    const header = page.locator(".sce-premium-section-header");
    const star = page.getByRole("button", {name:"Konversation markieren"}).first();
    for (const width of widths) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth), String(width)).toBeLessThanOrEqual(width + 1);
      const box = await star.boundingBox();
      expect(box!.width, String(width)).toBeGreaterThanOrEqual(44);
      expect(box!.height, String(width)).toBeGreaterThanOrEqual(44);
      expect(await page.locator("[data-inbox-list-scroll]").evaluate(el=>el.scrollWidth <= el.clientWidth+1), String(width)).toBe(true);
      expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>{document.documentElement.style.fontSize="200%";});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>{document.documentElement.style.fontSize="";});
    await page.setViewportSize({width:320,height:740});
    await page.getByText("Erledigt", {exact:true}).waitFor();
    expect(await page.getByText("21.12.2025",{exact:true}).count()).toBe(24);
    await page.getByRole("button",{name:"Alle geladenen Konversationen auswählen"}).tap();
    await page.getByText("24 ausgewählt",{exact:true}).waitFor();
    expect(await page.getByRole("button",{name:"Archivieren"}).count()).toBe(0);
    await page.getByRole("button",{name:"Auswahl aufheben"}).press("Enter");
    await page.getByRole("button",{name:"Alle geladenen Konversationen auswählen"}).waitFor();
    await star.press("Enter");
    await page.getByRole("button",{name:"Markierung entfernen"}).first().waitFor();
    mkdirSync("test-results/sce-list-selection",{recursive:true});
    await page.screenshot({path:"test-results/sce-list-selection/shared-inbox-320.png"});
    await page.setViewportSize({width:1180,height:900});
    await page.screenshot({path:"test-results/sce-list-selection/shared-inbox-1180.png"});
    await page.evaluate(()=>{document.body.dataset.sceTheme="dark";});
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.evaluate(()=>{document.body.dataset.sceTheme="white";});
    await page.emulateMedia({forcedColors:"active"});
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 35000);
