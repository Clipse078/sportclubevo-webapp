/** Tenant-selected taxonomy paint is deliberately independent of lifecycle status. */
export const LEGACY_MEMBERSHIP_CLASSES = [
  { value: "ACTIVE_MEMBER", label: "Aktivmitglied" },
  { value: "PASSIVE_MEMBER", label: "Passivmitglied" },
  { value: "HONORARY_MEMBER", label: "Ehrenmitglied" },
  { value: "OTHER", label: "Sonstige" },
] as const;

export type LegacyMembershipClass = typeof LEGACY_MEMBERSHIP_CLASSES[number]["value"];
export type MembershipCategoryInput = { name: string; normalizedName: string; colorHex: string };
export const DEFAULT_MEMBERSHIP_COLOR = "#925024";
export const MEMBERSHIP_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const CLASS_VALUES = new Set<string>(LEGACY_MEMBERSHIP_CLASSES.map(item => item.value));

export function isLegacyMembershipClass(value: unknown): value is LegacyMembershipClass {
  return typeof value === "string" && CLASS_VALUES.has(value);
}

export function parseCategoryInput(body: unknown): MembershipCategoryInput | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  if (typeof input.name !== "string" || typeof input.colorHex !== "string" ||
      !MEMBERSHIP_COLOR_PATTERN.test(input.colorHex)) return null;
  const name = input.name.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const normalizedName = name.toLocaleLowerCase("de-CH");
  if (!name || name.length > 80 || normalizedName.length > 160 || /[\p{Cc}\p{Cf}]/u.test(name)) return null;
  return { name, normalizedName, colorHex: input.colorHex.toUpperCase() };
}

function relativeLuminance(hex: string): number {
  const rgb = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

/** Choose the higher-contrast black/white foreground; for every 24-bit
 * sRGB colour this meets WCAG AA 4.5:1 for text. Reject invalid CSS strings. */
export function membershipCategoryPaint(value: string): { backgroundColor: string; color: "#000000" | "#FFFFFF" } {
  const backgroundColor = MEMBERSHIP_COLOR_PATTERN.test(value) ? value.toUpperCase() : DEFAULT_MEMBERSHIP_COLOR;
  const luminance = relativeLuminance(backgroundColor);
  const blackRatio = (luminance + 0.05) / 0.05;
  const whiteRatio = 1.05 / (luminance + 0.05);
  return { backgroundColor, color: blackRatio >= whiteRatio ? "#000000" : "#FFFFFF" };
}

/** Text contrast of the exact displayed pill, including fallback paint. */
export function membershipCategoryContrast(value: string): number {
  const paint = membershipCategoryPaint(value);
  const luminance = relativeLuminance(paint.backgroundColor);
  return paint.color === "#000000" ? (luminance + 0.05) / 0.05 : 1.05 / (luminance + 0.05);
}

export const MEMBERSHIP_COLOR_PRESETS = [
  { name: "Blau", value: "#275D73" },
  { name: "Grün", value: "#26694B" },
  { name: "Violett", value: "#6D6478" },
  { name: "Kupfer", value: "#925024" },
  { name: "Gold", value: "#D1B178" },
  { name: "Grau", value: "#657287" },
] as const;

export type MembershipCategoryDraft = { name: string; colorHex: string; legacyType: LegacyMembershipClass };
export const MAX_MEMBERSHIP_STARTER_TYPES = 8;

/** Optional sport-neutral suggestions. Creating these types has no effect on
 * existing membership records, permissions, club sport or contribution rates. */
export const MEMBERSHIP_STARTER_TYPES: readonly MembershipCategoryDraft[] = [
  { name: "Aktivmitglied", colorHex: "#275D73", legacyType: "ACTIVE_MEMBER" },
  { name: "Passivmitglied", colorHex: "#6D6478", legacyType: "PASSIVE_MEMBER" },
  { name: "Ehrenmitglied", colorHex: "#D1B178", legacyType: "HONORARY_MEMBER" },
  { name: "Fördermitglied", colorHex: "#925024", legacyType: "OTHER" },
];

export function parseMembershipStarterTypes(raw: unknown): (MembershipCategoryInput & { legacyType: LegacyMembershipClass })[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_MEMBERSHIP_STARTER_TYPES) return null;
  const names = new Set<string>();
  const rows: (MembershipCategoryInput & { legacyType: LegacyMembershipClass })[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).length !== 3 || !Object.keys(row).every(key => ["name", "colorHex", "legacyType"].includes(key)) ||
        !isLegacyMembershipClass(row.legacyType)) return null;
    const values = parseCategoryInput(row);
    if (!values || names.has(values.normalizedName)) return null;
    names.add(values.normalizedName);
    rows.push({ ...values, legacyType: row.legacyType });
  }
  return rows;
}
