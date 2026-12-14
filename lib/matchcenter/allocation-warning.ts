/**
 * Computes a specific German allocation warning message for the infoboard
 * readiness section.
 *
 * Returns a message string when all of the following are true:
 *   - homeAway = "HOME"
 *   - infoboardVisible = true
 *   - at least one allocation is missing (pitch, home dressing room, or away dressing room)
 *
 * Returns null when no warning applies (away match, infoboard disabled, or fully allocated).
 *
 * Example messages:
 *   "Es fehlt noch die Platzzuteilung."
 *   "Es fehlen noch Heimkabine und Gästekabine."
 *   "Es fehlen noch Platz, Heimkabine und Gästekabine."
 */
export function computeAllocationWarning(
  homeAway: string | null,
  infoboardVisible: boolean,
  pitchCode: string | null,
  homeDressingRoomCode: string | null,
  awayDressingRoomCode: string | null,
): string | null {
  const isHome = homeAway?.trim().toUpperCase() === "HOME";
  if (!isHome || !infoboardVisible) return null;

  const missing: string[] = [];
  if (!pitchCode?.trim()) missing.push("Platz");
  if (!homeDressingRoomCode?.trim()) missing.push("Heimkabine");
  if (!awayDressingRoomCode?.trim()) missing.push("Gästekabine");

  if (missing.length === 0) return null;

  if (missing.length === 1) {
    const item = missing[0]!;
    // "die" for "Platz" → "die Platzzuteilung", for rooms use nominative
    if (item === "Platz") return "Es fehlt noch die Platzzuteilung.";
    return `Es fehlt noch ${item}.`;
  }

  const last = missing[missing.length - 1]!;
  const rest = missing.slice(0, -1);
  return `Es fehlen noch ${rest.join(", ")} und ${last}.`;
}
