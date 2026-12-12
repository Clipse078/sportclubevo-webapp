import { emailFrame, emailLogo } from "./email-frame";

export function loginEmailCode(code: string, inbox: "current" | "new", base: string) {
  const title = inbox === "current" ? "Aktuelle Login-Adresse bestätigen" : "Neue Login-Adresse bestätigen";
  const intro = "Gib diesen Code in SportClubEvo unter Mein Konto ein. Er gilt 15 Minuten.";
  const warning = "Gib den Code niemals weiter. Falls du die Änderung nicht angefordert hast, ändere dein Passwort und informiere deinen Verein.";
  return {
    subject: title + " – SportClubEvo",
    text: [title, intro, code, warning].join("\n\n"),
    html: emailFrame({
      title,
      headerHtml: emailLogo(base + "/images/branding/sportclubevo_logo.png"),
      bodyHtml: `<p>${intro}</p><p style="font-size:28px;letter-spacing:4px;font-weight:bold">${code}</p>`,
      footerHtml: warning,
    }),
  };
}
