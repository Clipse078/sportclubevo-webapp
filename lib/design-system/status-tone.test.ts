import { describe, expect, it } from "vitest";
import { sceStatusTone, statusLabels } from "./status-tone";

describe("SCE status colours", () => {
  it("assigns one tone per label across modules", () => {
    const labels = Object.values(statusLabels).flat();
    expect(new Set(labels).size).toBe(labels.length);
    for (const [tone, names] of Object.entries(statusLabels)) {
      for (const name of names) expect(sceStatusTone(name.toUpperCase())).toBe(tone);
    }
  });
  it("matches task codes and visible status text", () => {
    for (const [code, label] of [["OPEN", " Offen "], ["IN_PROGRESS", "In Arbeit"], ["WAITING", "Wartet"], ["DONE", "Erledigt"], ["CANCELLED", "Abgebrochen"]]) {
      expect(sceStatusTone(label)).toBeDefined();
      expect(sceStatusTone(code)).toBe(sceStatusTone(label));
    }
    expect(sceStatusTone("Offen")).toBe("open");
    expect(sceStatusTone("Überfällig")).toBe("danger");
    expect(sceStatusTone("Nicht aktiv")).toBeUndefined();
    expect(sceStatusTone("Offene Aufgaben")).toBeUndefined();
    expect(sceStatusTone(42)).toBeUndefined();
  });
});
