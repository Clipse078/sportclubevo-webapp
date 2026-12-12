import { escapeHtml } from "@/lib/email/escape-html";
import { emailButton, emailFrame, emailLogo } from "./email-frame";
import { resolveTransactionalSceEmailLogoAbsoluteUrl } from "@/lib/email/resolve-transactional-sce-email-logo-url";
import { buildMeinProgrammKalenderOpenHref } from "@/lib/personal-agenda/mein-programm-url";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";

export const calendarDestinations = {
  outlook: "Microsoft Outlook", google: "Google Kalender",
  apple: "Apple Kalender", other: "Andere Kalender",
};

type Input = {
  base: URL;
  tenant: string;
  crest?: string | null;
  fixture?: { home: ClubIdentity; away: ClubIdentity };
  title: string;
  resourceKey: string;
  day: string;
  when: string;
  location?: string;
  href: string;
};

function crest(src: string | null | undefined, base: URL) {
  if (!src) return "";
  try {
    const url = new URL(src, base);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return `<img src="${escapeHtml(url.href)}" width="36" alt="" style="width:36px;max-height:44px;object-fit:contain;vertical-align:middle;border:0" />`;
  } catch { return ""; }
}

export function eventInvitationEmail(input: Input) {
  const { base, fixture, tenant, when, location, day, resourceKey } = input;
  const url = new URL(input.href, base);
  if (url.origin !== base.origin) throw new Error("Invalid event link");
  const title = (fixture ? fixture.home.displayName + " – " + fixture.away.displayName : input.title)
    .replace(/[\r\n]+/g, " ").trim();
  const subject = "Einladung · " + title;
  const choices = Object.entries(calendarDestinations).map(([key, label]) => {
    const target = new URL(buildMeinProgrammKalenderOpenHref(day.slice(0, 7), day), base);
    target.searchParams.set("einladung", resourceKey);
    target.searchParams.set("kalender", key);
    return { label, href: target.href };
  });
  const notice = "Einmalige Kopie. Änderungen und Absagen bitte in SCE prüfen. Deine Teilnahme bestätigst du separat.";
  const headerHtml = emailLogo(resolveTransactionalSceEmailLogoAbsoluteUrl());
  const teams = fixture ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:14px"><tr>${[fixture.home, fixture.away].map((team, i) =>
    `<td width="50%" align="center" valign="top" style="padding:14px 6px;background:#F7F1E9;color:#172B42;font-size:14px">${crest(team.logoUrl, base)}<div style="margin-top:6px"><strong>${escapeHtml(team.displayName)}</strong></div><span style="font-size:12px;color:#566579">${i === 0 ? "Heim" : "Auswärts"}</span></td>`).join("")}</tr></table>` : "";
  const bodyHtml = `
    <p style="margin:0 0 16px">${fixture ? "" : crest(input.crest, base)} <strong>${escapeHtml(tenant)}</strong> lädt dich ein.</p>
    ${teams}
    <div style="padding:14px 16px;background:#FAF7F2;border-left:3px solid #9A5F28;color:#172B42">
      <strong>${escapeHtml(when)}</strong>${location ? "<br />" + escapeHtml(location) : ""}
    </div>
    ${emailButton(url.href, "Termin in SCE öffnen")}
    <h2 style="margin:26px 0 10px;font-size:16px;color:#172B42">Zum Kalender hinzufügen</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      ${choices.map(({ label, href }) =>
        `<tr><td style="border-bottom:1px solid #E9E0D6;padding:0"><a href="${escapeHtml(href)}" style="display:block;padding:12px 4px;font-size:15px;color:#884822;text-decoration:none;font-weight:600">${label} &rsaquo;</a></td></tr>`).join("")}
    </table>`;
  return {
    subject,
    html: emailFrame({ title: fixture ? "Einladung zum Spiel" : title, headerHtml, bodyHtml, footerHtml: escapeHtml(notice) }),
    text: [subject, tenant + " lädt dich ein.", when, location, "Termin in SCE öffnen: " + url.href,
      "Zum Kalender hinzufügen", ...choices.map((c) => c.label + ": " + c.href), notice].filter(Boolean).join("\n\n"),
  };
}
