/** Semantic status colours for SCE. Match complete labels only, never substrings. */
export const statusLabels = {
  open: [
    "offen", "open", "neu", "new", "erstellt",
    "created", "geplant", "planned", "scheduled", "eingegangen",
    "eingereicht", "submitted", "anstehend", "upcoming", "vorgeschlagen",
    "proposed", "angefragt", "requested", "entwurf gesendet",
  ],
  progress: [
    "in arbeit", "in bearbeitung", "in umsetzung", "in durchführung", "in ausführung",
    "in progress", "processing", "running", "laufend", "gestartet",
    "started", "in planung", "in entwicklung", "in vorbereitung", "in versand",
  ],
  waiting: [
    "bald fällig", "nachbestellen", "wartung fällig", "niedriger bestand",
    "wartet", "wartend", "waiting", "ausstehend", "pending",
    "pendent", "warten auf antwort", "bestätigung ausstehend", "in prüfung", "in review",
    "review", "zur prüfung", "prüfung erforderlich", "versand prüfen", "unbestätigt",
    "vorläufig", "unklar", "teilweise bezahlt", "teilbezahlt", "teilweise",
    "pausiert", "paused", "zurückgestellt", "warteliste", "eingeladen",
    "invited", "unvollständig", "fehlt", "offene rückmeldung", "einladung ausstehend",
    "zu erinnern", "zur prüfung eingereicht", "pending approval", "zur freigabe",
  ],
  success: [
    "erledigt", "done", "abgeschlossen", "completed", "complete",
    "gelöst", "resolved", "aktiv", "active", "bereit",
    "ready", "freigegeben", "bewilligt", "genehmigt", "approved",
    "bestätigt", "confirmed", "angenommen", "accepted", "bezahlt",
    "paid", "erfolgreich", "success", "successful", "veröffentlicht",
    "published", "versendet", "gesendet", "sent", "zugestellt",
    "delivered", "zugesagt", "dabei", "anwesend", "present",
    "verfügbar", "available", "erfüllt", "erfasst", "verifiziert",
    "verified", "angemeldet", "gültig", "live", "gebucht",
    "verrechnet", "eingeplant", "erteilt", "zugewiesen", "vollständig",
    "zugesichert", "ja", "von der koordination validiert", "validiert", "bereitgestellt",
  ],
  danger: [
    "überfällig", "overdue", "blockiert", "blocked", "gesperrt",
    "fehlgeschlagen", "failed", "fehler", "error", "abgelehnt",
    "rejected", "declined", "abgesagt", "abwesend", "absent",
    "nicht dabei", "nicht verfügbar", "verweigert", "ungültig", "abgelaufen",
    "expired", "nicht erfüllt", "widerrufen", "nein", "verletzt",
    "zurückgewiesen",
  ],
  neutral: [
    "abgebrochen", "cancelled", "canceled", "storniert", "void",
    "zurückgezogen", "withdrawn", "inaktiv", "inactive", "deaktiviert",
    "disabled", "archiviert", "archived", "geschlossen", "closed",
    "entwurf", "draft", "beendet", "ausgeblendet", "unbekannt",
    "nicht gestartet", "nicht begonnen", "nicht zugewiesen", "abgemeldet", "ausstehender entwurf",
    "nicht eingeladen", "ended",
  ],
} as const;

export type SceStatusTone = keyof typeof statusLabels;

const tones = new Map<string, SceStatusTone>();
for (const tone of Object.keys(statusLabels) as SceStatusTone[]) {
  for (const label of statusLabels[tone]) tones.set(label, tone);
}

/** Unrecognised labels and non-text badge children retain the component's existing variant. */
export function sceStatusTone(value: unknown): SceStatusTone | undefined {
  if (typeof value !== "string") return undefined;
  return tones.get(value.trim().toLowerCase().replace(/[_\s]+/g, " "));
}
