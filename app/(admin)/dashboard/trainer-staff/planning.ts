export const states = { available: "Verfügbar", limited: "Eingeschränkt", away: "Abwesend" };
export function validDay(day: string) {
  return /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);
}
export function expiryLabel(date: Date | null, today: string) {
  if (!date) return "Ohne Ablaufdatum";
  const days = (Date.parse(date.toISOString().slice(0, 10)) - Date.parse(today)) / 86400000;
  return days < 0 ? "Abgelaufen" : days === 0 ? "Heute fällig" : days <= 60 ? "Läuft bald ab" : "Gültig bis";
}
