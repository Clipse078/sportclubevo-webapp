// Keep speculative navigation independent of the navigation model. Explicit
// navigation remains possible even when background warming is suppressed.
export function allowRoutePrefetch() {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
  }).connection;
  if (connection?.saveData) return false;
  if (["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "")) return false;
  // Some browsers report effectiveType=4g before a constrained link settles.
  // Zero/unknown estimates are not evidence of a constrained network.
  const downlink = connection?.downlink;
  return !(typeof downlink === "number" && downlink > 0 && downlink < 2);
}
