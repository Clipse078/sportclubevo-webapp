import { replyLabels } from "@/lib/calendar/invitation-choices";
import { tenantEmailHeader } from "@/lib/email/templates/tenant-header";
import { escapeHtml } from "@/lib/email/escape-html";
import { emailButton, emailFrame } from "./email-frame";
import { resolveTransactionalSceEmailLogoAbsoluteUrl } from "@/lib/email/resolve-transactional-sce-email-logo-url";
import { buildMeinProgrammKalenderOpenHref } from "@/lib/personal-agenda/mein-programm-url";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";

export const calendarDestinations = {
  outlook: "Microsoft Outlook", google: "Google Kalender",
  apple: "Apple Kalender", other: "Andere Kalender",
};

type Input = {
  base: URL;
  receipt?: string;
  reminder?: boolean;
  change?: "update" | "cancel";
  previous?: string;
  tenant: string;
  inviter?: { name: string; initials: string; imageUrl?: string | null };
  crest?: string | null;
  fixture?: { home: ClubIdentity; away: ClubIdentity };
  title: string;
  resourceKey: string;
  day: string;
  when: string;
  location?: string;
  href: string;
};

function invitationAvatar(inviter: NonNullable<Input["inviter"]>) {
  const initials = escapeHtml(inviter.initials);
  const src = inviter.imageUrl;
  if (src && /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/person-photos\//i.test(src)) {
    return `<img width="44" height="44" src="${escapeHtml(src)}" alt="${initials}" style="display:block;width:44px;height:44px;object-fit:cover;border-radius:50%;border:0" />`;
  }
  return initials;
}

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
  const cancelled = input.change === "cancel";
  const subject = (cancelled ? "Abgesagt · " : input.change ? "Aktualisiert · " : input.reminder ? "Erinnerung · " : "Einladung · ") + title;
  const choices = Object.entries(calendarDestinations).map(([key, label]) => {
    const target = new URL(buildMeinProgrammKalenderOpenHref(day.slice(0, 7), day), base);
    target.searchParams.set("einladung", resourceKey);
    target.searchParams.set("kalender", key);
    return { label, href: target.href };
  });
  const replies = input.receipt && !cancelled ? Object.entries(replyLabels).map(([action, label]) => {
    const target = new URL("/login", base);
    target.searchParams.set("antwort", action);
    target.searchParams.set("einladung", input.receipt!);
    return { label, href: target.href };
  }) : [];
  const replyHtml = replies.length ? `
    <h2 style="margin:20px 0 10px;font-size:17px;color:#172B42">Bist du dabei?</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">
      <tr>${replies.map(({label,href}, i) => `${i === 3 ? "</tr><tr>" : ""}<td ${i === 3 ? 'colspan="3"' : ''} align="center" style="padding:2px">
        <a href="${escapeHtml(href)}" style="display:block;background:${i === 0 ? "#884822" : "#F7F1E9"};color:${i === 0 ? "#FFFFFF" : "#663818"};border-radius:10px;font:bold 13px/20px Arial,sans-serif;text-decoration:none;padding:12px 0;mso-padding-alt:12px 0">${label}</a></td>`).join("")}</tr>
    </table>
    <p style="font:13px/19px Arial,sans-serif;color:#566579">Bestätige deine Auswahl in SCE. Ein Zeitvorschlag gilt als «Vielleicht».</p>` : "";
  const notice = cancelled ? "Die Sitzung findet nicht statt. Bitte entferne eine separat angelegte Kopie aus deinem Kalender." : input.change ? "Prüfe deinen Kalender und passe separat angelegte Kopien bei Bedarf an." : "Einmalige Kopie. Änderungen und Absagen bitte in SCE prüfen.";
  const headerHtml = tenantEmailHeader({ name: tenant, crest: input.crest, wordmark: resolveTransactionalSceEmailLogoAbsoluteUrl() });
  const teams = fixture ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-bottom:14px"><tr>${[fixture.home, fixture.away].map((team, i) =>
    `<td width="50%" align="center" valign="top" style="padding:14px 6px;background:#F7F1E9;color:#172B42;font-size:14px">${crest(team.logoUrl, base)}<div style="margin-top:6px"><strong>${escapeHtml(team.displayName)}</strong></div><span style="font-size:12px;color:#566579">${i === 0 ? "Heim" : "Auswärts"}</span></td>`).join("")}</tr></table>` : "";
  const { inviter } = input;
  const verb = cancelled ? "hat die Sitzung abgesagt." : input.change ? "hat die Sitzung aktualisiert." : input.reminder ? "bittet um deine Rückmeldung." : "lädt dich ein.";
  const invitation = inviter ? inviter.name + " " + verb : cancelled ? "Die Sitzung wurde abgesagt." : input.change ? "Die Sitzung wurde aktualisiert." : input.reminder ? "Deine Rückmeldung steht noch aus." : "Du bist eingeladen.";
  const sender = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed"><tr>
    ${inviter ? `<td width="44" valign="middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="44" height="44" align="center" valign="middle" bgcolor="#884822" style="border-radius:50%;font:bold 15px Arial,sans-serif;color:#ffffff">${invitationAvatar(inviter)}</td></tr></table></td>` : ""}
    <td valign="middle" style="padding-left:${inviter ? 12 : 0}px;font:15px/21px Arial,sans-serif;color:#172B42">
      ${inviter ? `<strong>${escapeHtml(inviter.name)}</strong> ${verb}` : invitation}
    </td>
  </tr></table>`;
  const bodyHtml = `
    ${sender}
    <div style="font-size:16px;line-height:16px;height:16px">&nbsp;</div>
    ${teams}
    ${input.previous ? "<p>Bisheriger Beginn · " + escapeHtml(input.previous) + "</p>" : ""}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed">
      <tr><td bgcolor="#FAF7F2" style="background-image:linear-gradient(110deg,#f0e4d4,#fcfaf6);padding:14px 16px;border-left:3px solid #9A5F28;color:#172B42;font:15px/23px Arial,sans-serif">
        <strong>${escapeHtml(when.replace(/Europe\/Zurich$/, "Zürcher Zeit")).replace(" · ", "<br />")}</strong>${location ? "<br />" + escapeHtml(location) : ""}
      </td></tr>
    </table>
    ${replyHtml}
    ${cancelled ? "" : `${emailButton(url.href, "Termin in SCE öffnen")}
    <h2 style="margin:26px 0 10px;font-size:16px;color:#172B42">Zum Kalender hinzufügen</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      ${choices.map(({ label, href }) =>
        `<tr><td style="border-bottom:1px solid #E9E0D6;padding:0;mso-padding-alt:12px 4px"><a href="${escapeHtml(href)}" style="display:block;padding:12px 4px;font: bold 15px/22px Arial,sans-serif;color:#884822;text-decoration:none;font-weight:600">${label} &rsaquo;</a></td></tr>`).join("")}
    </table>`}`;
  return {
    subject,
    html: emailFrame({ preheader: [invitation, tenant, when].join(" "), title: fixture ? "Einladung zum Spiel" : title, headerHtml, bodyHtml, footerHtml: escapeHtml(notice) }),
    text: [subject, invitation, tenant, input.previous && "Bisheriger Beginn · " + input.previous, when, location, ...replies.map(r => r.label + " (in SCE bestätigen): " + r.href), ...(cancelled ? [] : ["Termin in SCE öffnen: " + url.href,
      "Zum Kalender hinzufügen", ...choices.map((c) => c.label + ": " + c.href)]), notice].filter(Boolean).join("\n\n"),
  };
}
