/** Actual browser layout of both shared-header email templates; no message send,
 * browser navigation, provider, tenant data or external asset load. */
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { buildInvitationEmail } from "../invitation";
import { eventInvitationEmail } from "../event-invitation";
import { TENANT_EMAIL_WORDMARK_WIDTH } from "../tenant-header";

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const club = "Sportverein für Bewegung und Mannschaftssportgemeinschaftsorganisation Synthetic";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4sDj0PwAHVwLoEuo5eQAAAABJRU5ErkJggg==", "base64");

it.skipIf(!executablePath)("keeps club identity first, SCE secondary and invitation CTA usable at narrow and desktop widths", async () => {
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ locale: "de-CH", serviceWorkers: "block" });
    await page.route("**/*", route => {
      if (route.request().resourceType() === "image") {
        return route.fulfill({ status: 200, contentType: "image/png", body: png });
      }
      return route.abort();
    });
    const templates = {
      account: buildInvitationEmail({
        inviteUrl: "https://synthetic.invalid/accept", recipientEmail: "synthetic@example.invalid",
        recipientFirstName: "Synthetic", tenantName: club, tenantCrest: "https://synthetic.invalid/crest.png",
        expiryHours: 24, sceLogoAbsoluteUrl: "https://synthetic.invalid/wordmark.png",
      }).html,
      event: eventInvitationEmail({
        base: new URL("https://synthetic.invalid"), tenant: club, crest: "https://synthetic.invalid/crest.png",
        title: "Synthetic meeting", resourceKey: "meeting:fixture", day: "2099-01-04", when: "4. Januar 2099 · 18:00",
        href: "/meeting/fixture",
      }).html,
    };
    for (const [name, html] of Object.entries(templates)) {
      for (const fallback of [false, true]) {
        // Some mail clients omit head CSS and use a different local font.
        const rendered = fallback ? html.replace(/<style>[\s\S]*?<\/style>/g, "").replace("</head>", "<style>body{font-family:monospace!important}</style></head>") : html;
        await page.setContent(rendered, { waitUntil: "load" });
        for (const width of [320, 390, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const result = await page.evaluate(({ club, wordmarkWidth }) => {
            const crest = document.querySelector<HTMLImageElement>('img[src="https://synthetic.invalid/crest.png"]');
            const mark = document.querySelector<HTMLImageElement>('img[alt="SportClubEvo"]');
            const primary = [...document.querySelectorAll("td")].find(el => el.childElementCount === 0 && el.textContent?.trim() === club);
            const cta = [...document.querySelectorAll("a")].find(el => /Einladung annehmen|Termin in SCE öffnen/.test(el.textContent ?? ""));
            if (!crest || !primary || !mark || !cta) return { error: "missing visible identity or action" };
            const [c, p, m, a] = [crest, primary, mark, cta].map(el => el.getBoundingClientRect());
            const within = (r: DOMRect) => r.left >= -1 && r.right <= innerWidth + 1 && r.width > 0 && r.height > 0;
            return {
              fits: document.documentElement.scrollWidth <= innerWidth && [c,p,m,a].every(within),
              clubFirst: c.top < m.top && p.top < m.top,
              secondary: m.width <= wordmarkWidth + 1 && mark.complete && mark.naturalWidth > 0 && crest.complete && crest.naturalWidth > 0,
              primaryReadable: parseFloat(getComputedStyle(primary).fontSize) >= 18,
              usableAction: a.height >= 44,
            };
          }, { club, wordmarkWidth: TENANT_EMAIL_WORDMARK_WIDTH });
          expect(result, `${name} width ${width}, fallback=${fallback}`).toEqual({ fits: true, clubFirst: true, secondary: true, primaryReadable: true, usableAction: true });
        }
      }
    }
  } finally { await browser.close(); }
}, 30000);
