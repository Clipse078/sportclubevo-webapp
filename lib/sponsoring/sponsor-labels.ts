/** Non-financial classifications. Keys are tenant-local; display text keeps original case. */
export class SponsorLabelValidationError extends Error {}

export const MAX_SPONSOR_LABELS = 30;
export const MAX_SPONSOR_LABEL_LENGTH = 100;

export function sponsorLabelKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-CH");
}

export function normalizeSponsorLabels(value: unknown, known: readonly string[] = []): string[] {
  if (!Array.isArray(value) || value.length > MAX_SPONSOR_LABELS) {
    throw new SponsorLabelValidationError("Maximal 30 Labels pro Sponsor sind erlaubt.");
  }
  const canonical = new Map(known.map(label => [sponsorLabelKey(label), label]));
  const result = new Map<string, string>();
  for (const item of value) {
    if (typeof item !== "string" || [...item].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
      throw new SponsorLabelValidationError("Ungültiges Sponsor-Label.");
    }
    const label = item.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!label || label.length > MAX_SPONSOR_LABEL_LENGTH) {
      throw new SponsorLabelValidationError("Labels müssen 1 bis 100 Zeichen enthalten.");
    }
    const key = sponsorLabelKey(label);
    if (!result.has(key)) result.set(key, canonical.get(key) ?? label);
  }
  return [...result.values()];
}

export function collectSponsorLabels(rows: readonly { labels?: readonly string[] }[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    for (const label of row.labels ?? []) {
      const key = sponsorLabelKey(label);
      if (!seen.has(key)) seen.set(key, label);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "de-CH"));
}

/** A deliberately bounded palette: no arbitrary CSS, and labels retain their text. */
export const SPONSOR_LABEL_PALETTE = {
  neutral: { name: "Neutral", background: "var(--surface-2)", foreground: "var(--foreground)", border: "var(--border)" },
  copper: { name: "Kupfer", background: "#FCEDE0", foreground: "#823B13", border: "#EBC7A9" },
  blue: { name: "Blau", background: "#E8F2FF", foreground: "#194B80", border: "#B4D2F3" },
  teal: { name: "Petrol", background: "#E1F5F2", foreground: "#125E56", border: "#A9DCD5" },
  green: { name: "Grün", background: "#E7F5EA", foreground: "#225E35", border: "#B7DCC0" },
  purple: { name: "Violett", background: "#F2EAFE", foreground: "#61408C", border: "#D8C6F1" },
  rose: { name: "Rosa", background: "#FCE9EF", foreground: "#8D3457", border: "#E9BACD" },
  amber: { name: "Bernstein", background: "#FFF3D8", foreground: "#77520D", border: "#E8D1A0" },
} as const;

export type SponsorLabelColor = keyof typeof SPONSOR_LABEL_PALETTE;
export type SponsorLabelColors = Record<string, SponsorLabelColor>;
export type SponsorLabelColorChange = { label: string; color: SponsorLabelColor };

export function isSponsorLabelColor(value: unknown): value is SponsorLabelColor {
  return typeof value === "string" && Object.hasOwn(SPONSOR_LABEL_PALETTE, value);
}

export function getSponsorLabelColor(colors: Readonly<SponsorLabelColors>, label: string): SponsorLabelColor {
  const value = colors[sponsorLabelKey(label)];
  return isSponsorLabelColor(value) ? value : "neutral";
}

/** Only explicit edits to labels actually assigned to this sponsor are accepted. */
export function normalizeSponsorLabelColorChanges(value: unknown, assigned: readonly string[]) {
  if (!Array.isArray(value) || value.length > MAX_SPONSOR_LABELS) {
    throw new SponsorLabelValidationError("Ungültige Label-Farben.");
  }
  const allowed = new Set(assigned.map(sponsorLabelKey));
  const seen = new Set<string>();
  return value.map(item => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new SponsorLabelValidationError("Ungültige Label-Farbe.");
    }
    const { label, color } = item as { label?: unknown; color?: unknown };
    const normalized = normalizeSponsorLabels([label])[0];
    const labelKey = sponsorLabelKey(normalized);
    if (!allowed.has(labelKey) || seen.has(labelKey) || !isSponsorLabelColor(color)) {
      throw new SponsorLabelValidationError("Farbe nur für ein zugeordnetes Label auswählen.");
    }
    seen.add(labelKey);
    return { labelKey, color };
  });
}

export function collectSponsorLabelColors(rows: readonly { labelKey: string; color: string }[]): SponsorLabelColors {
  return Object.fromEntries(rows.flatMap(row =>
    isSponsorLabelColor(row.color) ? [[row.labelKey, row.color] as const] : []
  ));
}
