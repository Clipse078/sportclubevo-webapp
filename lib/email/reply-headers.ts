/**
 * Provider-neutral, bounded reply headers. These are built from stored email
 * identities, never arbitrary headers supplied by the message composer.
 */
export type EmailReplyThread = {
  inReplyTo: string | null;
  references: readonly string[];
};

export function normalizeStrictInternetMessageId(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw || /[\x00-\x1f\x7f]/.test(raw)) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith("<") !== trimmed.endsWith(">")) return null;
  const plain = trimmed.replace(/^<|>$/g, "");
  // Conservative dot-atom style identity; unusual/malformed ids stay
  // unthreaded rather than risking injected or ambiguous header values.
  if (plain.length > 250) return null;
  const [local, domain, ...rest] = plain.split("@");
  if (rest.length || !local || !domain) return null;
  const dotAtom = /^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~]+(?:\.[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~]+)*$/;
  const domainAtom = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*$/;
  if (!dotAtom.test(local) || !domainAtom.test(domain)) return null;
  return `<${plain}>`;
}

export function buildEmailReplyHeaders(thread: EmailReplyThread | undefined): Record<string, string> | undefined {
  if (!thread) return undefined;
  const parent = normalizeStrictInternetMessageId(thread.inReplyTo);
  if (!parent) return undefined;
  const recent = [parent];
  const seen = new Set(recent);
  let length = parent.length;
  // Keep recent known references, parent last; avoid oversized header lines.
  for (const raw of thread.references.slice(-20).reverse()) {
    const ref = normalizeStrictInternetMessageId(raw);
    if (!ref || seen.has(ref)) continue;
    if (length + 1 + ref.length > 900) break;
    recent.unshift(ref);
    seen.add(ref);
    length += 1 + ref.length;
  }
  return { "In-Reply-To": parent, References: recent.join(" ") };
}

