/** Stable human reference only. Authorization and updates always use the original ID.
 * Display a source fingerprint in twelve decimal digits plus a prefix.
 */
export function pendenzReference(kind: "MASSNAHME" | "AUFGABE", id: string): string {
  let hash = BigInt("14695981039346656037");
  for (const char of id) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * BigInt("1099511628211"));
  }
  const digits = String(hash % BigInt(1_000_000_000_000)).padStart(12, "0");
  return (kind === "MASSNAHME" ? "PM-" : "PA-") + digits.match(/.{4}/g)!.join("-");
}
