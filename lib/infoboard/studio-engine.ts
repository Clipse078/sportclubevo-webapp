import type { InfoboardPreviewScreen } from "./preview-time";

export type StudioView = InfoboardPreviewScreen | "both";
export function studioView(input: string | undefined, paired: boolean, fallback: InfoboardPreviewScreen): StudioView {
  if (input === "both" && paired) return "both";
  if (input === "1" || input === "2") return input;
  return paired ? "both" : fallback;
}

export function studioFrames(view: StudioView, date: string, time: string, theme: string, rotate: boolean) {
  const screens: InfoboardPreviewScreen[] = view === "both" ? ["1", "2"] : [view];
  return screens.map(screen => {
    const query = new URLSearchParams({ screen, date, time, auto: screen === "1" && rotate ? "1" : "0" });
    // The site plan owns its own branding. Only the schedule supports a theme override.
    if (screen === "1") query.set("displayTheme", theme);
    return { screen, src: "/infoboard/preview-frame?" + query.toString() };
  });
}

export function remember<T>(past: readonly T[], current: T): T[] {
  return [...past.slice(-19), current];
}
