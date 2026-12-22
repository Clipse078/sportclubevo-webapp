export function validNationality(value: unknown) {
  return value == null || (typeof value === "string" && value.length <= 80 && !/[\p{Cc}\p{Cf}]/u.test(value));
}

export function nationalityLabel(value?: string | null) {
  const text = value?.trim();
  if (!text) return null;
  const code = text.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return text;
  const name = new Intl.DisplayNames(["de-CH"], { type: "region", fallback: "none" }).of(code);
  if (!name) return text;
  const flag = Array.from(code, c => String.fromCodePoint(127397 + c.charCodeAt(0))).join("");
  return `${flag} ${name}`;
}
