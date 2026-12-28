// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));
const sponsor = "app/(admin)/dashboard/sponsoring/[id]/SponsorDocuments.tsx";
type State = { calls: unknown[]; refreshes: number; finish: (status: number) => void };
declare global { interface Window { uploadTest: State } }

browserTest("signed contract form retains failed attempts, prevents duplicate submits and resets only after 204", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build([sponsor, "components/admin/shared/DocumentUploadField.tsx", "lib/sponsoring/DocumentForm.tsx"].map(file =>
    readFileSync(file, "utf8")).join(" ").split(/[\s"'<>]+/));
  // Render the actual section with an empty synthetic index. No database, requests or scanner.
  const stubs: Record<string, string> = {
    "next/navigation": "export const useRouter=()=>({refresh(){window.uploadTest.refreshes++}})",
    "@/lib/sponsoring/document-index": "export const documentIndex=async()=>({ready:true,entries:[]})",
    "@/lib/communication/record-https-scanner": "export const configuredRecordByteScanner=()=>null",
  };
  const result = await build({
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    plugins: [{name: "local-only", setup(b) {
      b.onResolve({filter: /^(next\/navigation|@\/lib\/)/}, ({path}) =>
        Object.hasOwn(stubs, path) ? {path, namespace: "test"} : undefined);
      b.onLoad({filter: /.*/, namespace: "test"}, ({path}) => ({contents: stubs[path]}));
    }}],
    define: {"process.env.NODE_ENV": '"production"'},
    stdin: {loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {SponsorDocuments} from "./${sponsor}";
      const state = window.uploadTest = {calls:[],refreshes:0};
      window.fetch = (url, {method, body, credentials, redirect, cache, headers}) => {
        state.calls.push([url,method,credentials,redirect,cache,headers["X-SCE-Document-Request"],
          body.get("action"),body.get("category"),body.get("title"),body.get("pdf").size]);
        return new Promise((resolve,reject) => {
          state.finish = status => status === 0 ? reject(new Error("SERVER_PRIVATE")) :
            resolve(new Response(status === 204 ? null : "SERVER_PRIVATE",{status}));
        });
      };
      const root = createRoot(document.getElementById("root"));
      SponsorDocuments({id:"fixture/special",active:true}).then(view=>root.render(view));
    `},
  });
  const browser = await chromium.launch({executablePath, headless: true});
  try {
    const page = await browser.newPage({locale: "de-CH", viewport: {width: 320, height: 740}});
    page.setDefaultTimeout(4000);
    const requests: string[] = [];
    await page.route("**/*", r => {requests.push(r.request().url()); return r.abort()});
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content: css});
    await page.addScriptTag({content: result.outputFiles[0]!.text});
    const summary = page.locator("summary").first();
    await summary.press("Enter");
    await page.getByText(/Bewahre das Original auf/).waitFor();
    const form = page.locator("form");
    const path = "/dashboard/sponsoring/fixture%2Fspecial/documents";
    expect(await form.getAttribute("action")).toBe(path);
    expect(await form.getAttribute("method")).toBe("post");
    expect(await form.getAttribute("enctype")).toBe("multipart/form-data");
    const title = form.getByLabel("Titel");
    const pdf = form.locator('[name="pdf"]');
    const zone = form.locator("[data-document-upload]");
    await zone.getByRole("button", {name:"Datei hinzufügen"}).waitFor();
    expect(await zone.innerText()).toContain("0/1 · 0 B von 3 MB");
    await zone.evaluate(node => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(["signed"], "Vertrag.txt", {type:"text/plain"}));
      node.dispatchEvent(new DragEvent("drop", {dataTransfer, bubbles:true, cancelable:true}));
    });
    await zone.getByText("Vertrag.txt").waitFor();
    expect(await zone.innerText()).toContain("1/1 · 6 B von 3 MB");
    expect(await pdf.evaluate(node => (node as HTMLInputElement).files?.[0]?.name)).toBe("Vertrag.txt");
    const save = form.locator("button[type=submit]");
    const alert = form.getByRole("alert");
    const attach = (size: number, mimeType = "application/pdf") =>
      pdf.setInputFiles({name: "a".repeat(105) + ".pdf", mimeType, buffer: Buffer.alloc(size)});
    await form.getByLabel("Kategorie").selectOption({label: "Nachtrag"});
    await title.fill("Entwurf");
    await attach(10, "text/plain");
    await save.click();
    expect(await alert.innerText()).toContain("Datei");
    for (const size of [7, 3145729]) {
      await attach(size);
      await save.click();
      expect(await alert.innerText()).toContain("Datei");
    }
    await attach(24);
    await title.fill("    ");
    await save.click();
    expect(await alert.innerText()).toContain("Titel");
    expect(await page.evaluate(() => window.uploadTest.calls)).toEqual([]);
    await title.fill("Testvertrag");
    const failures = [
      [400, "Dateiformat"], [409, "bereits vorhanden"], [413, "zu gross"],
      [403, "Zugriff"], [200, "Zugriff"], [0, "unbestätigt"],
    ] as const;
    for (const [i, [status, expected]] of failures.entries()) {
      await page.setViewportSize({width: i % 2 === 0 ? 320 : 1440, height: 800});
      await save.click();
      expect(await save.isDisabled()).toBe(true);
      await form.evaluate(node => (node as HTMLFormElement).requestSubmit());
      expect(await page.evaluate(() => window.uploadTest.calls.length)).toBe(i + 1);
      await page.evaluate(code => window.uploadTest.finish(code), status);
      await alert.filter({hasText: expected}).waitFor();
      expect(await title.inputValue()).toBe("Testvertrag");
      expect(await pdf.evaluate(node => (node as HTMLInputElement).files?.[0]?.size)).toBe(24);
      expect(await page.locator("body").innerText()).not.toContain("SERVER_PRIVATE");
      expect(await page.evaluate(() => window.uploadTest.refreshes)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await title.press("Enter");
    await page.waitForFunction(() => window.uploadTest.calls.length === 7);
    await page.evaluate(() => window.uploadTest.finish(204));
    await form.waitFor({state: "hidden"});
    expect(await summary.evaluate(node => node === document.activeElement)).toBe(true);
    expect(await zone.textContent()).toContain("0/1 · 0 B von 3 MB");
    expect(await pdf.inputValue()).toBe("");
    expect(await title.inputValue()).toBe("");
    expect(await page.evaluate(() => window.uploadTest.refreshes)).toBe(1);
    const calls = await page.evaluate(() => window.uploadTest.calls);
    expect(calls).toEqual(Array(7).fill([path, "POST", "same-origin", "error", "no-store",
      "inline", "add", "Nachtrag", "Testvertrag", 24]));
    expect(requests).toEqual([]);
    expect(page.url()).toBe("about:blank");
  } finally {
    await browser.close();
  }
}, 45000);
