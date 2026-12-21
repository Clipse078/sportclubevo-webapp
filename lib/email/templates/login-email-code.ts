import { emailFrame, emailLogo } from "./email-frame";

export function loginEmailCode(code: string, inbox: "current" | "new", base: string, assisted = false, recovery = false) {
  const title = inbox === "current" ? "Aktuelle Login-Adresse bestätigen" : "Neue Login-Adresse bestätigen";
  const intro = recovery
    ? "Dein Verein hat die Wiederherstellung deiner Login-E-Mail gestartet. Melde dich mit deiner bisherigen Adresse und deinem Passwort bei SportClubEvo an. Wähle unter Mein Konto → Sicherheit «Zugang wiederherstellen». Gib dort deine neue Adresse, dein Passwort und diesen Code innerhalb von 15 Minuten ein. Du brauchst keinen Zugriff auf das alte Postfach."
    : assisted
    ? "Dein Verein hat eine Änderung der Login-E-Mail angestossen. Nur wenn du einverstanden bist, wähle in Mein Konto unter Sicherheit «Änderung vom Verein bestätigen». Gib die neue Adresse, dein Passwort und beide Codes innerhalb von 15 Minuten dort ein. Teile die Codes mit niemandem."
    : "Gib diesen Code in SportClubEvo unter Mein Konto ein. Er gilt 15 Minuten.";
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
