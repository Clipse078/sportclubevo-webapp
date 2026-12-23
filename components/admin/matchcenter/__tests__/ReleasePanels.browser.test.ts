// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

// The design-system workflow installs Chromium. A plain local unit run can omit browsers.
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(chromium.executablePath()),
);
const widths = [320, 390, 768, 1180, 1600, 2560, 3440, 5120];

const folder = resolve("components/admin/matchcenter");

async function styles() {
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n");
  const compiler = await compile(base);
  const sources = [
    ...["ReleaseCandidateList", "SquadPages", "ApprovedReleaseAssignmentPanel", "ReleasedPlayersDiscoveryPanel",
      "MatchAvailabilityStatusBadge"].map(name => resolve(folder, name + ".tsx")),
    ...["SceFeatureCard", "SceWorkspaceSection", "SceSectionHeader"].map(name => resolve("components/sce/workspace", name + ".tsx")),
    resolve("lib/sce/workspace/sce-workspace-layout.ts"),
    resolve("components/ui/Button.tsx"), resolve("components/ui/operational-action-button-classes.ts"),
    resolve("components/admin/shared/AdminStatusPill.tsx"), resolve("components/admin/shared/AccountAvatar.tsx"),
    resolve("lib/design-system/status-tone.ts"),
  ].map(path => readFileSync(path, "utf8")).join(" ");
  return compiler.build(sources.split(/[\s"'<>`]+/));
}

browserTest("release panels page and search on touch and keyboard, hide unauthorized actions and retry locally", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import ApprovedReleaseAssignmentPanel from "./ApprovedReleaseAssignmentPanel";
        import ReleasedPlayersDiscoveryPanel from "./ReleasedPlayersDiscoveryPanel";
        const players = Array.from({ length: 1000 }, (_, i) => ({
          requestId: "req" + i, personId: "p" + i, releaseId: "r" + i,
          personDisplayName: (i < 23 ? "Renée" : "Anna") + " " + "N".repeat(44) + " " + i,
          sourceTeamLabel: (i < 23 ? "Süd" : "Nord") + " " + "T".repeat(24),
          availabilityLabel: "Verfügbar", availabilityTone: "success",
          statusLabel: "Genehmigt", releaseReason: "Turnier", maxMinutesLabel: "60 min",
          validityLabel: "Dezember", suitabilityLabel: "Potenziell passend",
          conflictHints: [], request: i === 1 ? { id:"pending", status: "PENDING", statusLabel:"Offen", version:"1" } : null,
          canAssign: i % 10 !== 0, canRequest: i % 10 !== 0,
          assignBlockedReason: i % 10 === 0 ? "Gesperrt" : null,
          requestBlockedReason: i % 10 === 0 ? "Gesperrt" : null,
        }));
        let reads = 0;
        window.fetch = async (path, options) => {
          if (path !== "/api/tournamentcenter/test/released-players" || options?.method === "POST")
            throw Error("Unexpected request: " + path);
          document.querySelector("#calls").textContent = String(++reads);
          return reads === 1 ? new Response(JSON.stringify({error:"Testverbindung unterbrochen"}), {status:503})
            : new Response(JSON.stringify({ players, canRequest:true }), {status:200});
        };
        function Fixture() {
          const [editable, setEditable] = useState(true);
          return <main>
            <output id="calls">0</output>
            <button style={{height:44}} type="button" onClick={() => setEditable(!editable)}>Rolle wechseln</button>
            <ApprovedReleaseAssignmentPanel eventId="test" variant="tournament" candidates={players} canMutateSquad={editable}
              onAssigned={() => {throw Error("Unexpected assignment");}} />
            <ReleasedPlayersDiscoveryPanel eventId="test" variant="tournament" canMutateSquad={editable} />
          </main>;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    plugins: [{
      name: "omit-unused-next-image",
      setup(builder) {
        builder.onResolve({ filter: /^next\/image$/ }, () => ({ path: "image", namespace: "fixture" }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export default () => null" }));
      },
    }],
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: "de-CH", hasTouch: true });
    page.setDefaultTimeout(5000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: await styles() + `
      body { padding: 16px; font-family: Arial, sans-serif; --border:#e2e5e9; --foreground:#18304a;
        --muted:#52647a; --surface:#fff; --surface-2:#f1f5f9; --sce-primary:#a3501a;
        --sce-color-accent-primary:#a3501a; --sce-color-focus:#a3501a;
        --sce-primary-light:#faf3ee; --text-2:#52647a; --radius-md:12px;
        --sce-radius-panel:18px; --sce-radius-control:12px; --sce-color-border-standard:#e2e5e9;
        --sce-color-border-strong:#ccd4dd; --sce-color-surface-standard:#fff;
        --sce-color-text-secondary:#52647a; --sce-color-text-primary:#18304a;
        --sce-elevation-panel:0 1px 3px #18304a12; }
      main { max-width:1080px; margin:auto; }
      ` });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const approved = page.getByTestId("approved-release-assignment");
    const discovery = page.getByTestId("released-players-discovery");
    const find = (scope: typeof approved) => scope.getByRole("searchbox");
    const button = (scope: typeof approved, name: RegExp) => scope.getByRole("button", { name });
    await find(approved).waitFor();
    await page.setViewportSize({ width:320, height:740 });
    await discovery.getByTestId("released-players-discovery-open").tap();
    await discovery.getByText("Testverbindung unterbrochen").waitFor();
    await button(discovery, /^Freigaben neu laden$/).press("Enter");
    await find(discovery).waitFor();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(() => ({
        fits: document.documentElement.scrollWidth <= innerWidth,
        lists: [...document.querySelectorAll("ul")].map(list => list.querySelectorAll("li").length),
        controls: [...document.querySelectorAll("button,input[type=search]")].every(el =>
          el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1),
      }));
      if (process.env.GITHUB_WORKFLOW === "SCE Design System governance" && [320, 1180, 2560].includes(width)) {
        await approved.evaluate(el => el.scrollIntoView({ block: "start" }));
        await page.screenshot({ path: `test-results/sce-list-selection/approved-${width}.png`, animations: "disabled" });
        await discovery.evaluate(el => el.scrollIntoView({ block: "start" }));
        await page.screenshot({ path: `test-results/sce-list-selection/discovery-${width}.png`, animations: "disabled" });
      }
      expect(result, String(width)).toEqual({ fits: true, lists: [12,12], controls: true });
    }
    await page.setViewportSize({ width:320, height:740 });
    await find(approved).fill("rene sud");
    await approved.getByText("23 von 1000 Freigaben").waitFor();
    await button(approved, /^Nächste$/).tap();
    await approved.getByText("13–23 von 23").waitFor();
    await find(discovery).fill("rene sud");
    await discovery.getByText("23 von 1000 Freigaben").waitFor();
    await button(discovery, /^Jetzt anfragbar/).press("Enter");
    await discovery.getByText("19 von 1000 Freigaben").waitFor();
    expect(await button(discovery, /^Jetzt anfragbar/).getAttribute("aria-pressed")).toBe("true");
    await page.getByRole("button", {name:"Rolle wechseln"}).tap();
    expect(await button(approved, /^Aufbieten ·/).count()).toBe(0);
    expect(await button(discovery, /^Anfragen ·|Zurückziehen ·|Jetzt anfragbar/).count()).toBe(0);
    await button(approved, /^Filter zurücksetzen$/).press("Enter");
    expect(await find(approved).evaluate(el => el === document.activeElement)).toBe(true);
    await find(discovery).fill("unbekannter-name");
    await discovery.getByText("Keine Freigaben für diesen Filter.").waitFor();
    expect(await discovery.getByRole("listitem").count()).toBe(0);
    expect(await page.locator("#calls").innerText()).toBe("2");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30000);
