import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("selects inbox rows by keyboard and keeps a mixed bulk selection state", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync("node_modules/tailwindcss/" + part + ".css", "utf8")).join("\n"));
  const css = compiler.build(["components/admin/communication/inbox/CommunicationInboxConversationList.tsx", "components/ui/SwitchToggle.tsx"]
    .map(path => readFileSync(path, "utf8")).join(" ").split(/[\s"'<>]+/));
  const bundle = await build({
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "local-inbox-shell", setup(plugin) {
      plugin.onResolve({ filter: /^next\/image$|CommunicationInboxBulkToolbar$/ }, ({ path }) => ({ path, namespace: "fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents:
        "export const CommunicationInboxBulkToolbar=()=>null; export default function Image(){return null}" }));
    } }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {CommunicationInboxConversationList} from "./components/admin/communication/inbox/CommunicationInboxConversationList";
      const rows=[{id:"one",subject:"Testnachricht Eins"},{id:"two",subject:"Testnachricht Zwei"}].map(row=>({ ...row,
        channel:"SCE", participantLabel:"Fiktive Person", status:"OPEN", lastMessageAt:"2026-12-26T12:00:00Z", starred:false }));
      window.opened=[];
      function Fixture(){
        const [ids,set]=useState(new Set());
        return <CommunicationInboxConversationList mailbox="INBOX" visible conversations={rows} selectedId={null}
          selectedIds={ids} currentUserId="fixture" canManage={false} bulkBusy={false} loading={false}
          emptyVariant="none" nextCursor={null} loadingMore={false}
          onSelect={id=>window.opened.push(id)}
          onToggleSelected={(id,on)=>set(prev=>{const next=new Set(prev);if(on)next.add(id);else next.delete(id);return next})}
          onSelectAll={on=>set(new Set(on?rows.map(row=>row.id):[]))}/>;
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ locale: "de-CH", viewport: { width: 320, height: 720 } });
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body style="padding:12px"><main id="root"></main></body></html>');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const row = page.getByRole("switch", { name: "Konversation Testnachricht Eins auswählen" });
    const all = page.getByRole("button", { name: "Alle geladenen Konversationen auswählen" });
    await row.waitFor();
    expect(await row.evaluate(element => getComputedStyle(element).appearance)).toBe("none");
    expect(await all.getAttribute("aria-pressed")).toBe("false");
    await row.focus();
    await page.keyboard.press("Space");
    expect(await row.isChecked()).toBe(true);
    expect(await all.getAttribute("aria-pressed")).toBe("mixed");
    expect(await page.evaluate("window.opened")).toEqual([]);
    await all.focus();
    await page.keyboard.press("Enter");
    expect(await all.getAttribute("aria-pressed")).toBe("true");
    await page.keyboard.press("Enter");
    expect(await all.getAttribute("aria-pressed")).toBe("false");
    expect(await row.isChecked()).toBe(false);
    expect(await page.getByRole("checkbox").count()).toBe(0);
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 720 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  } finally {
    await browser.close();
  }
}, 45_000);
