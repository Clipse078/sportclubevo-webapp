import type { Issuer } from "./model";

export type Appearance = {
  primary: string;
  secondary: string;
  logo: string | null;
  unavailable: boolean;
};
export const fallback: Appearance = {
  primary: "#a54b19",
  secondary: "#b28c62",
  logo: null,
  unavailable: false,
};
export function colors(issuer: Issuer, appearance: Appearance) {
  const primary = issuer.primary ?? appearance.primary;
  const secondary = issuer.secondary ?? appearance.secondary;
  // Keep the header light, regardless of the club's palette.
  const tint =
    "#" +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          229.5 + parseInt(secondary.slice(i, i + 2), 16) * 0.1,
        ).toString(16),
      )
      .join("");
  return { primary, secondary, tint };
}
export function displayIban(iban: string) {
  return iban
    .replace(/\s/g, "")
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, "$1 ");
}
