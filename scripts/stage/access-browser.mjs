// Optional extension of the disposable access suite. No web server or application URL.
// Bundle the actual product component. Only Next navigation and the RPC transport
// are replaced, so a browser edit runs the same Prisma action against the fixture.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "@tailwindcss/node";
import assert from "node:assert/strict";

async function component() {
  const bundle = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {IconPaint} from "./components/design-system/icons/IconPaint";
      import Matrix from "./components/admin/users/AccessMatrix";
      const users = ["player", "backup", "admin", "foreign"].map(userId =>
        ({userId, name: "Test " + userId, email: userId + "@example.invalid"}));
      createRoot(document.querySelector("main")).render(<><IconPaint/>
        <Matrix users={users} tenantId="alpha">Konten</Matrix></>);
    ` },
    bundle: true, write: false, outfile: "editor.js", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "disposable-transport", setup(builder) {
      builder.onResolve({ filter: /^(next\/navigation|@\/lib\/permissions\/(access-matrix-actions|temporary-read-action))$/ },
        args => ({ path: args.path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: `
        export const useRouter = () => ({ refresh() {} });
        export const readAccessMatrix = window.readRights;
        export const saveAccessMatrix = window.saveRights;
        export const changeTenantAdmin = window.changeAdmin;
        export const changeUnitScope = window.changeScope;
        export const assignUnitAccess = window.assignUnitAccess;
        export const temporaryReadAction = window.temporaryReadAction;
      ` }));
    } }],
  });
  const compiler = await compile('@import "tailwindcss" source(none);', { base: process.cwd(), onDependency() {} });
  const switches = compiler.build(readFileSync("components/ui/SwitchToggle.tsx", "utf8").split(/[\s"']+/));
  return {
    css: switches + readFileSync("app/icon-paint.css", "utf8") +
      bundle.outputFiles.find(file => file.path.endsWith(".css")).text +
      ":root{--sce-color-accent-primary:#a3501a;--sce-color-border-strong:#c7d0d9}main{padding:16px}",
    js: bundle.outputFiles.find(file => file.path.endsWith(".js")).text,
  };
}

export async function exerciseAccessEditor({ readRights, saveRights, changeAdmin, changeScope, assignUnitAccess, temporaryReadAction, auditCount }) {
  const { css, js } = await component();
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const errors = [];
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const toggle = (page, right) => page.getByRole("switch", { name: "Trainings · " + right, exact: true });
  const fits = async page => assert.equal(await page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth), true, "Horizontal overflow at " + page.viewportSize().width);
  async function open(width, userId) {
    const page = await browser.newPage({ viewport: { width, height: 840 }, locale: "de-CH", serviceWorkers: "block" });
    page.setDefaultTimeout(7000);
    await page.route("**/*", route => { errors.push("Unexpected request"); return route.abort(); });
    page.on("pageerror", error => errors.push(error.message));
    for (const [name, action] of Object.entries({ readRights, saveRights, changeAdmin, changeScope, assignUnitAccess, temporaryReadAction })) {
      await page.exposeFunction(name, action);
    }
    await page.setContent('<!doctype html><html lang="de"><main></main></html>');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ content: js });
    await button(page, "Zugriffsrechte").click();
    await page.getByText("Test " + userId, { exact: true }).click();
    await toggle(page, "Lesen").waitFor();
    await fits(page);
    return page;
  }
  try {
    const before = await auditCount();
    const pc = await open(1440, "player");
    const phone = await open(390, "player");
    for (const page of [phone, pc]) {
      assert.equal(await page.getByRole("switch", { name: "Teams · Verwalten", exact: true }).isDisabled(), true);
      await toggle(page, "Verwalten").press("Space");
      assert.equal(await toggle(page, "Lesen").getAttribute("aria-checked"), "true");
      await button(page, "Änderungen prüfen").click();
      await button(page, "Verbindlich speichern").waitFor();
      await fits(page);
    }
    assert.equal(await auditCount(), before);
    await button(pc, "Verbindlich speichern").click();
    await pc.getByText("Änderungen gespeichert").waitFor();
    await button(phone, "Verbindlich speichern").click();
    await phone.getByText(/Die Rechte haben sich geändert/).first().waitFor();
    await button(phone, "Neu laden").click();
    assert.equal(await toggle(phone, "Verwalten").getAttribute("aria-checked"), "true");
    assert.equal(await auditCount(), before + 1);

    const narrow = await open(320, "player");
    await button(narrow, "Verlauf").click();
    await narrow.getByText("Erlaubt · Trainings · Verwalten").waitFor();
    await fits(narrow);
    await narrow.getByText("Test foreign", { exact: true }).click();
    await narrow.getByRole("alert").waitFor();
    assert.equal(await narrow.getByRole("switch").count(), 0);

    const editor = await open(390, "backup");
    await editor.getByText("Vorlage für mehrere Personen prüfen").click();
    for (const value of ["backup", "admin"]) await editor.getByLabel("Person hinzufügen").selectOption(value);
    await button(editor, "Vorschau erstellen").click();
    await editor.getByText("1 von 2 mit Änderungen").waitFor();
    await editor.getByText("Geschütztes Konto").waitFor();
    await fits(editor);
    assert.equal(await auditCount(), before + 1);
    await editor.getByText("Vorlage für mehrere Personen prüfen").click();
    for (const action of ["zuweisen", "entziehen"]) {
      await button(editor, "Tenant Admin " + action).click();
      await button(editor, "Rollenwechsel bestätigen").waitFor();
      await fits(editor);
      await button(editor, "Rollenwechsel bestätigen").click();
      await button(editor, "Tenant Admin " + (action === "zuweisen" ? "entziehen" : "zuweisen")).waitFor();
    }
    assert.equal(await auditCount(), before + 3);
    await button(pc, "Effektiver Zugriff").click();
    await pc.getByText(/Zuordnungen zu Organisationseinheiten/).click();
    await button(pc, "Untereinheiten einbeziehen").click();
    assert.equal(await auditCount(), before + 3);
    await button(pc, "Geltungsbereich bestätigen").click();
    const refreshed = await open(390, "player");
    await button(refreshed, "Effektiver Zugriff").click();
    await refreshed.getByText(/Zuordnungen zu Organisationseinheiten/).click();
    await button(refreshed, "Auf diese Einheit beschränken").waitFor();
    await fits(refreshed);
    assert.equal(await auditCount(), before + 4);
    await button(editor, "Bereich zuweisen").click();
    await editor.getByLabel("Organisationseinheit", { exact: true }).selectOption("youth");
    await editor.getByLabel("Berechtigungsprofil", { exact: true }).selectOption("coaching");
    await editor.getByText("Vereinsweite Rechte bleiben unverändert.").waitFor();
    const scopeSwitch = editor.getByRole("switch", { name: "Untereinheiten einbeziehen" });
    await scopeSwitch.press("Space");
    await editor.getByText(/inklusive Untereinheiten/).waitFor();
    await scopeSwitch.press("Space");
    assert.equal(await scopeSwitch.getAttribute("aria-checked"), "false");
    await fits(editor);
    assert.equal(await auditCount(), before + 4);
    await button(editor, "Zuweisung bestätigen").click();
    await editor.getByText("Änderungen gespeichert").waitFor();
    const confirmed = await open(320, "backup");
    await button(confirmed, "Effektiver Zugriff").click();
    await confirmed.getByText(/Zuordnungen zu Organisationseinheiten/).click();
    await button(confirmed, "Untereinheiten einbeziehen").waitFor();
    await fits(confirmed);
    assert.equal(await auditCount(), before + 5);
    await button(confirmed, "Zuweisung entfernen").click();
    await button(confirmed, "Abbrechen").click();
    assert.equal(await auditCount(), before + 5);
    await button(confirmed, "Zuweisung entfernen").click();
    await fits(confirmed);
    await button(confirmed, "Entfernen bestätigen").click();
    await confirmed.getByText("Änderungen gespeichert").waitFor();
    const reopened = await open(1440, "backup");
    await button(reopened, "Effektiver Zugriff").click();
    assert.equal(await reopened.getByText("Junioren", { exact: true }).count(), 0);
    assert.deepEqual((await readRights("alpha", "backup")).review.scopedAssignments, []);
    assert.equal(await auditCount(), before + 6);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
