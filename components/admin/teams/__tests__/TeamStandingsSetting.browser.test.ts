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
const folder = resolve("components/admin/teams");

browserTest("season standings setting saves explicitly and reflows on small and ultrawide screens", async () => {
  const bundle = await build({
    alias: { "@": resolve(".") },
    bundle: true,
    write: false,
    metafile: true,
    platform: "browser",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: folder, loader: "tsx", contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import TeamSettingsCard from "./TeamSettingsCard";
        import TeamSportingSnapshot from "./overview/TeamSportingSnapshot";

        const team = {
          id: "team-fixture", name: "Junioren · Synthetisches Team",
          shortName: "Junioren", slug: "junioren", alternativeName: null,
          infoboardDisplayName: null, infoboardTrainingDisplayName: null,
          infoboardMatchDisplayName: null, infoboardTournamentDisplayName: null,
          category: "JUNIOREN", genderGroup: null, ageGroup: null, sortOrder: 0,
          isActive: true, websiteVisible: false, infoboardVisible: false, orgUnitId: null,
        };
        const initial = {
          seasonName: "Saison 2026/27", showNextMatch: true, showNextTournament: false,
          squadWebsiteVisible: true, trainerTeamWebsiteVisible: true,
          trainingWebsiteVisible: true, standingsEnabled: true, tournamentOnly: false,
        };
        window.fixtureCalls = [];
        let storedPublication = initial;
        window.fetch = async (url, init) => {
          if (url.endsWith("/org-units") && !init.method) {
            window.fixtureCalls.push({ url, method: "GET" });
            return Response.json({ settings: {
              orgUnitId: "junioren", orgUnitName: "Junioren", overrideCategoryId: null,
              inheritedCategoryName: "Junioren",
              categories: [{ id: "guest", name: "Gastmitgliedschaft", archived: false }],
            } });
          }
          const changed = JSON.parse(init.body);
          window.fixtureCalls.push({ url, method: init.method, changed });
          if (url.endsWith("/org-units")) return Response.json({ overrideCategoryId: changed.categoryId });
          storedPublication = { ...storedPublication, ...changed };
          return Response.json({ publication: storedPublication });
        };

        function Fixture() {
          const [publication, setPublication] = useState(initial);
          return (
            <main>
              {!publication.tournamentOnly && <TeamSportingSnapshot teamId={team.id} nextMatch={null} latestResult={null}
                standings={null} showStandings={publication.standingsEnabled}
                formatConfig={{ timezone: "Europe/Zurich", locale: "de-CH" }} />}
              <TeamSettingsCard team={team} currentTeamSeasonId="season-fixture"
                currentSeasonPublication={publication} currentParticipationType="COMPETITION"
                availableOrgUnits={[]} availableCompetitions={[]}
                currentSeasonOrgUnit={{ id: "junioren", name: "Junioren", key: "junioren", type: "DIVISION" }}
                canManage={!window.fixtureReadOnly}
                onPublicationSaved={(next) => setPublication({ ...initial, ...next })} />
            </main>
          );
        }

        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    plugins: [{
      name: "local-next-boundaries",
      setup(builder) {
        builder.onResolve({ filter: /^@\/components\/ui\/page$/ }, () => ({
          path: resolve("components/ui/page/SectionCard.tsx"),
        }));
        builder.onResolve({ filter: /^@\/components\/sporting-activity\/SceMatchCard$/ }, () => ({
          path: "unused-match-card", namespace: "fixture",
        }));
        builder.onResolve({ filter: /^@\/lib\/db\/prisma$/ }, () => ({
          path: "unused-database", namespace: "fixture",
        }));
        builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({
          path: args.path, namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          loader: "jsx",
          resolveDir: folder,
          contents: args.path === "unused-database"
            ? 'export const prisma = new Proxy({}, { get() { throw new Error("Browser fixture attempted a database access."); } });'
            : args.path === "unused-match-card"
            ? 'export function SceMatchCard() { throw new Error("The empty fixture cannot render a match card."); }'
            : args.path === "next/link"
            ? 'export default function Link({ children, prefetch, ...props }) { return <a {...props}>{children}</a>; }'
            : args.path === "next/navigation"
              ? 'export const useRouter = () => ({ refresh() {} });'
              : 'export default () => null;',
        }));
      },
    }],
  });

  const base = ["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const sources = Object.keys(bundle.metafile.inputs)
    .filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(resolve(path), "utf8")).join(" ");
  const utilities = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const globals = readFileSync("app/globals.css", "utf8")
    .replace(/^@import.*;/gm, "").replace(/^@source.*;/gm, "");
  const themeCss = ["app/warm-layout.css", "app/status-colors.css", "app/icon-paint.css", "app/utility-icons.css"]
    .map(path => readFileSync(path, "utf8")).join("\n");
  const browser = await chromium.launch({ executablePath });

  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce", hasTouch: true });
    const failures: string[] = [];
    page.on("pageerror", error => failures.push(error.message));
    await page.route("**/*", route => {
      failures.push(route.request().url());
      return route.abort();
    });

    async function mount(readOnly: boolean) {
      await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>');
      await page.addStyleTag({ content: utilities + globals + themeCss + "\nmain{max-width:1180px;margin:auto;padding:12px;display:grid;gap:16px}" });
      await page.addScriptTag({ content: `window.fixtureReadOnly = ${readOnly};` + bundle.outputFiles[0]!.text });
      await page.getByRole("switch", { name: "Rangliste zulassen" }).waitFor();
    }

    await mount(false);
    const toggle = page.getByRole("switch", { name: "Rangliste zulassen" });
    const row = page.locator('label[for="standings-enabled"]');
    const save = page.getByRole("button", { name: "Team speichern" }).first();
    mkdirSync("test-results/sce-team-standings", { recursive: true });

    for (const width of [320, 390, 768, 1180, 1440, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      const bounds = await row.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(width + 1);
      if ([390, 1440, 3440].includes(width)) {
        await row.screenshot({ path: `test-results/sce-team-standings/setting-${width}.png` });
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await toggle.focus();
    await toggle.press("Space");
    expect(await toggle.getAttribute("aria-checked")).toBe("false");
    expect(await toggle.evaluate(element => document.activeElement === element)).toBe(true);
    expect(await page.evaluate(() => Reflect.get(window, "fixtureCalls"))).toEqual([]);
    expect(await page.getByTestId("team-standings-empty").count()).toBe(1);

    await save.click();
    await page.getByText("Saisoneinstellungen wurden gespeichert.").waitFor();
    expect(await page.getByTestId("team-standings-empty").count()).toBe(0);
    const reviewedBaseline = {
      websiteVisible: false,
      infoboardVisible: false,
      showNextMatch: true,
      showNextTournament: false,
      standingsEnabled: true,
      tournamentOnly: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    };
    expect(await page.evaluate(() => Reflect.get(window, "fixtureCalls"))).toEqual([{
      url: "/api/teams/team-fixture/team-seasons/season-fixture/publication",
      method: "PATCH",
      changed: { standingsEnabled: false, expected: reviewedBaseline },
    }]);

    const defaultDisclosure = page.getByText("Mitgliedschaftsvorschlag", { exact: true });
    await defaultDisclosure.click();
    const defaultSelect = page.getByLabel("Mitgliedschaftstyp für Junioren", { exact: true });
    await defaultSelect.waitFor();
    expect(await page.evaluate(() => Reflect.get(window, "fixtureCalls"))).toHaveLength(2);
    const defaultSave = page.getByRole("button", { name: "Vorschlag speichern" });
    expect(await defaultSave.isDisabled()).toBe(true);
    await defaultSelect.selectOption("guest");
    expect(await page.evaluate(() => Reflect.get(window, "fixtureCalls"))).toHaveLength(2);
    for (const width of [320, 390, 1440, 3440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect((await defaultSelect.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      if (width !== 320) {
        await defaultDisclosure.locator("..").screenshot({ path: `test-results/sce-team-standings/default-${width}.png` });
      }
    }
    await defaultSave.click();
    await page.getByText("Mitgliedschaftsvorschlag gespeichert.").waitFor();
    const fixtureCalls = await page.evaluate(() => Reflect.get(window, "fixtureCalls"));
    expect(fixtureCalls[2]).toEqual({
      url: "/api/teams/team-fixture/team-seasons/season-fixture/org-units", method: "PATCH",
      changed: { action: "membership-default", orgUnitId: "junioren", categoryId: "guest", expectedCategoryId: null },
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const tournamentMode = page.getByRole("switch", { name: "Turniere statt Einzelspiele" });
    await tournamentMode.focus();
    await tournamentMode.press("Space");
    expect(await page.getByRole("switch", { name: "Nächstes Spiel anzeigen" }).isDisabled()).toBe(true);
    expect(await page.getByRole("switch", { name: "Nächstes Turnier anzeigen" }).isEnabled()).toBe(true);
    await page.locator('label[for="tournament-only"]').screenshot({ path: "test-results/sce-team-standings/tournament-only-390.png" });
    await save.click();
    await page.getByTestId("team-sporting-snapshot").waitFor({ state: "detached" });
    const modeCalls = await page.evaluate(() => Reflect.get(window, "fixtureCalls"));
    expect(modeCalls[3]).toEqual({
      url: "/api/teams/team-fixture/team-seasons/season-fixture/publication",
      method: "PATCH",
      changed: { tournamentOnly: true, expected: { ...reviewedBaseline, standingsEnabled: false } },
    });
    expect(modeCalls[3].changed).not.toHaveProperty("showNextTournament");

    await mount(true);
    expect(await defaultDisclosure.count()).toBe(0);
    expect(await toggle.isDisabled()).toBe(true);
    expect(await save.count()).toBe(0);
    expect(failures).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
