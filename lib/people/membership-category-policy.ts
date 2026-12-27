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
