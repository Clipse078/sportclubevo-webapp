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
