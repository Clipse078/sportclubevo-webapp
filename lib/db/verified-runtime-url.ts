/** Keep node-postgres' existing full TLS verification across driver upgrades.
 * Preserve opaque credentials, Neon options and non-TLS query bytes verbatim.
 * Explicit libpq compatibility and local test URLs are separate contracts. */
export function verifiedRuntimeUrl(raw: string): string {
  if (!/^postgres(?:ql)?:\/\//i.test(raw)) return raw;
  const end = raw.indexOf("#");
  const prefix = end < 0 ? raw : raw.slice(0, end);
  const start = prefix.indexOf("?");
  if (start < 0) return raw;
  const parts = prefix.slice(start + 1).split("&");
  const params = new URLSearchParams(prefix.slice(start + 1));
  if (params.getAll("uselibpqcompat").includes("true")) return raw;
  const updated = parts.map(part => {
    const entry = new URLSearchParams("&" + part);
    const mode = entry.get("sslmode");
    return mode === "prefer" || mode === "require" || mode === "verify-ca"
      ? "sslmode=verify-full" : part;
  });
  return prefix.slice(0, start + 1) + updated.join("&") + raw.slice(prefix.length);
}
