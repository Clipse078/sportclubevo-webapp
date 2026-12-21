import { describe, expect, it } from "vitest";
import { remember, studioFrames, studioView } from "./studio-engine";

describe("Infoboard Studio", () => {
  it("preserves single-screen deep links and gates paired mode", () => {
    expect(studioView("both", false, "1")).toBe("1");
    expect(studioView("2", true, "1")).toBe("2");
    expect(studioView(undefined, true, "1")).toBe("both");
  });
  it("renders both authenticated previews at one moment without applying schedule overrides to the map", () => {
    const frames = studioFrames("both", "2026-12-21", "17:15", "DARK", true);
    expect(frames.map(f => f.screen)).toEqual(["1", "2"]);
    for (const frame of frames) {
      const url = new URL(frame.src, "https://example.invalid");
      expect(url.pathname).toBe("/infoboard/preview-frame");
      expect(url.searchParams.get("date")).toBe("2026-12-21");
      expect(url.searchParams.get("time")).toBe("17:15");
      expect(url.searchParams.get("auto")).toBe(frame.screen === "1" ? "1" : "0");
      expect(url.searchParams.has("displayTheme")).toBe(frame.screen === "1");
    }
  });
  it("bounds draft history without mutating earlier versions", () => {
    const past = Array.from({length:20}, (_, i) => i);
    expect(remember(past, 20)).toEqual([...past.slice(1), 20]);
    expect(past[0]).toBe(0);
  });
});
