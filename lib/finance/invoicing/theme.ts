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
  const tint = "#f7f3ec";
  // Darken pale brand colours only in print and its preview. Keep the saved swatches intact.
  function printable(hex: string, minimum: number) {
    const channels = (value: string) =>
      [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
    const luminance = (rgb: number[]) =>
      rgb.reduce((sum, v, i) => {
        const c = v / 255;
        return (
          sum +
          [0.2126, 0.7152, 0.0722][i] *
            (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    let rgb = channels(hex);
    const light = luminance(channels(tint)) + 0.05;
    while (light / (luminance(rgb) + 0.05) < minimum)
      rgb = rgb.map((c) => Math.floor(c * 0.95));
    return "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join("");
  }
  return {
    primary,
    secondary,
    tint,
    heading: printable(primary, 4.5),
    divider: printable(secondary, 3),
  };
}
export function displayIban(iban: string) {
  return iban
    .replace(/\s/g, "")
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, "$1 ");
}
