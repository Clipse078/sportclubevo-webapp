// @vitest-environment node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
);

browserTest("registration pagination keeps keyboard focus inside the scrolled results", async () => {
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { resolveDir: resolve("components/admin/registrations"), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { RegistrationResults } from "./RegistrationResults";
      const rows = Array.from({ length: 65 }, (_, index) => "Anmeldung " + (index + 1));
      createRoot(document.getElementById("root")).render(
        <div id="list" style={{height:240,overflowY:"auto"}}>
          <RegistrationResults rows={rows}>{(visible) => (
            <table><tbody>{visible.map((label) => (
              <tr key={label}><td><button type="button" data-open-applicant>{label}</button></td></tr>
            ))}</tbody></table>
          )}</RegistrationResults>
        </div>
      );
    ` },
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
    await page.setContent('<!doctype html><html lang="de"><div id="root"></div><style>button {min-height:44px} table {width:100%}</style></html>');
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const results = page.getByRole("status");
    await results.waitFor();
    expect(await results.textContent()).toContain("30 von 65");
    for (const [number, text] of [[31, "60 von 65"], [61, "65 von 65"]] as const) {
      await page.getByRole("button", { name: /Weitere anzeigen/ }).press("Enter");
      const opener = page.getByRole("button", { name: `Anmeldung ${number}`, exact: true });
      expect(await opener.evaluate((button) => {
        const list = document.getElementById("list")!.getBoundingClientRect();
        const rect = button.getBoundingClientRect();
        return button === document.activeElement && rect.top >= list.top && rect.bottom <= list.bottom;
      })).toBe(true);
      expect(await results.textContent()).toContain(text);
    }
    expect(await page.getByRole("button", { name: /Weitere anzeigen/ }).count()).toBe(0);
  } finally {
    await browser.close();
  }
}, 30_000);
