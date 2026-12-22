/** Explicitly supplied data only. Anrede, names, roles and teams are never gender evidence. */
export function normalizePersonGender(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.normalize("NFC").trim();
  if (!text || text.length > 80 || /[\u0000-\u001f\u007f]/.test(text)) return null;
  const key = text.toLowerCase();
  if (["m", "male", "männlich", "maennlich", "masculin"].includes(key)) return "Männlich";
  if (["w", "f", "female", "weiblich", "féminin", "feminin"].includes(key)) return "Weiblich";
  if (["d", "divers", "diverse", "non-binary", "nonbinary", "nichtbinär", "nicht-binär"].includes(key)) return "Divers";
  return text;
}
export function validPersonGender(value: unknown): boolean {
  return value === undefined || value === null || value === "" || (typeof value === "string" && (value.trim() === "" || normalizePersonGender(value) !== null));
}
